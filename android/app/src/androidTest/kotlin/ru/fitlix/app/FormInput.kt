package ru.fitlix.app

import android.os.Build
import android.view.WindowManager
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.AndroidComposeTestRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat

internal fun AndroidComposeTestRule<*, *>.configureFormWindow() {
    runOnUiThread {
        activity.enableEdgeToEdge()
        // Match MainActivity's adjustResize so Android 8 reports keyboard insets.
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            @Suppress("DEPRECATION")
            activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        }
    }
}

internal fun AndroidComposeTestRule<*, *>.enterWithKeyboard(
    label: String,
    text: String,
    bottomAction: String,
): SemanticsNodeInteraction {
    onNodeWithContentDescription(label).performScrollTo().performClick().performTextReplacement(text)
    val button = onNodeWithText(bottomAction)
    // The IME can already be visible while the form is still moving into place.
    waitUntil("Кнопка «$bottomAction» видна над клавиатурой", timeoutMillis = 10_000) {
        val keyboardTop = runOnUiThread {
            val window = activity.window.decorView
            val insets = ViewCompat.getRootWindowInsets(window) ?: return@runOnUiThread null
            val ime = WindowInsetsCompat.Type.ime()
            val height = insets.getInsets(ime).bottom
            if (insets.isVisible(ime) && height > 0) window.height - height else null
        }
        keyboardTop != null && button.isDisplayed() &&
            button.fetchSemanticsNode().boundsInWindow.bottom <= keyboardTop
    }
    return button
}

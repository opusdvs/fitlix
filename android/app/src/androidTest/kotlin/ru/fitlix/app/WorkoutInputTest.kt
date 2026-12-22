package ru.fitlix.app

import android.view.KeyEvent
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test

class WorkoutInputTest {
    @get:Rule
    val compose = createAndroidComposeRule<WorkoutDemoActivity>()

    @Test
    fun weightAndActionStayVisibleWhileEditingAndBackPreservesInput() {
        val weight = compose.onNodeWithContentDescription("Вес, кг, подход 3")
        val mark = compose.onNodeWithText("Отметить подход 3")
        weight.performScrollTo()
        assertInsideWindow(weight, mark)

        weight.performClick()
        waitForKeyboard(true)
        weight.assertIsFocused().performTextReplacement("62,5")
        val done = compose.onNodeWithText("Готово")
        assertInsideWindow(weight, done)
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        waitForKeyboard(false)
        weight.assertTextEquals("62,5")
        assertInsideWindow(weight, mark)

        weight.performClick()
        waitForKeyboard(true)
        weight.performTextReplacement("62.5")
        assertInsideWindow(weight, done)
        done.performClick()
        waitForKeyboard(false)
        weight.assertTextEquals("62.5")
        mark.performClick()
        compose.onNodeWithContentDescription("Подход 3 выполнен").assertIsOn()
        compose.activityRule.scenario.recreate()
        weight.assertTextEquals("62.5")
    }

    private fun waitForKeyboard(visible: Boolean) {
        compose.waitUntil(timeoutMillis = 60_000) {
            compose.runOnUiThread {
                val window = compose.activity.window.decorView
                val insets = ViewCompat.getRootWindowInsets(window) ?: return@runOnUiThread false
                val ime = WindowInsetsCompat.Type.ime()
                insets.isVisible(ime) == visible && (insets.getInsets(ime).bottom > 0) == visible
            }
        }
        compose.waitForIdle()
    }

    private fun assertInsideWindow(field: SemanticsNodeInteraction, action: SemanticsNodeInteraction) {
        val (width, height, padding) = compose.runOnUiThread {
            val window = compose.activity.window.decorView
            val insets = checkNotNull(ViewCompat.getRootWindowInsets(window))
            val types = WindowInsetsCompat.Type.systemBars() or
                WindowInsetsCompat.Type.displayCutout() or WindowInsetsCompat.Type.ime()
            Triple(window.width, window.height, insets.getInsets(types))
        }
        val (input, button) = listOf(field, action).map {
            val node = it.fetchSemanticsNode()
            val bounds = node.boundsInWindow
            assertTrue("Clipped control: $bounds, expected ${node.size}",
                bounds.width >= node.size.width - 1 && bounds.height >= node.size.height - 1)
            assertTrue("$bounds outside ${width}x$height with $padding",
                bounds.left >= padding.left && bounds.right <= width - padding.right &&
                    bounds.top >= padding.top && bounds.bottom <= height - padding.bottom)
            bounds
        }
        assertTrue("Action $button obscures $input", input.bottom <= button.top)
    }
}

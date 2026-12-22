package ru.fitlix.app

import android.view.KeyEvent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Rule
import org.junit.Test

class MainActivityTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun firstLaunchAndEmailSurviveRecreation() {
        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        compose.onNodeWithText("Войти по почте").performClick()

        compose.activityRule.scenario.recreate()

        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        compose.onNodeWithText("Вход в Fitlix").assertIsDisplayed()
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        compose.onNodeWithText("Войти по почте").assertIsDisplayed()
    }
}

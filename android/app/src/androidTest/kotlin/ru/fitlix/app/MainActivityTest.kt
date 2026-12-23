package ru.fitlix.app

import android.view.KeyEvent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.isDisplayed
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
        val welcome = compose.onNodeWithText("Войти или зарегистрироваться")
        val email = compose.onNodeWithText("Вход в Fitlix")
        compose.waitUntil(timeoutMillis = 10_000) { welcome.isDisplayed() }
        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        welcome.performClick()
        compose.waitUntil(timeoutMillis = 10_000) { email.isDisplayed() }

        compose.activityRule.scenario.recreate()

        compose.waitUntil(timeoutMillis = 10_000) { email.isDisplayed() }
        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        welcome.assertIsDisplayed()
    }
}

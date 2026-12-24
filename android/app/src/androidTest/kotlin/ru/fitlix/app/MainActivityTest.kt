package ru.fitlix.app

import android.app.Instrumentation
import android.content.ActivityNotFoundException
import android.content.Intent
import android.view.KeyEvent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test

class MainActivityTest {
    @get:Rule
    val compose = createAndroidComposeRule<MainActivity>()

    @Test
    fun feedbackBeforeLoginShowsAddressIfEmailIsUnavailable() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val monitor = object : Instrumentation.ActivityMonitor() {
            var message: Intent? = null
            override fun onStartActivity(intent: Intent): Instrumentation.ActivityResult? {
                if (intent.action != Intent.ACTION_SENDTO) return null
                message = intent
                throw ActivityNotFoundException()
            }
        }
        instrumentation.addMonitor(monitor)
        try {
            val feedback = compose.onNodeWithText("Обратная связь")
            compose.waitUntil(timeoutMillis = 10_000) { feedback.isDisplayed() }
            feedback.performClick()
            compose.onNodeWithText("Не удалось открыть почту").assertIsDisplayed()
            val message = requireNotNull(monitor.message)
            assertEquals("mailto:ktp211zdv@yandex.ru", message.dataString)
            assertEquals("Отзыв о Fitlix", message.getStringExtra(Intent.EXTRA_SUBJECT))
            assertNull(message.getStringExtra(Intent.EXTRA_TEXT))
            compose.onNodeWithText("ktp211zdv@yandex.ru").assertIsDisplayed()
            compose.onNodeWithText("Закрыть").performClick()
            compose.onNodeWithText("Войти или зарегистрироваться").assertIsDisplayed()
        } finally {
            instrumentation.removeMonitor(monitor)
        }
    }

    @Test
    fun firstLaunchAndEmailSurviveRecreation() {
        val welcome = compose.onNodeWithText("Войти или зарегистрироваться")
        val email = compose.onNodeWithText("Вход в Fitlix")
        compose.waitUntil(timeoutMillis = 10_000) { welcome.isDisplayed() }
        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        welcome.performClick()
        compose.waitUntil(timeoutMillis = 10_000) { email.isDisplayed() }
        compose.onNodeWithText("Обратная связь").assertIsDisplayed()

        compose.activityRule.scenario.recreate()

        compose.waitUntil(timeoutMillis = 10_000) { email.isDisplayed() }
        compose.onNodeWithText("Fitlix").assertIsDisplayed()
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(KeyEvent.KEYCODE_BACK)
        welcome.assertIsDisplayed()
    }
}

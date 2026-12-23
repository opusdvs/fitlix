package ru.fitlix.app

import android.os.Build
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.enableEdgeToEdge
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.junit.Rule
import org.junit.Test
import ru.fitlix.app.identity.Account
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.identity.Profile
import ru.fitlix.app.ui.theme.FitlixTheme

class AccountFlowTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()

    private fun tap(text: String) {
        val button = compose.onNodeWithText(text)
        if (!button.isDisplayed()) button.performScrollTo()
        button.performClick()
    }

    private fun enterAndSubmit(label: String, text: String, action: String) {
        compose.onNodeWithContentDescription(label)
            .performScrollTo().performClick().performTextReplacement(text)
        val button = compose.onNodeWithText(action)
        // The form moves its action to the bottom bar as the keyboard opens.
        compose.waitUntil("Кнопка «$action» видна над клавиатурой", timeoutMillis = 10_000) {
            val keyboardTop = compose.runOnUiThread {
                val window = compose.activity.window.decorView
                val insets = ViewCompat.getRootWindowInsets(window) ?: return@runOnUiThread null
                val ime = WindowInsetsCompat.Type.ime()
                if (!insets.isVisible(ime)) return@runOnUiThread null
                window.height - insets.getInsets(ime).bottom
            }
            keyboardTop != null && button.isDisplayed() &&
                button.fetchSemanticsNode().boundsInWindow.bottom <= keyboardTop
        }
        button.assertIsEnabled().performClick()
    }

    private fun login() {
        val model = AccountViewModel(FakeAccount(), service = { TestDiary() })
        compose.runOnUiThread {
            compose.activity.enableEdgeToEdge()
            // Match MainActivity's adjustResize so Android 8 reports keyboard insets.
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
                @Suppress("DEPRECATION")
                compose.activity.window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
            }
        }
        compose.setContent { FitlixTheme { FitlixApp(model) } }
        compose.runOnIdle { model.start() }
        tap("Войти или зарегистрироваться")
        enterAndSubmit("Электронная почта", "alex@example.com", "Получить код")
        compose.onNodeWithText("Отправить ещё раз через", substring = true).assertIsNotEnabled()
        enterAndSubmit("Одноразовый код", "012345", "Войти")
        compose.onNodeWithContentDescription("Профиль").performClick()
        compose.onNodeWithText("alex@example.com").assertIsDisplayed()
    }

    @Test fun editProfileAndSignOut() {
        login()
        enterAndSubmit("Имя", "Алексей", "Сохранить изменения")
        compose.onNodeWithText("Изменения сохранены").performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription("Имя").assertTextEquals("Алексей")
        compose.onNodeWithText("Сохранить изменения").assertIsNotEnabled()
        tap("Выйти из аккаунта")
        compose.onNodeWithText("Выйти").performClick()
        compose.onNodeWithText("Вход в Fitlix").assertIsDisplayed()
        compose.onNodeWithText("alex@example.com").assertDoesNotExist()
    }

    @Test fun deletionNeedsAnotherCode() {
        login()
        tap("Удалить аккаунт")
        compose.onNodeWithText("Получить код").performClick()
        enterAndSubmit("Одноразовый код", "012345", "Удалить навсегда")
        compose.onNodeWithText("Неверный код. Попробуйте ещё раз.").assertIsDisplayed()
        enterAndSubmit("Одноразовый код", "654321", "Удалить навсегда")
        compose.onNodeWithText("Аккаунт удалён").assertIsDisplayed()
    }

    private class FakeAccount : Account {
        private var user: Profile? = null
        override suspend fun restore() = user
        override suspend fun requestCode(email: String) = Unit
        override suspend fun login(email: String, code: String) {
            if (code != "012345") throw ApiFailure(401)
            user = Profile("1", null, email)
        }
        override suspend fun saveName(name: String?) = user!!.copy(name = name).also { user = it }
        override suspend fun logout() { user = null }
        override suspend fun requestDeletionCode() = Unit
        override suspend fun deleteAccount(code: String) {
            if (code != "654321") throw ApiFailure(422)
            user = null
        }
    }
}

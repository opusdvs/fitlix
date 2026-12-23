package ru.fitlix.app

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.isDisplayed
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.compose.ui.test.performTextReplacement
import org.junit.Rule
import org.junit.Test
import ru.fitlix.app.identity.Account
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.identity.Profile
import ru.fitlix.app.ui.theme.FitlixTheme

class AccountFlowTest {
    @get:Rule val compose = createComposeRule()

    private fun tap(text: String) {
        val button = compose.onNodeWithText(text)
        if (!button.isDisplayed()) button.performScrollTo()
        button.performClick()
    }

    private fun enter(label: String, text: String) {
        compose.onNodeWithContentDescription(label).performScrollTo().performTextReplacement(text)
    }

    private fun login() {
        val model = AccountViewModel(FakeAccount(), service = { TestDiary() })
        compose.setContent { FitlixTheme { FitlixApp(model) } }
        compose.runOnIdle { model.start() }
        tap("Войти или зарегистрироваться")
        enter("Электронная почта", "alex@example.com")
        tap("Получить код")
        compose.onNodeWithText("Отправить ещё раз через", substring = true).assertIsNotEnabled()
        enter("Одноразовый код", "012345")
        tap("Войти")
        compose.onNodeWithContentDescription("Профиль").performClick()
        compose.onNodeWithText("alex@example.com").assertIsDisplayed()
    }

    @Test fun editProfileAndSignOut() {
        login()
        enter("Имя", "Алексей")
        tap("Сохранить изменения")
        compose.onNodeWithText("Изменения сохранены").performScrollTo().assertIsDisplayed()
        tap("Выйти из аккаунта")
        compose.onNodeWithText("Выйти").performClick()
        compose.onNodeWithText("Вход в Fitlix").assertIsDisplayed()
        compose.onNodeWithText("alex@example.com").assertDoesNotExist()
    }

    @Test fun deletionNeedsAnotherCode() {
        login()
        tap("Удалить аккаунт")
        compose.onNodeWithText("Получить код").performClick()
        enter("Одноразовый код", "012345")
        tap("Удалить навсегда")
        compose.onNodeWithText("Неверный код. Попробуйте ещё раз.").assertIsDisplayed()
        enter("Одноразовый код", "654321")
        tap("Удалить навсегда")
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

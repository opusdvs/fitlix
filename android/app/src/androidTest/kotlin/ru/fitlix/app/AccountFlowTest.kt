package ru.fitlix.app

import android.content.Context
import androidx.activity.ComponentActivity
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.SemanticsActions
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
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.text.TextLayoutResult
import androidx.core.content.edit
import org.junit.Assert.assertEquals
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
        compose.enterWithKeyboard(label, text, action).assertIsEnabled().performClick()
    }

    private fun start(profile: Profile? = null) {
        val model = AccountViewModel(FakeAccount(profile), service = { TestDiary() })
        compose.configureFormWindow()
        compose.setContent { FitlixTheme { FitlixApp(model) } }
        compose.runOnIdle { model.start() }
    }

    private fun login() {
        start()
        tap("Войти или зарегистрироваться")
        enterAndSubmit("Электронная почта", "alex@example.com", "Получить код")
        compose.onNodeWithText("Отправить ещё раз через", substring = true).assertIsNotEnabled()
        enterAndSubmit("Одноразовый код", "012345", "Войти")
        compose.onNodeWithContentDescription("Профиль").performClick()
        compose.onNodeWithText("alex@example.com").assertIsDisplayed()
    }

    @Test fun feedbackIsAvailableFromProfile() {
        start(Profile("1", null, "alex@example.com"))
        compose.onNodeWithContentDescription("Профиль").performClick()
        compose.onNodeWithText("Обратная связь").performScrollTo().assertIsDisplayed()
    }

    @Test fun themeBesideProfileSwitchesColorsAndKeepsTheChoiceOnReopen() {
        val profile = Profile("1", null, "alex@example.com")
        val model = AccountViewModel(FakeAccount(profile), service = { TestDiary() })
        val generation = mutableStateOf(0)
        compose.setContent { key(generation.value) { FitlixTheme { FitlixApp(model) } } }
        compose.runOnIdle { model.start() }
        fun titleColor(): Color {
            val layouts = mutableListOf<TextLayoutResult>()
            compose.onNodeWithText("Мой дневник")
                .performSemanticsAction(SemanticsActions.GetTextLayoutResult) { it(layouts) }
            return layouts.single().layoutInput.style.color
        }

        val light = Color(0xFF162E29)
        val dark = Color(0xFFF3FAF6)
        val initial = titleColor()
        val next = if (initial == light) dark else light
        fun switchTo(color: Color) = compose.onNodeWithContentDescription(
            if (color == dark) "Включить тёмную тему" else "Включить светлую тему",
        )
        val toggle = switchTo(next).assertIsDisplayed()
        val control = toggle.fetchSemanticsNode().boundsInRoot
        val icon = compose.onNodeWithContentDescription("Профиль").fetchSemanticsNode().boundsInRoot
        assertEquals(icon.center.y, control.center.y, 1f)
        check(control.right <= icon.left && icon.left - control.right < icon.width)

        val prefs = compose.activity.getSharedPreferences("appearance", Context.MODE_PRIVATE)
        val saved = prefs.getString("theme", null)
        try {
            toggle.performClick()
            assertEquals(next, titleColor())
            compose.runOnIdle { generation.value++ }
            assertEquals(next, titleColor())
            switchTo(initial).performClick()
            assertEquals(initial, titleColor())
        } finally {
            prefs.edit { putString("theme", saved) }
        }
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

    private class FakeAccount(private var user: Profile?) : Account {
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

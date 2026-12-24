package ru.fitlix.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.InputTransformation
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import ru.fitlix.app.identity.AccountState
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.Action
import ru.fitlix.app.identity.Problem
import ru.fitlix.app.identity.Screen
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixScaffold
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.components.Notice
import ru.fitlix.app.ui.components.keepVisible
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CodeForm(state: AccountState, model: AccountViewModel) {
    val email = state.screen == Screen.Email
    val deleting = state.screen == Screen.DeleteCode
    val enabled = state.action == null
    val typing = WindowInsets.isImeVisible
    val countdown = resendCountdown(state, model)
    val sameEmail = email && state.recipient.isNotBlank() &&
        state.email.text.toString().trim().equals(state.recipient, ignoreCase = true)
    val waiting = countdown != null && (!email || sameEmail)
    val submit: @Composable () -> Unit = {
        val label = when {
            email && !enabled -> "Отправляем код…"
            email && waiting -> "Отправить ещё раз через $countdown"
            email && state.problem == Problem.Send -> "Повторить отправку"
            email -> "Получить код"
            state.action == Action.Confirm -> if (deleting) "Удаляем аккаунт…" else "Проверяем…"
            deleting -> "Удалить навсегда"
            else -> "Войти"
        }
        FitlixButton(
            label, if (email) model::sendCode else model::confirmCode, Modifier.fillMaxWidth(),
            if (deleting) ButtonVariant.Danger else ButtonVariant.Primary,
            enabled = enabled && if (email) !waiting && state.email.text.isNotBlank() else state.code.text.length == 6,
        )
    }

    FitlixScaffold(fillViewport = true, bottomAction = if (typing) ({ submit() }) else null) {
        Box(Modifier.padding(start = Space.s24, top = Space.s32)) { Brand() }
        Spacer(Modifier.weight(1f))
        Column(
            Modifier.fillMaxWidth().padding(horizontal = Space.s24, vertical = Space.s32),
            verticalArrangement = Arrangement.spacedBy(Space.s20),
        ) {
            val title = when {
                email -> "Вход в Fitlix"
                deleting -> "Удаление аккаунта"
                else -> "Проверьте почту"
            }
            Text(title, style = Type.title, color = Colors.primary)
            if (state.deleted) Text("Аккаунт удалён", style = Type.button, color = Colors.ink)
            val description = when {
                email -> "Отправим на почту одноразовый код. При первом входе создадим аккаунт."
                deleting -> "Введите код удаления из письма для ${state.recipient}. Восстановить данные не получится."
                else -> "Введите код из письма для ${state.recipient}."
            }
            Text(description, color = Colors.secondary, style = Type.body)
            if (email) {
                FitlixTextField(
                    "Электронная почта", state.email, placeholder = "name@example.com",
                    enabled = enabled, keyboardType = KeyboardType.Email,
                )
            } else {
                CodeInput(state.code, enabled, state.problem == Problem.InvalidCode)
            }
            val error = when (state.problem) {
                Problem.Email -> "Проверьте адрес электронной почты."
                Problem.InvalidCode -> "Неверный код. Попробуйте ещё раз."
                Problem.Forbidden -> "Не удалось подтвердить запрос. Попробуйте ещё раз."
                else -> null
            }
            if (state.problem == Problem.Limited && waiting) {
                Text("Слишком много запросов. Если письмо уже пришло, введите код из него.",
                    Modifier.fillMaxWidth().background(Colors.errorBackground, Shapes.card).padding(Space.s12),
                    color = Colors.primary, style = Type.label)
            } else if (state.problem == Problem.Send || state.problem == Problem.Unavailable) {
                val send = state.problem == Problem.Send
                Notice(if (send) "Не удалось отправить код" else "Не удалось проверить код",
                    if (send && !email) "Можно ввести код из предыдущего письма или повторить отправку."
                    else "Проверьте соединение и попробуйте ещё раз.", warning = true)
            }
            if (error != null) Text(error, style = Type.label, color = Colors.error)
            if (!typing) submit()
            if (!email) {
                FitlixButton(
                    when {
                        state.action == Action.Send -> "Отправляем…"
                        waiting -> "Отправить ещё раз через $countdown"
                        else -> "Отправить код ещё раз"
                    },
                    model::sendCode, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled && !waiting,
                )
            } else if (sameEmail && waiting) {
                FitlixButton("Ввести полученный код", model::sendCode, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            }
            LinkButton(
                when {
                    deleting -> "Отмена"
                    email -> "Назад"
                    else -> "Изменить почту"
                },
                model::back, enabled,
            )
            if (!deleting) FeedbackButton(enabled)
        }
        Spacer(Modifier.weight(1f))
    }
}

@Composable
private fun resendCountdown(state: AccountState, model: AccountViewModel): String? {
    var seconds by remember(state.retryAt) { mutableIntStateOf(model.secondsLeft()) }
    LaunchedEffect(state.retryAt) {
        while (seconds > 0) {
            delay(1000)
            seconds = model.secondsLeft()
        }
    }
    return if (seconds > 0) "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}" else null
}

@Composable
private fun CodeInput(state: TextFieldState, enabled: Boolean, invalid: Boolean) {
    var focused by remember { mutableStateOf(false) }
    Column(verticalArrangement = Arrangement.spacedBy(Space.s8)) {
        Text("Одноразовый код", Modifier.clearAndSetSemantics {}, color = Colors.secondary, style = Type.small)
        BasicTextField(
            state = state, enabled = enabled, lineLimits = TextFieldLineLimits.SingleLine,
            modifier = Modifier.fillMaxWidth().keepVisible(focused)
                .onFocusChanged { focused = it.isFocused }
                .semantics { contentDescription = "Одноразовый код" },
            inputTransformation = InputTransformation {
                if (length > 6 || asCharSequence().any { it !in '0'..'9' }) revertAllChanges()
            },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
            textStyle = Type.number.copy(color = Color.Transparent),
            cursorBrush = SolidColor(Color.Transparent),
            decorator = { input ->
                Box(contentAlignment = Alignment.Center) {
                    input()
                    Row(Modifier.fillMaxWidth().clearAndSetSemantics {}, horizontalArrangement = Arrangement.spacedBy(11.dp)) {
                        repeat(6) { index ->
                            val active = focused && state.selection.end.coerceAtMost(5) == index
                            val border = when {
                                invalid -> Colors.error
                                active -> Colors.action
                                else -> Colors.input
                            }
                            Box(
                                Modifier.weight(1f).heightIn(min = Space.s56)
                                    .background(if (enabled) Colors.surface else Colors.soft, Shapes.field)
                                    .border(if (active) 2.dp else 1.dp, border, Shapes.field),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(state.text.getOrNull(index)?.toString() ?: "·", color = if (invalid) Colors.error else Colors.primary, style = Type.body)
                            }
                        }
                    }
                }
            },
        )
    }
}

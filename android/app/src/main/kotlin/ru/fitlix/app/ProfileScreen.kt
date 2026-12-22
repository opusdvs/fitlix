package ru.fitlix.app

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import ru.fitlix.app.identity.AccountState
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.Action
import ru.fitlix.app.identity.Check
import ru.fitlix.app.identity.Problem
import ru.fitlix.app.identity.Screen
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixScaffold
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

@Composable
private fun ProfilePage(
    back: (() -> Unit)? = null,
    bottomAction: @Composable ColumnScope.() -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    FitlixScaffold(bottomAction) {
        Column(
            Modifier.fillMaxWidth().padding(Space.screen),
            verticalArrangement = Arrangement.spacedBy(Space.s16),
        ) {
            Row(
                Modifier.fillMaxWidth().heightIn(min = 44.dp),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Brand()
                if (back != null) LinkButton("На главную", back, true)
            }
            if (back != null) Text("Профиль", color = Colors.primary, style = Type.title)
            content()
        }
    }
}

@Composable
private fun Avatar(initial: String) {
    Box(Modifier.size(44.dp).background(Colors.tint, Shapes.pill), contentAlignment = Alignment.Center) {
        Text(initial, color = Colors.ink, style = Type.button)
    }
}

@Composable
private fun Card(content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().background(Colors.surface, Shapes.card)
            .border(1.dp, Colors.subtle, Shapes.card).padding(Space.s16),
        verticalArrangement = Arrangement.spacedBy(Space.s12),
        content = content,
    )
}

@Composable
internal fun ProfileCheck(check: Check, retry: () -> Unit) {
    ProfilePage {
        Card {
            if (check == Check.Failed) {
                Text("Ошибка", color = Colors.error, style = Type.label)
                Text("Не удалось проверить сессию", color = Colors.primary, style = Type.section)
                Text("Проверьте подключение к интернету и попробуйте ещё раз.", color = Colors.secondary, style = Type.body)
                FitlixButton("Повторить", retry, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
            } else {
                Text("Проверяем сессию…", color = Colors.secondary, style = Type.label)
                repeat(3) { Spacer(Modifier.fillMaxWidth().height(Space.s48).background(Colors.soft, Shapes.field)) }
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ProfileScreen(state: AccountState, model: AccountViewModel) {
    val profile = requireNotNull(state.profile)
    val source = profile.name ?: profile.email
    val initial = source.takeIf { it.isNotEmpty() }?.let { it.substring(0, it.offsetByCodePoints(0, 1)).uppercase() }.orEmpty()
    val typing = WindowInsets.isImeVisible && state.screen == Screen.Profile
    val enabled = state.action == null
    val changed = state.name.text.toString() != profile.name.orEmpty()
    val save: @Composable () -> Unit = {
        val label = when {
            state.action == Action.Save -> "Сохраняем…"
            state.problem == Problem.Unavailable -> "Повторить сохранение"
            else -> "Сохранить изменения"
        }
        FitlixButton(label, model::saveName, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled && changed)
    }
    ProfilePage(model::back, bottomAction = { if (typing) save() }) {
        Card {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.s12)) {
                Avatar(initial)
                Text("Личные данные", color = Colors.primary, style = Type.section)
            }
            FitlixTextField(
                "Имя", state.name, enabled = enabled,
                error = if (state.problem == Problem.Name) "До 80 символов без управляющих знаков." else null,
            )
            Column(verticalArrangement = Arrangement.spacedBy(Space.s4)) {
                Text("Электронная почта", color = Colors.secondary, style = Type.small)
                Text(profile.email, color = Colors.primary, style = Type.body)
            }
            if (state.screen == Screen.Profile) {
                if (state.saved && !changed) Text("Изменения сохранены", style = Type.label, color = Colors.ink)
                if (state.problem == Problem.Unavailable || state.problem == Problem.Forbidden) {
                    Text("Не удалось сохранить имя. Попробуйте ещё раз.", color = Colors.error, style = Type.label)
                }
            }
            if (!typing) save()
        }
        Card {
            Text("Управление аккаунтом", color = Colors.primary, style = Type.section)
            FitlixButton("Выйти из аккаунта", model::openLogout, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
            Spacer(Modifier.fillMaxWidth().height(1.dp).background(Colors.subtle))
            Text(
                "При удалении аккаунта вы потеряете все тренировки и личные упражнения.",
                style = Type.small, color = Colors.secondary,
            )
            FitlixButton("Удалить аккаунт", model::openDeletion, Modifier.fillMaxWidth(), ButtonVariant.Warning, enabled)
        }
    }
    if (state.screen == Screen.Logout || state.screen == Screen.Deletion) {
        ConfirmDialog(state, model)
    }
}

@Composable
private fun ConfirmDialog(state: AccountState, model: AccountViewModel) {
    val deleting = state.screen == Screen.Deletion
    val pending = model.diary?.recorder?.pending == true
    val enabled = state.action == null
    Dialog(onDismissRequest = model::back, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxWidth().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(Space.s16)) {
            Card {
                Text(
                    if (deleting) "Удалить аккаунт?" else "Выйти из аккаунта?",
                    style = Type.section, color = Colors.primary,
                )
                Text(
                    if (deleting) "Профиль, тренировки и личные упражнения будут удалены навсегда. Для подтверждения отправим код на почту."
                    else if (pending) "Несохранённые правки тренировки будут потеряны."
                    else "На других устройствах вход сохранится.",
                    style = Type.body, color = Colors.secondary,
                )
                if (state.problem != null) {
                    Text(
                        if (deleting) "Не удалось отправить код. Попробуйте ещё раз." else "Не удалось выйти. Попробуйте ещё раз.",
                        style = Type.label, color = Colors.error,
                    )
                }
                val label = when {
                    deleting -> if (enabled) "Получить код" else "Отправляем код…"
                    !enabled -> "Выходим…"
                    state.problem != null -> "Повторить выход"
                    pending -> "Выйти без сохранения"
                    else -> "Выйти"
                }
                FitlixButton(
                    label, if (deleting) model::sendCode else model::logout, Modifier.fillMaxWidth(),
                    enabled = enabled,
                )
                FitlixButton(
                    if (deleting) "Сохранить аккаунт" else if (pending) "Вернуться к тренировке" else "Отмена",
                    {
                        model.back()
                        if (pending && !deleting) {
                            model.back()
                            model.diary?.resume()
                        }
                    }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled,
                )
            }
        }
    }
}

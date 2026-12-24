package ru.fitlix.app

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import ru.fitlix.app.home.DiaryNavigation
import ru.fitlix.app.identity.AccountState
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.Action
import ru.fitlix.app.identity.Check
import ru.fitlix.app.identity.Problem
import ru.fitlix.app.identity.Screen
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

internal fun profileInitial(name: String?) =
    name?.takeIf { it.isNotBlank() }?.let { it.substring(0, it.offsetByCodePoints(0, 1)).uppercase() }.orEmpty()

@Composable
internal fun Avatar(initial: String, modifier: Modifier = Modifier) {
    Box(modifier.size(44.dp).background(Colors.tint, Shapes.pill), contentAlignment = Alignment.Center) {
        if (initial.isEmpty()) Icon(painterResource(R.drawable.profile), null, tint = Colors.ink)
        else Text(initial, color = Colors.ink, style = Type.button)
    }
}

@Composable
internal fun ProfileCheck(check: Check, retry: () -> Unit) {
    DiaryPage {
        Brand()
        if (check == Check.Failed) LoadError("Не удалось проверить сессию", retry)
        else {
            Text("Проверяем сессию…", color = Colors.secondary, style = Type.label)
            LoadingCard()
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ProfileScreen(state: AccountState, model: AccountViewModel) {
    val profile = requireNotNull(state.profile)
    val initial = profileInitial(profile.name)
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
    val diary = state.diary
    DiaryPage(navigationBar = !typing && diary != null, bottom = {
        if (typing) save()
        else if (diary != null) DiaryNavigation(diary, enabled = enabled, leaveProfile = model::back)
    }) {
        Column(verticalArrangement = Arrangement.spacedBy(Space.s8)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween) {
                Brand()
                Avatar(initial)
            }
            Box(Modifier.heightIn(min = 44.dp), contentAlignment = Alignment.CenterStart) {
                Text("Профиль", color = Colors.primary, style = Type.title)
            }
        }
        DiaryCard(inset = 21.dp, gap = Space.s16) {
            Row(Modifier.heightIn(min = Space.s48), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Space.s12)) {
                Avatar(initial)
                Text("Личные данные", color = Colors.primary, style = Type.section)
            }
            FitlixTextField(
                "Имя", state.name, placeholder = "Введите имя", enabled = enabled,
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
        DiaryCard(inset = 21.dp, gap = Space.s16) {
            Box(Modifier.heightIn(min = Space.s48), contentAlignment = Alignment.CenterStart) {
                Text("Управление аккаунтом", color = Colors.primary, style = Type.section)
            }
            Text("На других устройствах вы останетесь в аккаунте.", style = Type.small, color = Colors.secondary)
            FitlixButton("Выйти из аккаунта", model::openLogout, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            Spacer(Modifier.fillMaxWidth().height(1.dp).background(Colors.subtle))
            Text(
                "Удаление аккаунта и всех данных нельзя отменить.",
                style = Type.small, color = Colors.secondary,
            )
            FitlixButton("Удалить аккаунт", model::openDeletion, Modifier.fillMaxWidth(), ButtonVariant.WarningLarge, enabled)
        }
        FeedbackButton(enabled)
    }
    if (state.screen == Screen.Logout || state.screen == Screen.Deletion) {
        ConfirmDialog(state, model)
    }
}

@Composable
private fun ConfirmDialog(state: AccountState, model: AccountViewModel) {
    val deleting = state.screen == Screen.Deletion
    val pending = model.diary?.hasDraft == true
    val enabled = state.action == null
    DiaryDialog(if (deleting) "Удалить аккаунт?" else "Выйти из аккаунта?", model::back) {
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
        val returnToWorkout = pending && !deleting
        if (!returnToWorkout) {
            FitlixButton(label, if (deleting) model::sendCode else model::logout,
                Modifier.fillMaxWidth(), enabled = enabled)
        }
        FitlixButton(
            if (deleting) "Сохранить аккаунт" else if (pending) "Вернуться к тренировке" else "Отмена",
            {
                model.back()
                if (pending && !deleting) {
                    model.back()
                    model.diary?.resume()
                }
            }, Modifier.fillMaxWidth(), if (returnToWorkout) ButtonVariant.Primary else ButtonVariant.Quiet, enabled,
        )
        if (returnToWorkout) FitlixButton(label, model::logout, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
    }
}

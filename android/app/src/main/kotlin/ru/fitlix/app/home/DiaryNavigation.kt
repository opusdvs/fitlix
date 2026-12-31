package ru.fitlix.app.home

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import java.time.LocalDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun DiaryNavigation(
    diary: Diary,
    future: Boolean = false,
    enabled: Boolean = true,
    leaveProfile: (() -> Unit)? = null,
) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val label = when {
        ui.running -> "Продолжить"
        future -> "Начать сегодня"
        else -> "Начать"
    }
    val available = enabled && !ui.loading
    val page = ui.page.takeIf { leaveProfile == null }
    val resumeInCalendar = page == Page.Calendar && ui.running
    Row(
        Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Destination("Главная", page == Page.Home, available, 1f) {
            leaveProfile?.invoke()
            diary.home()
        }
        if (!resumeInCalendar) {
            val canStart = page != Page.Home || ui.overview != null || ui.running
            Destination(label, false, available && canStart, 1.28f, start = true) {
                leaveProfile?.invoke()
                diary.start()
            }
        }
        Destination("Календарь", page == Page.Calendar, available, if (resumeInCalendar) 1f else 1.1f) {
            leaveProfile?.invoke()
            diary.openCalendar(LocalDate.now())
        }
    }
}

@Composable
private fun RowScope.Destination(
    label: String, current: Boolean, enabled: Boolean, weight: Float,
    start: Boolean = false, navigate: () -> Unit,
) {
    val background = when {
        start -> C.action
        current -> C.tint
        else -> C.surface
    }
    CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 44.dp) {
        TextButton(
            navigate, enabled = enabled, shape = S.field, contentPadding = PaddingValues(2.dp),
            colors = ButtonDefaults.textButtonColors(
                containerColor = background, contentColor = if (start) C.onAction else C.action,
                disabledContainerColor = C.soft, disabledContentColor = C.secondary,
            ),
            modifier = Modifier.weight(weight).heightIn(min = if (start) 48.dp else 44.dp)
                .semantics { if (!start) selected = current },
        ) {
            Text(label, style = T.label, textAlign = TextAlign.Center)
        }
    }
}

@Composable
internal fun StartDialog(diary: Diary, ui: DiaryState) {
    val issue = ui.startIssue
    val source = ui.repeat
    if (issue == null && source == null) return
    DiaryDialog(if (issue == null) "Повторить тренировку?" else "Тренировка не начата", diary::back) {
        if (source != null) {
            Text(source.name.ifBlank { "Без названия" }, style = T.section)
            Text(source.date.displayDate("d MMMM yyyy"), style = T.label)
            Text("Скопируем упражнения и структуру подходов. Результаты и заметки останутся пустыми.",
                style = T.body, color = C.secondary)
        }
        issue?.let { Text(it.message, style = T.body) }
        if (ui.loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = C.ink, trackColor = C.soft)
        ui.error?.let { Text(it, color = C.error, style = T.label) }
        val label = when {
            issue?.active == true -> "Продолжить тренировку"
            issue != null -> "Обновить"
            ui.canRetry -> "Повторить"
            else -> "Начать сегодня"
        }
        FitlixButton(label, {
            when {
                issue?.active == true -> diary.resume()
                issue != null -> diary.back()
                ui.canRetry -> diary.retry()
                else -> diary.confirmRepeat()
            }
        }, Modifier.fillMaxWidth(), enabled = !ui.loading)
        FitlixButton("Отмена", diary::back, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled = !ui.loading)
    }
}

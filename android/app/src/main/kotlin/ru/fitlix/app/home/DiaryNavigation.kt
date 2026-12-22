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
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T
import java.time.LocalDate

@Composable
internal fun DiaryNavigation(diary: Diary, future: Boolean = false) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val label = when {
        ui.running -> "Продолжить"
        future -> "Начать сегодня"
        else -> "Начать"
    }
    Row(
        Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Destination("Главная", ui.page == Page.Home, !ui.loading, diary::home)
        FitlixButton(label, { diary.start() }, Modifier.weight(1.35f),
            enabled = !ui.loading && (ui.page != Page.Home || ui.overview != null || ui.running))
        Destination("Календарь", ui.page == Page.Calendar, !ui.loading) { diary.openCalendar(LocalDate.now()) }
    }
}

@Composable
private fun RowScope.Destination(label: String, current: Boolean, enabled: Boolean, navigate: () -> Unit) {
    TextButton(navigate, enabled = enabled, shape = S.field, contentPadding = PaddingValues(2.dp),
        modifier = Modifier.weight(1f).background(if (current) C.tint else C.surface, S.field)
            .semantics { selected = current }) {
        Text(label, style = T.label, textAlign = TextAlign.Center)
    }
}

@Composable
internal fun StartDialog(diary: Diary, ui: DiaryState) {
    val issue = ui.startIssue
    val source = ui.repeat
    if (issue == null && source == null) return
    AlertDialog(
        onDismissRequest = diary::back, containerColor = C.surface,
        title = { Text(if (issue == null) "Повторить тренировку?" else "Тренировка не начата", style = T.section) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (source != null) {
                    Text(source.name.ifBlank { "Без названия" }, style = T.section)
                    Text(source.date.displayDate("d MMMM yyyy"), style = T.label)
                    Text("Скопируем упражнения и структуру подходов. Результаты и заметки останутся пустыми.")
                }
                issue?.let { Text(it.message) }
                if (ui.loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = C.ink, trackColor = C.soft)
                ui.error?.let { Text(it, color = C.error, style = T.label) }
            }
        },
        confirmButton = {
            val label = when {
                issue?.active == true -> "Продолжить тренировку"
                issue != null -> "Обновить"
                ui.canRetry -> "Повторить"
                else -> "Начать сегодня"
            }
            TextButton(onClick = {
                when {
                    issue?.active == true -> diary.resume()
                    issue != null -> diary.back()
                    ui.canRetry -> diary.retry()
                    else -> diary.confirmRepeat()
                }
            }, enabled = !ui.loading) { Text(label, style = T.button) }
        },
        dismissButton = {
            TextButton(onClick = diary::back, enabled = !ui.loading) { Text("Отмена", style = T.label) }
        },
    )
}

package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T
import androidx.compose.ui.platform.LocalFocusManager
import java.time.LocalDate

@Composable
internal fun RecordScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val progress = diary.progress
    val state by progress.record.collectAsStateWithLifecycle()
    val ui by diary.state.collectAsStateWithLifecycle()
    val enabled = !ui.loading && !state.writing && !state.loading
    val summary = state.summary
    val form = state.form
    fun calendar() = diary.openCalendar(state.date?.let(LocalDate::parse) ?: LocalDate.now())
    if (state.deleted) {
        LaunchedEffect(state.id) { calendar() }
        return
    }
    if (state.confirmingDelete && summary != null) DeleteRecord(progress, state, summary, enabled)
    key(form != null) {
        DiaryPage(bottom = {
            if (form != null) EditActions(progress, state, form, enabled)
            else if (summary != null) {
                FitlixButton("Повторить тренировку", {
                    diary.askRepeat(summary.id, summary.version, summary.name, summary.date)
                }, Modifier.fillMaxWidth(), enabled = enabled)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
                    FitlixButton("Редактировать", progress::edit, Modifier.weight(1.3f), ButtonVariant.Quiet, enabled)
                    TextButton(progress::askDelete, Modifier.weight(1f), enabled = enabled) {
                        Text("Удалить", style = T.label, color = C.error)
                    }
                }
            }
        }) {
            DiaryHeader(profile, initial, enabled)
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(when {
                    form != null -> "Правка тренировки"
                    summary == null -> "Тренировка"
                    else -> summary.name.ifBlank { "Без названия" }
                }, Modifier.weight(1f), style = T.title)
                FitlixButton("Календарь", ::calendar, variant = ButtonVariant.Quiet, enabled = !ui.loading && !state.writing)
            }
            Feedback(diary)
            if (state.loading || state.writing) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (summary == null && state.error != null) {
                Text(state.error!!, style = T.label, color = C.error)
                LinkButton("Повторить", progress::reload, enabled)
            }
            if (form != null && summary != null) {
                RecordEditor(progress, summary, form, enabled)
            } else if (summary != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(summary.date.displayDate("d MMMM yyyy"), Modifier.weight(1f), color = C.secondary, style = T.label)
                    FitlixBadge("Завершена", tone = BadgeTone.Success)
                }
                summary.exercises.forEach { block ->
                    DiaryCard {
                        ResultTitle(block.name, resultKind(block.cardio != null, block.isBodyweight),
                            Modifier.clickable(enabled = enabled && block.exerciseId.isNotBlank(),
                                onClickLabel = "Открыть историю упражнения") { diary.openHistory(block.exerciseId) })
                        ResultMetrics(block.result(), block.isBodyweight)
                    }
                }
                if (summary.notes.isNotBlank()) Text(summary.notes, style = T.label, color = C.secondary)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun EditActions(progress: ProgressController, state: RecordState, form: Draft, enabled: Boolean) {
    val typing = WindowInsets.isImeVisible
    val focus = LocalFocusManager.current
    if (!typing) {
        state.error?.let { Text(it, color = C.error, style = T.label) }
        if (state.conflict) Text("Запись изменилась в аккаунте. При загрузке несохранённые правки пропадут.",
            style = T.label, color = C.error)
        TextButton({ progress.back() }, Modifier.fillMaxWidth(), enabled = enabled) { Text("Отменить правки") }
    }
    if (state.conflict && !typing) FitlixButton("Загрузить из аккаунта", progress::reload, Modifier.fillMaxWidth(), enabled = enabled)
    else if (typing && (!form.validRecord || state.conflict)) {
        FitlixButton("Готово", { focus.clearFocus() }, Modifier.fillMaxWidth())
    } else {
        FitlixButton(if (state.error == null) "Сохранить изменения" else "Повторить",
            { focus.clearFocus(); progress.save() }, Modifier.fillMaxWidth(), enabled = enabled && form.validRecord)
    }
}

@Composable
private fun DeleteRecord(progress: ProgressController, state: RecordState, summary: Summary, enabled: Boolean) {
    AlertDialog(
        onDismissRequest = { progress.back() }, containerColor = C.surface,
        title = { Text("Удалить тренировку?", style = T.section) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(summary.name.ifBlank { "Без названия" }, style = T.section)
                Text(summary.date.displayDate("d MMMM yyyy"), style = T.label)
                Text("Тренировка исчезнет из календаря, а результаты — из истории упражнений. Упражнения останутся в каталоге. Восстановить запись нельзя.")
                if (state.conflict) Text("Тренировка изменилась. Загрузите её и проверьте перед удалением.", color = C.error)
                state.error?.let { Text(it, color = C.error) }
                if (!enabled) LinearProgressIndicator(Modifier.fillMaxWidth())
            }
        },
        confirmButton = {
            if (state.conflict) TextButton(progress::reload, enabled = enabled) { Text("Загрузить из аккаунта") }
            else TextButton(progress::delete, enabled = enabled) {
                Text(if (state.error == null) "Удалить тренировку" else "Повторить", color = C.error)
            }
        },
        dismissButton = { TextButton({ progress.back() }, enabled = enabled) { Text("Оставить запись") } },
    )
}

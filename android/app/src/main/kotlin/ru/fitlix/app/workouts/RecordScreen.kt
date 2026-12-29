package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.calendar.CopyChoice
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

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
                FitlixButton("Копировать на дату", {
                    diary.chooseCopy(CopyChoice(summary.id, summary.version, summary.name,
                        LocalDate.parse(summary.date), planned = false))
                }, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
                Spacer(Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.CenterVertically) {
                    FitlixButton("Изменить", progress::edit, Modifier.weight(4f / 3), ButtonVariant.Quiet, enabled)
                    TextButton(progress::askDelete, Modifier.weight(1f), enabled = enabled) {
                        Text("Удалить", style = T.label, color = C.error)
                    }
                }
            }
        }) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                DiaryHeader(profile, initial, enabled)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(when {
                        form != null -> "Правка записи"
                        summary == null -> "Тренировка"
                        else -> summary.name.ifBlank { "Без названия" }
                    }, Modifier.weight(1f), style = T.title)
                    FitlixButton("Календарь", ::calendar, variant = ButtonVariant.Quiet, enabled = !ui.loading && !state.writing)
                }
            }
            Feedback(diary)
            if (state.loading) LoadingCard()
            if (state.writing) LinearProgressIndicator(Modifier.fillMaxWidth())
            if (summary == null && state.error != null) {
                LoadError(state.error!!, progress::reload)
            }
            if (form != null && summary != null) {
                RecordEditor(progress, summary, form, enabled)
            } else if (summary != null) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(summary.date.displayDate("d MMMM yyyy"), Modifier.weight(1f), color = C.secondary, style = T.label)
                    FitlixBadge("Завершена", tone = BadgeTone.Success)
                }
                WorkoutDuration(summary)
                summary.exercises.forEach { block ->
                    DiaryCard(gap = 8.dp) {
                        ResultTitle(block.name, resultKind(block.cardio != null, block.isBodyweight),
                            onHistory = if (enabled && block.exerciseId.isNotBlank()) {
                                { diary.openHistory(block.exerciseId) }
                            } else null)
                        ResultMetrics(block.result(), block.isBodyweight, summary.personalRecords[block.exerciseId])
                    }
                }
                RecordDetails(summary)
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
    }
    if (state.conflict && !typing) FitlixButton("Загрузить из аккаунта", progress::reload, Modifier.fillMaxWidth(), enabled = enabled)
    else if (typing && (!form.validRecord || state.conflict)) {
        FitlixButton("Готово", { focus.clearFocus() }, Modifier.fillMaxWidth())
    } else {
        FitlixButton(if (state.error == null) "Сохранить изменения" else "Повторить",
            { focus.clearFocus(); progress.save() }, Modifier.fillMaxWidth(), enabled = enabled && form.validRecord)
    }
    if (!typing) {
        Spacer(Modifier.height(12.dp))
        LinkButton("Отменить правки", { progress.back() }, enabled)
    }
}

@Composable
private fun DeleteRecord(progress: ProgressController, state: RecordState, summary: Summary, enabled: Boolean) {
    DiaryDialog("Удалить тренировку?", { progress.back() }) {
        val name = summary.name.ifBlank { "Без названия" }
        Text("Запись «$name» за ${summary.date.displayDate("d MMMM yyyy")} исчезнет из календаря и истории упражнений. Восстановить запись нельзя.",
            style = T.body, color = C.secondary)
        if (state.conflict) Text("Тренировка изменилась. Загрузите её и проверьте перед удалением.", color = C.error)
        state.error?.let { Text(it, color = C.error) }
        if (!enabled) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (state.conflict) FitlixButton("Загрузить из аккаунта", progress::reload, Modifier.fillMaxWidth(), enabled = enabled)
        else FitlixButton(if (state.error == null) "Удалить тренировку" else "Повторить",
            progress::delete, Modifier.fillMaxWidth(), ButtonVariant.Danger, enabled)
        FitlixButton("Оставить запись", { progress.back() }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
    }
}

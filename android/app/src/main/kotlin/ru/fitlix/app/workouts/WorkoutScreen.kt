package ru.fitlix.app.workouts

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId

private data class Target(val block: EditableBlock, val index: Int) {
    val line get() = block.lines[index]
    val key get() = block.id to line.id
    val ready get() = line.ready(block.cardio)
    val label get() = when {
        !block.cardio -> (if (ready) "Отметить" else "Ввести") + " подход ${index + 1}"
        ready -> "Отметить кардио выполненным"
        !line.secondValid(true) -> "Исправить дистанцию"
        else -> "Ввести время"
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WorkoutScreen(diary: Diary, recorder: Recorder, state: Recording) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val draft = state.draft
    val enabled = !ui.loading
    val differences = remember(draft, state.confirmed, state.conflict) {
        if (state.conflict) compare(draft, state.confirmed) else emptyList()
    }
    val byBlock = remember(differences) { differences.groupBy { it.blockId } }
    val typing = WindowInsets.isImeVisible
    val focus = LocalFocusManager.current
    var details by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Pair<String, String>?>(null) }
    val requesters = remember { mutableMapOf<Pair<String, String>, FocusRequester>() }
    val targets = draft.blocks.flatMap { block -> block.lines.indices.map { Target(block, it) } }
        .filter { !it.line.done || !it.line.valid(it.block.cardio) }
    val target = targets.firstOrNull { it.key == selected } ?: targets.firstOrNull()
    var confirm by remember { mutableStateOf<String?>(null) }
    fun toggle(block: EditableBlock, line: Line) {
        focus.clearFocus()
        selected = null
        recorder.edit(true) { change(block.id) { it.replace(line.copy(done = !line.done)) } }
    }
    fun finish() { focus.clearFocus(); confirm = "finish" }

    FitlixScaffold(statusBarColor = C.hero, bottomAction = {
        if (state.conflict) {
            FitlixButton("Сверить изменения", { focus.clearFocus(); confirm = "compare" },
                Modifier.fillMaxWidth(), enabled = enabled)
        } else if (state.failure != null && !typing) {
            FitlixButton("Повторить отправку", recorder::retry, Modifier.fillMaxWidth(), enabled = enabled && !state.saving)
            Spacer(Modifier.height(6.dp))
            FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), enabled = false)
        } else {
            if (!typing && !state.restored) {
                FitlixButton(if (draft.blocks.isEmpty()) "Открыть каталог" else "＋  Добавить упражнение",
                    { diary.openCatalog(true) }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
                Spacer(Modifier.height(6.dp))
            }
            if (target != null) {
                FitlixButton(target.label, {
                    if (target.ready) toggle(target.block, target.line)
                    else requesters[target.key]?.requestFocus()
                }, Modifier.fillMaxWidth(), enabled = enabled)
            } else if (draft.canFinish && state.failure == null) {
                FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), enabled = enabled)
            } else if (typing) {
                FitlixButton("Готово", { focus.clearFocus() }, Modifier.fillMaxWidth())
            }
        }
    }) {
        WorkoutHeader(state, diary) { details = !details }
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Feedback(diary)
            RecoveryNotice(state, targets.firstOrNull()?.let { next ->
                if (next.block.cardio) "Продолжайте с кардио «${next.block.exercise.name}»."
                else "${next.block.exercise.name} · продолжайте с подхода №${next.index + 1}."
            })
            byBlock[null]?.forEach { ComparisonCard(it) }
            if (details || draft.blocks.isEmpty() || !draft.validDetails) {
                Details(draft, state.confirmed, recorder, enabled, !state.conflict) { confirm = "cancel" }
            }
            draft.blocks.forEachIndexed { index, block ->
                key(block.id) {
                    ExerciseCard(block, index, state, recorder, enabled, requesters,
                        onFocus = { selected = block.id to it }, onToggle = { toggle(block, it) })
                    byBlock[block.id]?.forEach { ComparisonCard(it) }
                }
            }
            if (state.conflict) {
                val localIds = draft.blocks.mapTo(mutableSetOf()) { it.id }
                differences.filter { it.blockId != null && it.blockId !in localIds }.forEach { ComparisonCard(it) }
            }
            if (state.restored || state.conflict || state.failure != null) {
                FitlixButton(if (draft.blocks.isEmpty()) "Открыть каталог" else "＋  Добавить упражнение",
                    { diary.openCatalog(true) }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
            }
            if (draft.canFinish && target != null && state.failure == null && !state.conflict) {
                FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), enabled = enabled)
            }
            if (!details && draft.blocks.isNotEmpty() && draft.validDetails) {
                LinkButton("Отменить тренировку", { confirm = "cancel" }, enabled && !state.conflict)
            }
        }
    }
    when (confirm) {
        "compare" -> if (state.conflict) ReviewChanges(differences, draft.validDetails && draft.validResults,
            { confirm = null }) { usePhone -> confirm = null; recorder.resolve(usePhone) }
        "cancel" -> {
            val plan = state.confirmed.sourcePlan
            val note = if (plan != null) " План «${plan.name.ifBlank { "Без названия" }}» вернётся на ${plan.date.displayDate()}." else ""
            Confirm("Отменить тренировку?", "Результаты этого занятия будут удалены без возможности восстановления.$note",
                "Отменить тренировку", { confirm = null }) { confirm = null; diary.end(cancel = true) }
        }
        "finish" -> AlertDialog(
            onDismissRequest = { confirm = null }, containerColor = C.surface,
            title = { Text("Завершить тренировку?", style = T.section) },
            text = { Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text("Сохраним за ${draft.date.displayDate("d MMMM yyyy")} только отмеченные результаты.")
                draft.blocks.forEachIndexed { index, block ->
                    val done = block.lines.filter { it.done }
                    if (done.isNotEmpty()) {
                        val value = if (block.cardio) done.single().cardio().let { cardioText(it.durationMinutes, it.distanceMeters) }
                            else count(done.size, "подход", "подхода", "подходов")
                        Text("${index + 1}. ${block.exercise.name} · $value", style = T.label)
                    }
                }
            } },
            confirmButton = { TextButton({ confirm = null; diary.end(cancel = false) }, enabled = draft.canFinish && enabled) {
                Text("Завершить тренировку") } },
            dismissButton = { TextButton({ confirm = null }) { Text("Продолжить запись") } },
        )
    }
}

@Composable
private fun WorkoutHeader(state: Recording, diary: Diary, details: () -> Unit) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val sets = state.draft.blocks.filterNot { it.cardio }.flatMap { it.lines }
    val completed = sets.count { it.done }
    val start = OffsetDateTime.parse(state.confirmed.startedAt)
    Column(Modifier.fillMaxWidth().background(C.hero).padding(18.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Fitlix", style = T.section, color = C.highlight, modifier = Modifier.weight(1f))
            TextButton(onClick = details) { Text("Сведения", color = C.meta, style = T.label) }
            TextButton(onClick = diary::home, enabled = !ui.loading) { Text("Свернуть", color = C.surface, style = T.label) }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                val source = state.confirmed.sourceWorkout
                val mode = when {
                    source != null -> "ПОВТОР  /  "
                    state.confirmed.sourcePlan != null -> "ПО ПЛАНУ  /  "
                    else -> ""
                }
                val time = start.toLocalTime().withNano(0).withSecond(0)
                Text(mode + state.draft.date.displayDate().uppercase() + "  ·  " + time, style = T.meta, color = C.highlight)
                Text(state.draft.name.ifBlank { "Активная тренировка" }, style = T.title, color = C.surface)
                if (source != null) Text("По записи от ${source.date.displayDate()}", style = T.small, color = C.meta)
                val status = when {
                    state.conflict -> "Есть изменения на сервере"
                    state.failure != null -> "Не сохранено"
                    !state.draft.validResults || !state.draft.validDetails -> "Исправьте ошибки ввода"
                    state.pending -> "Сохраняем…"
                    else -> "Изменения сохранены"
                }
                Text(status, style = T.small, color = C.meta)
            }
            if (sets.isNotEmpty()) Box(contentAlignment = Alignment.Center) {
                CircularProgressIndicator(progress = { completed.toFloat() / sets.size }, Modifier.size(74.dp),
                    color = C.highlight, trackColor = C.secondary, strokeWidth = 3.dp)
                Text("$completed / ${sets.size}", style = T.button, color = C.surface)
            }
        }
    }
}

@Composable
private fun Details(draft: Draft, workout: Workout, recorder: Recorder, enabled: Boolean, canCancel: Boolean, cancel: () -> Unit) {
    val context = LocalContext.current
    val date = LocalDate.parse(draft.date)
    val today = LocalDate.now(OffsetDateTime.parse(workout.startedAt).offset)
    DiaryCard {
        Text("Сведения о тренировке", style = T.section)
        DiaryInput(draft.name, "Название тренировки", Modifier.fillMaxWidth(), hint = "Название тренировки", enabled = enabled,
            invalid = !draft.validName, focus = { if (!it) recorder.schedule() }) { recorder.edit { copy(name = it) } }
        if (!draft.validName) Text("Название должно занимать одну строку и содержать до 100 символов.", style = T.label, color = C.error)
        FitlixButton(draft.date.displayDate("d MMMM yyyy"), {
            DatePickerDialog(context, { _, y, m, d ->
                val selected = LocalDate.of(y, m + 1, d)
                if (selected <= today) recorder.edit(true) { copy(date = selected.toString()) }
            }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                datePicker.maxDate = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.show()
        }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
        DiaryInput(draft.notes, "Заметки", Modifier.fillMaxWidth(), hint = "Заметки", enabled = enabled, multiline = true,
            invalid = !draft.validNotes, focus = { if (!it) recorder.schedule() }) { recorder.edit { copy(notes = it) } }
        if (!draft.validNotes) Text("Проверьте текст заметок. Максимум 2000 символов.", style = T.label, color = C.error)
        LinkButton("Отменить тренировку", cancel, enabled && canCancel)
    }
}

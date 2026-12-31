package ru.fitlix.app.workouts

import android.app.DatePickerDialog
import android.os.SystemClock
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.exercises.demoFor
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.rememberDemos
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.ZoneId
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

private data class Target(val block: EditableBlock, val index: Int) {
    val line get() = block.lines[index]
    val key get() = block.id to line.id
    val ready get() = line.ready(block.cardio)
    val restDetail get() = when {
        block.cardio -> cardioText(line.cardio().durationMinutes, line.cardio().distanceMeters).ifEmpty { "Введите время" }
        !ready -> "Введите результат"
        line.first.isEmpty() -> "${line.second} повт."
        else -> (if (block.exercise.isBodyweight) "+" else "") + "${line.first} кг × ${line.second}"
    }
    val label get() = when {
        !block.cardio -> (if (ready) "Отметить" else "Ввести") + " подход ${index + 1}"
        ready -> if (block.exercise.name == "Бег") "Отметить бег выполненным" else "Отметить «${block.exercise.name}»"
        !line.secondValid(true) -> "Исправить дистанцию"
        else -> "Ввести время"
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WorkoutScreen(diary: Diary, recorder: Recorder, state: Recording) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val draft = state.draft
    val rest by recorder.rest.timer.collectAsStateWithLifecycle()
    val timer = rest
    val restBlock = timer?.let { active -> draft.blocks.find { it.id == active.blockId } }
    val restIndex = restBlock?.lines?.indexOfFirst { it.id == timer?.setId && it.done } ?: -1
    val enabled = !ui.loading
    val differences = remember(draft, state.confirmed, state.conflict) {
        if (state.conflict) compare(draft, state.confirmed) else emptyList()
    }
    val byBlock = remember(differences) { differences.groupBy { it.blockId } }
    val typing = WindowInsets.isImeVisible
    val focus = LocalFocusManager.current
    val haptics = LocalHapticFeedback.current
    val scroll = rememberScrollState()
    val demos = rememberDemos()
    val order = rememberExerciseOrder(draft.blocks, scroll) { id, delta ->
        recorder.edit(true) { move(id, delta) }
    }
    var details by remember { mutableStateOf(false) }
    var noteFor by remember(recorder) { mutableStateOf<Exercise?>(null) }
    val showDetails = details || draft.blocks.isEmpty() || !draft.validDetails
    var selected by remember { mutableStateOf<Pair<String, String>?>(null) }
    val requesters = remember { mutableMapOf<Pair<String, String>, FocusRequester>() }
    val targets = draft.blocks.flatMap { block -> block.lines.indices.map { Target(block, it) } }
        .filter { !it.line.done || !it.line.valid(it.block.cardio) }
    val target = targets.firstOrNull { it.key == selected } ?: targets.firstOrNull()
    var confirm by remember { mutableStateOf<String?>(null) }
    var removed by remember(recorder, state.conflict) { mutableStateOf<RemovedResult?>(null) }
    LaunchedEffect(removed) {
        if (removed != null) {
            delay(5_000)
            removed = null
        }
    }
    fun toggle(block: EditableBlock, line: Line) {
        focus.clearFocus()
        selected = null
        val completed = !line.done
        val changed = recorder.mark(block.id, line.id, completed, SystemClock.elapsedRealtime())
        if (changed && completed && !block.cardio) {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
        }
    }
    fun finish() { focus.clearFocus(); confirm = "finish" }
    val addExercise: @Composable () -> Unit = {
        FitlixButton("Добавить упражнение", { diary.openCatalog(true) },
            Modifier.fillMaxWidth(), if (target == null && !draft.canFinish) ButtonVariant.Primary else ButtonVariant.SecondaryCompact,
            enabled) { Icon(painterResource(R.drawable.add_set), null) }
    }

    FitlixScaffold(statusBarColor = C.hero, scroll = scroll, bottomAction = {
        removed?.let { result ->
            UndoRemoval(result, enabled) {
                recorder.edit(true) { result.restore(this) }
                removed = null
            }
            Spacer(Modifier.height(12.dp))
        }
        if (state.conflict) {
            FitlixButton("Сверить изменения", { focus.clearFocus(); confirm = "compare" },
                Modifier.fillMaxWidth(), enabled = enabled)
        } else if (timer != null && restBlock != null && restIndex >= 0) {
            if (!typing) {
                if (state.failure == null) addExercise()
                else FitlixButton("Повторить отправку", recorder::retry, Modifier.fillMaxWidth(), enabled = enabled && !state.saving)
                Spacer(Modifier.height(12.dp))
            }
            if (timer.finished) {
                val action = when {
                    target == null -> "К тренировке"
                    target.block.cardio -> "К кардио"
                    else -> "К подходу ${target.index + 1}"
                }
                FinishedRest(target?.block?.exercise?.name ?: restBlock.exercise.name,
                    target?.restDetail ?: "Подход ${restIndex + 1} выполнен", action) {
                    recorder.rest.stop()
                    if (target != null) requesters[target.key]?.requestFocus()
                }
            } else RestPanel(recorder.rest, timer, restIndex + 1)
        } else if (state.failure != null && !typing) {
            FitlixButton("Повторить отправку", recorder::retry, Modifier.fillMaxWidth(), enabled = enabled && !state.saving)
            Spacer(Modifier.height(12.dp))
            FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), enabled = false)
        } else {
            if (!typing && draft.blocks.isNotEmpty()) {
                addExercise()
                if (target != null || draft.canFinish) Spacer(Modifier.height(12.dp))
                if (target != null && draft.canFinish && state.failure == null) {
                    FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
                    Spacer(Modifier.height(12.dp))
                }
            }
            if (target != null) {
                FitlixButton(target.label, {
                    if (target.ready) toggle(target.block, target.line)
                    else requesters[target.key]?.requestFocus()
                }, Modifier.fillMaxWidth(), enabled = enabled,
                    icon = if (target.ready) ({ RhythmIcon(R.drawable.check, Modifier.size(20.dp)) }) else null)
            } else if (draft.canFinish && state.failure == null) {
                FitlixButton("Завершить тренировку", ::finish, Modifier.fillMaxWidth(), enabled = enabled) {
                    RhythmIcon(R.drawable.check, Modifier.size(20.dp))
                }
            } else if (typing) {
                FitlixButton("Готово", { focus.clearFocus() }, Modifier.fillMaxWidth())
            }
        }
    }) {
        WorkoutHeader(state, diary, showDetails, { focus.clearFocus(); confirm = "rest" }) { details = !details }
        Column(Modifier.fillMaxWidth().onGloballyPositioned { order.viewport = it.boundsInRoot() }.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(if (draft.blocks.isEmpty()) 16.dp else 12.dp)) {
            Feedback(diary)
            RecoveryNotice(state, targets.firstOrNull()?.let { next ->
                if (next.block.cardio) "Продолжайте с кардио «${next.block.exercise.name}»."
                else "${next.block.exercise.name} · продолжайте с подхода №${next.index + 1}."
            })
            byBlock[null]?.forEach { ComparisonCard(it) }
            if (showDetails) {
                Details(draft, state.confirmed, recorder, enabled) {
                    FitlixButton("Отменить тренировку", { confirm = "cancel" }, Modifier.fillMaxWidth(),
                        ButtonVariant.Warning, enabled && !state.conflict)
                }
            }
            if (draft.blocks.isEmpty()) DiaryCard(inset = 21.dp) {
                Text("Пока нет упражнений", style = T.section)
                Text("Выберите упражнения из каталога или создайте своё.", style = T.label, color = C.secondary)
                FitlixButton("Открыть каталог", { diary.openCatalog(true) }, Modifier.fillMaxWidth(), enabled = enabled)
            }
            ExerciseList(diary, draft.blocks, order) { block, index, owner, present ->
                val demo = demos.demoFor(block.exercise)
                ExerciseCard(block, index, state, recorder, enabled && present, requesters, owner, demo,
                    onFocus = { selected = block.id to it }, onToggle = { toggle(block, it) },
                    onNote = { focus.clearFocus(); noteFor = block.exercise },
                    onRemove = { lineId ->
                        focus.clearFocus()
                        val result = RemovedResult(block, index, lineId)
                        recorder.edit(true) { result.removeFrom(this) }
                        removed = result
                    },
                    onReplace = { focus.clearFocus(); diary.openReplacement(block.id) })
                byBlock[block.id]?.forEach { ComparisonCard(it) }
            }
            if (state.conflict) {
                val localIds = draft.blocks.mapTo(mutableSetOf()) { it.id }
                differences.filter { it.blockId != null && it.blockId !in localIds }.forEach { ComparisonCard(it) }
            }
            if (draft.blocks.isNotEmpty() && (state.conflict || state.failure != null)) addExercise()
        }
    }
    noteFor?.let { exercise ->
        ExerciseNoteDialog(exercise, close = { noteFor = null }) { diary.saveExerciseNote(exercise.id, it) }
    }
    when (confirm) {
        "rest" -> RestDialog(recorder.rest) { confirm = null }
        "compare" -> if (state.conflict) ReviewChanges(differences, draft.validDetails && draft.validResults,
            { confirm = null }) { usePhone -> confirm = null; recorder.resolve(usePhone) }
        "cancel" -> {
            val plan = state.confirmed.sourcePlan
            val note = if (plan != null) " План «${plan.name.ifBlank { "Без названия" }}» вернётся на ${plan.date.displayDate()}." else ""
            Confirm("Отменить тренировку?", "Результаты этого занятия будут удалены без возможности восстановления.$note",
                "Отменить тренировку", { confirm = null }, "Продолжить запись") { confirm = null; diary.end(cancel = true) }
        }
        "finish" -> DiaryDialog("Завершить тренировку?", { confirm = null }) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                WorkoutClock(state.confirmed.startedAt, draft.date, preview = true)
                Text("Сохраним за ${draft.date.displayDate("d MMMM yyyy")} только отмеченные результаты.", color = C.secondary, style = T.body)
                draft.blocks.forEachIndexed { index, block ->
                    val done = block.lines.filter { it.done }
                    if (done.isNotEmpty()) {
                        val value = if (block.cardio) done.single().cardio().let { cardioText(it.durationMinutes, it.distanceMeters) }
                            else count(done.size, "подход", "подхода", "подходов")
                        Text("${index + 1}. ${block.exercise.name} · $value", style = T.label)
                    }
                }
            }
            FitlixButton("Завершить тренировку", { confirm = null; diary.end(cancel = false) },
                Modifier.fillMaxWidth(), enabled = draft.canFinish && enabled)
            FitlixButton("Продолжить запись", { confirm = null }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
        }
    }
}

@Composable
private fun WorkoutHeader(state: Recording, diary: Diary, expanded: Boolean, rest: () -> Unit, details: () -> Unit) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val sets = state.draft.blocks.filterNot { it.cardio }.flatMap { it.lines }
    val completed = sets.count { it.done }
    val source = state.confirmed.sourceWorkout
    Column(Modifier.fillMaxWidth().background(C.hero).padding(horizontal = 20.dp, vertical = 16.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Brand(inverse = true)
            Spacer(Modifier.weight(1f))
            IconButton(rest, enabled = !ui.loading, modifier = Modifier.size(44.dp)) {
                Icon(painterResource(R.drawable.clock), "Таймер отдыха", Modifier.size(22.dp), tint = C.highlight)
            }
            if (state.draft.blocks.isNotEmpty()) {
                IconButton(details, enabled = !ui.loading, modifier = Modifier.size(44.dp).semantics {
                    stateDescription = if (expanded) "Раскрыто" else "Свёрнуто"
                }) {
                    Icon(painterResource(R.drawable.pencil), "Название, дата и заметки", tint = C.onHero)
                }
            }
            TextButton(onClick = diary::collapse, enabled = !ui.loading, modifier = Modifier.height(44.dp)) {
                Text("Свернуть", color = C.onHero, style = T.label)
            }
        }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(if (sets.isEmpty()) 8.dp else 4.dp)) {
                val mode = when {
                    source != null -> "ПОВТОР  /  "
                    state.confirmed.sourcePlan != null -> "ПО ПЛАНУ  /  "
                    else -> ""
                }
                Text(mode + state.draft.date.displayDate("d MMMM yyyy").uppercase(), style = T.meta, color = C.highlight)
                val names = if (ui.resumedFromCalendar) state.draft.blocks.map { it.exercise.name } else emptyList()
                Text(workoutTitle(state.draft.name, names), style = T.title, color = C.onHero)
                if (source != null) Text("По записи от ${source.date.displayDate()}", style = T.caption, color = C.meta)
                val status = when {
                    state.conflict -> "Есть изменения на сервере"
                    state.failure != null -> "Не сохранено"
                    !state.draft.validResults || !state.draft.validDetails -> "Исправьте ошибки ввода"
                    state.pending -> "Сохраняем…"
                    state.draft.blocks.isEmpty() -> null
                    else -> "Изменения сохранены"
                }
                status?.let { Text(it, Modifier.padding(top = 4.dp), style = T.small, color = C.meta) }
            }
            if (sets.isNotEmpty()) Box(contentAlignment = Alignment.Center) {
                CircularProgressIndicator(progress = { completed.toFloat() / sets.size }, Modifier.size(76.dp),
                    color = C.highlight, trackColor = C.highlight.copy(alpha = .2f), strokeWidth = 3.5.dp, gapSize = 0.dp)
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("$completed / ${sets.size}", style = T.number, color = C.onHero)
                    Text(plural(sets.size, "подход", "подхода", "подходов"), style = T.caption, color = C.meta)
                }
            }
        }
        ExerciseProgressBar(state.draft.blocks)
        WorkoutClock(state.confirmed.startedAt, state.draft.date)
    }
}

@Composable
private fun ExerciseProgressBar(blocks: List<EditableBlock>) {
    val progress = remember(blocks) { ExerciseProgress(blocks) }
    val percentColor = if (progress.total == 0) C.meta else C.highlight
    FlowRow(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {},
        horizontalArrangement = Arrangement.SpaceBetween) {
        Text("Упражнения", Modifier.align(Alignment.CenterVertically).padding(end = 8.dp),
            style = T.label, color = C.meta)
        Text(buildAnnotatedString {
            append("${progress.completed} из ${progress.total} · ")
            withStyle(SpanStyle(color = percentColor)) { append("${progress.percent} %") }
        }, style = T.number, color = C.onHero)
    }
    val colors = C
    Canvas(Modifier.fillMaxWidth().height(6.dp)) {
        val segments = progress.total.coerceAtLeast(1)
        val gap = minOf(4.dp.toPx(), size.width / (4 * segments))
        val width = (size.width - gap * (segments - 1)) / segments
        repeat(segments) { index ->
            drawRoundRect(
                color = if (progress.marks.getOrNull(index) == true) colors.highlight else colors.meta.copy(alpha = .28f),
                topLeft = Offset(index * (width + gap), 0f),
                size = Size(width, size.height),
                cornerRadius = CornerRadius(size.height / 2),
            )
        }
    }
}

@Composable
private fun Details(draft: Draft, workout: Workout, recorder: Recorder, enabled: Boolean, action: @Composable () -> Unit) {
    val context = LocalContext.current
    val date = LocalDate.parse(draft.date)
    val today = LocalDate.now(OffsetDateTime.parse(workout.startedAt).offset)
    WorkoutFields(draft, enabled, chooseDate = {
        DatePickerDialog(context, { _, y, m, d ->
            val selected = LocalDate.of(y, m + 1, d)
            if (selected <= today) recorder.edit(true) { copy(date = selected.toString()) }
        }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
            datePicker.maxDate = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.show()
    }, change = { recorder.edit(change = it) }, onBlur = { recorder.schedule() }, action = action)
}

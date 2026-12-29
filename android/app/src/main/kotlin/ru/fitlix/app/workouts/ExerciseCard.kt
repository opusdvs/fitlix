package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import ru.fitlix.app.Confirm
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.R
import ru.fitlix.app.exercises.*
import ru.fitlix.app.home.cardioText
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ExerciseCard(
    block: EditableBlock, index: Int, state: Recording, recorder: Recorder, enabled: Boolean,
    requesters: MutableMap<Pair<String, String>, FocusRequester>, order: ExerciseOrder, demo: Demo?,
    onFocus: (String) -> Unit, onToggle: (Line) -> Unit, onNote: () -> Unit, onReplace: () -> Unit,
) {
    val item = block.exercise
    val plan = state.confirmed.planGoals.find { it.id == block.id }
    val previous = state.confirmed.previousResults.find { it.blockId == block.id }
    var removeExercise by remember { mutableStateOf(false) }
    var removeSet by remember { mutableStateOf<String?>(null) }
    var showDemo by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val result = remember(block, state.conflict) { if (state.conflict) null else block.completedResult() }
    if (result != null && block.id in state.folded) {
        DiaryCard(inset = 0.dp) {
            CompletedHeader(item, index, enabled, Modifier.onGloballyPositioned(order.anchor(index)), summary = result) {
                recorder.toggleExercise(block.id)
            }
        }
        return
    }

    fun applyPrevious(lineId: String) {
        if (previous == null) return
        focus.clearFocus()
        onFocus(lineId)
        recorder.edit { change(block.id) { it.applyPrevious(lineId, previous) } }
    }

    fun dropExercise() {
        recorder.edit(true) { copy(blocks = blocks.filterNot { it.id == block.id }) }
        removeExercise = false
    }
    fun dropSet(id: String) {
        recorder.edit(true) { change(block.id) { b -> b.copy(lines = b.lines.filterNot { it.id == id }) } }
        removeSet = null
    }

    DiaryCard(inset = 0.dp, gap = 0.dp) {
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            val compact = maxWidth < 358.dp
            val gap = if (compact) 4.dp else 8.dp
            val inset = if (compact) 9.dp else 13.dp
            val stackActions = maxWidth - inset * 2 < 310.dp
            Column(Modifier.fillMaxWidth().padding(horizontal = inset).padding(top = 5.dp, bottom = 17.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (result != null) {
                    CompletedHeader(item, index, enabled) {
                        focus.clearFocus()
                        recorder.toggleExercise(block.id)
                    }
                } else {
                    ExerciseRow(item, demo, compact, Modifier.fillMaxWidth(), workout = true,
                        completed = block.cardio && block.lines.any { it.done }) { showDemo = true }
                }
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(gap)) {
                    order.Handle(index, item.name, enabled)
                    Spacer(Modifier.weight(1f))
                    if (result != null && demo != null) {
                        TextButton(onClick = { showDemo = true }) {
                            Icon(painterResource(R.drawable.play_technique),
                                "Показать технику упражнения «${item.name}»", tint = C.ink)
                            if (!compact) {
                                Spacer(Modifier.width(8.dp))
                                Text("Техника", color = C.ink, style = T.label)
                            }
                        }
                    }
                    if (!state.conflict) FitlixButton("Заменить", onReplace,
                        Modifier.semantics { contentDescription = "Заменить упражнение «${item.name}», позиция ${index + 1}" },
                        ButtonVariant.SecondaryCompact, enabled)
                    IconButton(
                        onClick = { if (block.hasInput) removeExercise = true else dropExercise() },
                        enabled = enabled, modifier = Modifier.size(44.dp).background(C.tint, S.control),
                    ) {
                        Icon(painterResource(R.drawable.remove_exercise), "Убрать из тренировки «${item.name}»", tint = C.action)
                    }
                }
                order.Controls(index, enabled)
                if (!state.conflict) ExerciseNote(item, enabled, onNote)
                if (block.cardio) {
                    plan?.cardio?.let { CardioHint("План", it) }
                    previous?.cardio?.let {
                        CardioHint(previous.date?.displayDate() ?: "Ранее", it, enabled) { applyPrevious(block.id) }
                    }
                } else if (block.lines.isNotEmpty()) {
                    SetHeading(item, plan, previous, compact, stackActions)
                }
                block.lines.forEachIndexed { i, line ->
                    key(line.id) {
                        val n = i + 1
                        val lineKey = block.id to line.id
                        val requester = remember { FocusRequester() }
                        DisposableEffect(lineKey) {
                            requesters[lineKey] = requester
                            onDispose { requesters.remove(lineKey) }
                        }
                        val actions: @Composable RowScope.() -> Unit = {
                            SetActions("подход $n «${item.name}»", enabled, stackActions,
                                onCopy = { recorder.edit(true) { change(block.id) { it.copySet(line.id) } } },
                                onRemove = {
                                    if (line.first.isEmpty() && line.second.isEmpty()) dropSet(line.id)
                                    else removeSet = line.id
                                },
                            )
                        }
                        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(if (block.cardio) gap + 4.dp else 4.dp)) {
                            if (!block.cardio) {
                                Text("$n", Modifier.width(if (compact) 16.dp else 24.dp), style = T.label,
                                    color = C.secondary, textAlign = TextAlign.Center)
                                SetHint(item, line, plan, previous, enabled, n) { applyPrevious(line.id) }
                            }
                            ResultInputs(block, line, n, requester, enabled, plan == null && previous == null,
                                onFocus = { if (it) onFocus(line.id) else recorder.schedule() },
                            ) { first, text ->
                                recorder.edit {
                                    change(block.id) { current ->
                                        val row = current.lines.firstOrNull { it.id == line.id }
                                        if (row == null) current else current.replace(row.input(first, text, block.cardio))
                                    }
                                }
                            }
                            if (!block.cardio) {
                                FitlixCheckbox("Готов, подход $n", line.done, { onToggle(line) },
                                    enabled = enabled && (line.done || line.ready(false)))
                                if (!stackActions) actions()
                            }
                        }
                        if (!block.cardio && stackActions) {
                            Row(Modifier.fillMaxWidth().padding(start = 20.dp),
                                horizontalArrangement = Arrangement.spacedBy(4.dp), content = actions)
                        }
                        if (!line.valid(block.cardio)) Text(
                            if (block.cardio) "Минуты — целое число от 1. Дистанция — от 0,001 км, до трёх знаков после запятой."
                            else "Повторения — целое число от 1. Вес — от 0 кг, до трёх знаков после запятой.",
                            style = T.small, color = C.error,
                        )
                        if (block.cardio && (line.done || state.conflict)) {
                            FitlixButton(
                                when {
                                    !line.done -> "Отметить выполненным"
                                    item.name == "Бег" -> "Бег выполнен"
                                    else -> "Выполнено"
                                },
                                { onToggle(line) }, Modifier.fillMaxWidth(), ButtonVariant.SecondaryCompact,
                                enabled && (line.done || line.ready(true)),
                                icon = if (line.done) ({ RhythmIcon(R.drawable.check, Modifier.size(20.dp)) }) else null,
                            )
                        }
                    }
                }
                if (!block.cardio) FitlixButton("Добавить подход", {
                    recorder.edit(true) { change(block.id) { it.copy(lines = it.lines + Line()) } }
                }, Modifier.fillMaxWidth(), ButtonVariant.SecondaryCompact, enabled) {
                    Icon(painterResource(R.drawable.add_set), null)
                }
            }
        }
    }
    if (state.confirmed.sourceWorkout != null && previous == null && block.lines.none { it.done }) {
        Text("Нет данных для сравнения", color = C.secondary, style = T.small)
    }
    if (item.isBodyweight && block.lines.isNotEmpty()) {
        Notice("Дополнительный вес", "Если занимаетесь без отягощения, оставьте 0 кг.")
    }
    if (showDemo && demo != null) DemoDialog(item.name, demo) { showDemo = false }
    if (removeExercise) Confirm("Убрать упражнение?", "Записанные показатели будут потеряны.",
        "Удалить", { removeExercise = false }, accept = ::dropExercise)
    removeSet?.let { id ->
        Confirm("Удалить подход?", "Записанные показатели будут потеряны.", "Удалить", { removeSet = null }) { dropSet(id) }
    }
}

@Composable
private fun CompletedHeader(
    item: Exercise, index: Int, enabled: Boolean, modifier: Modifier = Modifier,
    summary: String? = null, onClick: () -> Unit,
) {
    val collapsed = summary != null
    val action = if (collapsed) "Раскрыть" else "Свернуть"
    Row(
        modifier.fillMaxWidth().clip(if (collapsed) S.card else S.control)
            .clickable(enabled = enabled, role = Role.Button, onClick = onClick)
            .semantics {
                contentDescription = "$action упражнение «${item.name}», позиция ${index + 1}"
                stateDescription = summary ?: "Выполнено"
            }
            .then(if (collapsed) Modifier.padding(horizontal = 16.dp, vertical = 12.dp) else Modifier),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(Modifier.size(24.dp).background(C.success, S.check), contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.check), null, Modifier.size(16.dp), tint = C.onSuccess)
        }
        if (summary == null) {
            ExerciseLabel(item, Modifier.weight(1f), workout = true, completed = true)
        } else {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(item.name, style = T.section)
                Text(summary, style = T.small, color = C.ink)
            }
        }
        Box(Modifier.size(44.dp).background(C.soft, S.control), contentAlignment = Alignment.Center) {
            Icon(painterResource(R.drawable.chevron_right), null,
                Modifier.size(8.dp, 14.dp).rotate(if (collapsed) 90f else -90f), tint = C.ink)
        }
    }
}

@Composable
private fun RowScope.SetActions(
    name: String, enabled: Boolean, withLabel: Boolean, onCopy: () -> Unit, onRemove: () -> Unit,
) {
    val copy = painterResource(R.drawable.copy_set)
    if (withLabel) {
        FitlixButton("Копировать", onCopy, Modifier.weight(1f), ButtonVariant.SecondaryCompact, enabled) {
            Icon(copy, "Копировать $name")
        }
    } else {
        IconButton(onCopy, Modifier.size(44.dp).background(C.tint, S.field), enabled = enabled) {
            Icon(copy, "Копировать $name", tint = C.ink)
        }
    }
    IconButton(onRemove, Modifier.size(44.dp), enabled = enabled) {
        Icon(painterResource(R.drawable.remove_set), "Удалить $name", tint = C.secondary)
    }
}

@Composable
private fun SetHeading(item: Exercise, plan: Hint?, previous: Hint?, compact: Boolean, stackActions: Boolean) {
    val style = if (compact) T.caption else T.small
    val reference = when {
        plan != null && previous != null -> ""
        plan != null -> "План"
        else -> previous?.date?.displayDate("d MMM")?.trimEnd('.') ?: "Ранее"
    }
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("№", Modifier.width(if (compact) 16.dp else 24.dp), style = style, color = C.secondary, textAlign = TextAlign.Center)
        for (label in listOf(reference, if (item.isBodyweight) "+ кг" else "Вес, кг", "Повт.")) {
            Text(label, Modifier.weight(1f), style = style, color = C.secondary, textAlign = TextAlign.Center)
        }
        Text("Готов", Modifier.width(44.dp), style = style, color = C.secondary, textAlign = TextAlign.Center)
        if (!stackActions) {
            Text("Копия", Modifier.width(44.dp), style = style, color = C.secondary, textAlign = TextAlign.Center)
            Spacer(Modifier.width(44.dp))
        }
    }
}

@Composable
private fun RowScope.SetHint(
    item: Exercise, line: Line, plan: Hint?, previous: Hint?, enabled: Boolean, number: Int, onApply: () -> Unit,
) {
    fun value(lift: Lift?) = lift?.let {
        val weight = it.weightGrams?.let { grams -> (if (item.isBodyweight) "+" else "") + formatAmount(grams) } ?: "—"
        "$weight × ${it.reps ?: "—"}"
    } ?: "—"
    val target = plan?.sets?.find { it.id == line.id }
    val past = previous?.sets?.find { it.id == line.id }
    val combined = plan != null && previous != null
    val style = if (combined) T.caption else T.small
    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
        if (combined) {
            Text("План", style = T.caption, color = C.secondary)
            Text(value(target), style = T.caption)
            Text(previous.date?.displayDate("d MMM")?.trimEnd('.') ?: "Ранее", style = T.caption, color = C.secondary)
        }
        if (past == null) {
            Text(if (previous == null) value(target) else "—", color = C.secondary, textAlign = TextAlign.Center, style = style)
        } else {
            Box(Modifier.previousResult(enabled, "Подставить в подход $number «${item.name}»", onApply),
                contentAlignment = Alignment.Center) {
                Text(value(past), style = style, color = C.ink, textAlign = TextAlign.Center,
                    textDecoration = TextDecoration.Underline)
            }
        }
    }
}

@Composable
private fun Modifier.previousResult(enabled: Boolean, label: String, onApply: () -> Unit) =
    fillMaxWidth().heightIn(min = 44.dp).clip(S.field).background(if (enabled) C.tint else C.soft)
        .clickable(enabled = enabled, role = Role.Button, onClickLabel = label, onClick = onApply)

@Composable
private fun RowScope.ResultInputs(
    block: EditableBlock, line: Line, number: Int, requester: FocusRequester, enabled: Boolean, showPlaceholder: Boolean,
    onFocus: (Boolean) -> Unit, change: (Boolean, String) -> Unit,
) {
    val cardio = block.cardio
    val focusFirst = !line.firstValid(cardio) || line.secondValid(cardio) && (cardio || line.first.isEmpty())
    for (first in listOf(true, false)) {
        val label = when {
            cardio -> if (first) "Время, мин" else "Дистанция, км"
            !first -> "Повт."
            block.exercise.isBodyweight -> "+ кг"
            else -> "Кг"
        }
        val hint = when {
            cardio -> if (first) "Минуты" else "По желанию"
            first && block.exercise.isBodyweight -> "0"
            showPlaceholder -> "—"
            else -> ""
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (cardio) Text(label, color = C.secondary, style = T.label)
            val focus = if (focusFirst == first) Modifier.focusRequester(requester) else Modifier
            DiaryInput(
                if (first) line.first else line.second,
                "${block.exercise.name}, $label, $number", Modifier.fillMaxWidth().then(focus),
                hint = hint, enabled = enabled, numeric = true, decimal = first != cardio,
                done = line.done && !cardio, metric = cardio,
                invalid = if (first) !line.firstValid(cardio) else !line.secondValid(cardio),
                focus = onFocus,
            ) { change(first, it) }
        }
    }
}

@Composable
private fun CardioHint(title: String, data: Cardio, enabled: Boolean = true, onApply: (() -> Unit)? = null) {
    val value = cardioText(data.durationMinutes, data.distanceMeters)
    if (value.isEmpty()) return
    val modifier = if (onApply == null) Modifier else
        Modifier.previousResult(enabled, "Подставить результат кардио", onApply).padding(horizontal = 12.dp, vertical = 4.dp)
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        RhythmIcon(R.drawable.clock, Modifier.size(16.dp))
        Text("$title · $value", Modifier.weight(1f), style = T.small, color = if (onApply == null) C.secondary else C.ink)
        if (onApply != null) Text("Подставить", style = T.small, color = C.ink, textDecoration = TextDecoration.Underline)
    }
}

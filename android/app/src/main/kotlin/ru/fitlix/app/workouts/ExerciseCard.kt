package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.Confirm
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.home.cardioText
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ExerciseCard(
    block: EditableBlock, index: Int, state: Recording, recorder: Recorder, enabled: Boolean,
    requesters: MutableMap<Pair<String, String>, FocusRequester>, onFocus: (String) -> Unit, onToggle: (Line) -> Unit,
) {
    val item = block.exercise
    val plan = state.confirmed.planGoals.find { it.id == block.id }
    val previous = state.confirmed.previousResults.find { it.blockId == block.id }
    val repeating = state.confirmed.sourceWorkout != null
    val showPrevious = !block.cardio && (repeating || previous != null)
    val noHistory = repeating && previous == null && block.lines.none { it.done }
    var options by remember { mutableStateOf(false) }
    var removal by remember { mutableStateOf<String?>(null) }
    fun remove(id: String) {
        recorder.edit(true) {
            if (id == "block") copy(blocks = blocks.filterNot { it.id == block.id })
            else change(block.id) { b -> b.copy(lines = b.lines.filterNot { it.id == id }) }
        }
        removal = null
    }
    DiaryCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(item.name, Modifier.weight(1f), style = T.section)
            FitlixBadge(when { block.cardio -> "Кардио"; item.isBodyweight -> "Свой вес"; else -> "Силовое" })
            Box {
                IconButton({ options = true }, enabled = enabled, modifier = Modifier.semantics {
                    contentDescription = "Действия с упражнением ${index + 1}"
                }) { Text("⋮", style = T.section) }
                DropdownMenu(options, { options = false }) {
                    for (step in listOf(-1, 1)) {
                        DropdownMenuItem(
                            text = { Text(if (step < 0) "Вверх" else "Вниз") },
                            enabled = index + step in state.draft.blocks.indices,
                            onClick = { options = false; recorder.edit(true) { move(block.id, step) } },
                        )
                    }
                    if (showPrevious) block.lines.forEachIndexed { i, line ->
                        DropdownMenuItem({ Text("Удалить подход ${i + 1}") }, {
                            options = false
                            if (line.first.isEmpty() && line.second.isEmpty()) remove(line.id) else removal = line.id
                        })
                    }
                    DropdownMenuItem({ Text("Убрать упражнение", color = C.error) }, {
                        options = false
                        if (block.hasInput) removal = "block" else remove("block")
                    })
                }
            }
        }
        if (block.cardio) {
            plan?.cardio?.let { CardioHint("План", it) }
            previous?.cardio?.let { CardioHint(previous.date?.displayDate() ?: "Ранее", it) }
        } else if (item.isBodyweight) Text("Указывайте только дополнительный вес.", color = C.secondary, style = T.small)

        block.lines.forEachIndexed { i, line ->
            key(line.id) {
                val n = i + 1
                if (!block.cardio) {
                    val goal = plan?.sets?.find { it.id == line.id }
                    if (goal != null) Text("План · ${goal.text(item.isBodyweight, units = true)}", color = C.ink, style = T.small)
                }
                val cardio = block.cardio
                val left = if (cardio) "Время, мин" else if (item.isBodyweight) "+ кг" else "Кг"
                val right = if (cardio) "Дистанция, км" else "Повт."
                if (i == 0) {
                    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        if (!cardio) Text("№", Modifier.width(20.dp), style = T.caption)
                        if (showPrevious) Text(previous?.date?.displayDate("d MMM")?.trimEnd('.') ?: "Ранее",
                            Modifier.weight(1f), color = C.secondary, textAlign = TextAlign.Center, style = T.caption)
                        Text(left, Modifier.weight(1f), textAlign = TextAlign.Center, style = T.caption)
                        Text(right, Modifier.weight(1f), textAlign = TextAlign.Center, style = T.caption)
                        Text("Готов", Modifier.width(44.dp), style = T.caption)
                        if (!cardio && !showPrevious) Spacer(Modifier.width(44.dp))
                    }
                }
                val requester = remember { FocusRequester() }
                val lineKey = block.id to line.id
                DisposableEffect(lineKey) {
                    requesters[lineKey] = requester
                    onDispose { requesters.remove(lineKey) }
                }
                val focusFirst = !line.firstValid(cardio) || line.secondValid(cardio) && (cardio || line.first.isEmpty())
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    if (!cardio) Text(n.toString(), Modifier.width(20.dp), style = T.label)
                    if (showPrevious) {
                        val last = previous?.sets?.find { it.id == line.id }
                        Text(last?.text(item.isBodyweight) ?: "—", Modifier.weight(1f), color = C.secondary,
                            textAlign = TextAlign.Center, style = T.small)
                    }
                    for (isLeft in listOf(true, false)) {
                        val input = if (focusFirst == isLeft) Modifier.focusRequester(requester) else Modifier
                        DiaryInput(
                            if (isLeft) line.first else line.second,
                            "${item.name}, ${if (isLeft) left else right}, $n", Modifier.weight(1f).then(input),
                            hint = if (cardio && !isLeft) "Необяз." else if (item.isBodyweight && isLeft) "0" else "—",
                            enabled = enabled, numeric = true, decimal = isLeft != cardio, done = line.done,
                            invalid = if (isLeft) !line.firstValid(cardio) else !line.secondValid(cardio),
                            focus = { if (it) onFocus(line.id) else recorder.schedule() },
                        ) { text ->
                            recorder.edit {
                                change(block.id) { current ->
                                    val edited = current.lines.firstOrNull { it.id == line.id }
                                    if (edited == null) current else current.replace(edited.input(isLeft, text, cardio))
                                }
                            }
                        }
                    }
                    FitlixCheckbox(if (cardio) "Выполнено, ${item.name}" else "Готов, подход $n", line.done,
                        { onToggle(line) }, enabled = enabled && (line.done || line.ready(cardio)))
                    if (!cardio && !showPrevious) IconButton(
                        onClick = { if (line.first.isEmpty() && line.second.isEmpty()) remove(line.id) else removal = line.id },
                        modifier = Modifier.size(44.dp).semantics { contentDescription = "Удалить подход $n" }, enabled = enabled,
                    ) { Text("×", color = C.secondary, style = T.section) }
                }
                if (!line.valid(cardio)) Text(
                    if (cardio) "Минуты — целое число от 1. Дистанция — от 0,001 км, до трёх знаков после запятой."
                    else "Повторения — целое число от 1. Вес — от 0 кг, до трёх знаков после запятой.",
                    style = T.small, color = C.error,
                )
                if (cardio && line.done) FitlixBadge("Готово", tone = BadgeTone.Success)
            }
        }
        if (noHistory) {
            Text("Нет данных для сравнения", color = C.secondary, style = T.label)
            Text("Запишите первый результат этого упражнения.", color = C.secondary, style = T.small)
        }
        if (!block.cardio) FitlixButton("Добавить подход", {
            recorder.edit(true) { change(block.id) { it.copy(lines = it.lines + Line()) } }
        }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
    }
    removal?.let { id ->
        Confirm(if (id == "block") "Убрать упражнение?" else "Удалить подход?",
            "Записанные показатели будут потеряны.", "Удалить", { removal = null }) { remove(id) }
    }
}

private fun Lift.text(bodyweight: Boolean, units: Boolean = false): String {
    val weight = weightGrams?.let {
        (if (bodyweight) "+" else "") + formatAmount(it) + if (units) " кг" else ""
    } ?: "—"
    return "$weight × ${reps ?: "—"}"
}

@Composable
private fun CardioHint(title: String, data: Cardio) {
    val value = cardioText(data.durationMinutes, data.distanceMeters)
    if (value.isNotEmpty()) Text("$title · $value", style = T.small, color = C.secondary)
}

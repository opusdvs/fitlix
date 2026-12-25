package ru.fitlix.app.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.Confirm
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.R
import ru.fitlix.app.exercises.Demo
import ru.fitlix.app.exercises.PlanExerciseIcon
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.EditableBlock
import ru.fitlix.app.workouts.ExerciseOrder
import ru.fitlix.app.workouts.Line
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun PlanBlock(
    calendar: CalendarController, block: EditableBlock, index: Int, order: ExerciseOrder, enabled: Boolean, demo: Demo?,
) {
    var removeExercise by remember { mutableStateOf(false) }
    var removeSet by remember { mutableStateOf<String?>(null) }
    val item = block.exercise
    val cardio = block.cardio
    val left = when {
        cardio -> "Время, мин"
        item.isBodyweight -> "+ кг"
        else -> "Вес, кг"
    }
    val right = if (cardio) "Дистанция, км" else "Повторения"
    fun update(edit: (EditableBlock) -> EditableBlock) = calendar.edit { change(block.id, edit) }
    fun dropExercise() {
        calendar.edit { copy(blocks = blocks.filterNot { it.id == block.id }) }
        removeExercise = false
    }
    fun dropSet(id: String) {
        update { current -> current.copy(lines = current.lines.filterNot { it.id == id }) }
        removeSet = null
    }
    DiaryCard(gap = 8.dp) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            order.Handle(index, item.name, enabled)
            PlanExerciseIcon(item.name, demo, Modifier.size(48.dp))
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(item.name, style = T.section)
                FitlixBadge(when {
                    cardio -> "Кардио"
                    item.isBodyweight -> "Свой вес"
                    else -> "Силовое"
                })
            }
            IconButton(
                onClick = { if (block.hasInput) removeExercise = true else dropExercise() },
                enabled = enabled, modifier = Modifier.size(44.dp).background(C.tint, S.control),
            ) {
                Icon(painterResource(R.drawable.remove_exercise), "Убрать из плана «${item.name}»", tint = C.action)
            }
        }
        order.Controls(index, enabled)
        if (item.isBodyweight) Text("Укажите только дополнительный вес.", style = T.small, color = C.secondary)
        if (block.lines.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(if (cardio) 12.dp else 6.dp)) {
                if (!cardio) Text("№", Modifier.width(32.dp), color = C.secondary, style = T.small, textAlign = TextAlign.Center)
                for (label in listOf(left, right)) {
                    Text(label, Modifier.weight(1f), color = C.secondary,
                        style = if (cardio) T.label else T.small,
                        textAlign = if (cardio) TextAlign.Start else TextAlign.Center)
                }
                if (!cardio) Spacer(Modifier.width(44.dp))
            }
        }
        block.lines.forEachIndexed { i, line ->
            key(line.id) {
                val n = i + 1
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (cardio) 12.dp else 6.dp)) {
                    if (!cardio) Text("$n", Modifier.width(32.dp), style = T.label, color = C.secondary, textAlign = TextAlign.Center)
                    for (first in listOf(true, false)) {
                        DiaryInput(
                            if (first) line.first else line.second,
                            "${item.name}, ${if (first) left else right}, $n", Modifier.weight(1f),
                            hint = if (cardio) "По желанию" else "—", numeric = true, metric = cardio,
                            decimal = first != cardio, enabled = enabled,
                            invalid = if (first) !line.firstValid(cardio) else !line.secondValid(cardio),
                        ) { text ->
                            update { current ->
                                val row = current.lines.firstOrNull { it.id == line.id }
                                if (row == null) current else current.replace(row.input(first, text, cardio))
                            }
                        }
                    }
                    if (!cardio) IconButton(
                        onClick = {
                            if (line.first.isEmpty() && line.second.isEmpty()) dropSet(line.id) else removeSet = line.id
                        },
                        modifier = Modifier.size(44.dp).semantics { contentDescription = "Удалить подход $n" },
                        enabled = enabled,
                    ) { Icon(painterResource(R.drawable.remove_set), null, tint = C.secondary) }
                }
                if (!line.valid(cardio)) Text(
                    if (cardio) "Время — целые минуты от 1. Дистанция — от 0,001 км, до трёх знаков после запятой."
                    else "Повторения — целое число от 1. Вес — от 0 кг, до трёх знаков после запятой.",
                    color = C.error, style = T.small,
                )
            }
        }
        if (!cardio) FitlixButton("Добавить подход", {
            update { it.copy(lines = it.lines + Line()) }
        }, Modifier.fillMaxWidth(), ButtonVariant.SecondaryCompact, enabled) {
            Icon(painterResource(R.drawable.add_set), null)
        }
    }
    if (removeExercise) {
        Confirm("Убрать упражнение?", "Заполненные цели будут потеряны.", "Удалить",
            { removeExercise = false }, accept = ::dropExercise)
    }
    removeSet?.let { id ->
        Confirm("Удалить подход?", "Заполненные цели будут потеряны.", "Удалить",
            { removeSet = null }) { dropSet(id) }
    }
}

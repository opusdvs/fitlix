package ru.fitlix.app.calendar

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.Confirm
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T
import ru.fitlix.app.workouts.EditableBlock
import ru.fitlix.app.workouts.Line

@Composable
internal fun PlanBlock(
    calendar: CalendarController, block: EditableBlock, index: Int, blockCount: Int, enabled: Boolean,
) {
    var menu by remember { mutableStateOf(false) }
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
    DiaryCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(item.name, Modifier.weight(1f), style = T.section)
            FitlixBadge(when {
                cardio -> "Кардио"
                item.isBodyweight -> "Свой вес"
                else -> "Силовое"
            })
            Box {
                IconButton({ menu = true }, enabled = enabled, modifier = Modifier.semantics {
                    contentDescription = "Действия с упражнением ${index + 1}"
                }) { Text("⋮", style = T.section) }
                DropdownMenu(menu, { menu = false }) {
                    for (step in listOf(-1, 1)) {
                        DropdownMenuItem(
                            text = { Text(if (step < 0) "Вверх" else "Вниз") },
                            enabled = index + step in 0 until blockCount,
                            onClick = {
                                menu = false
                                calendar.edit { move(block.id, step) }
                            },
                        )
                    }
                    DropdownMenuItem({ Text("Убрать упражнение", color = C.error) }, {
                        menu = false
                        if (block.hasInput) removeExercise = true else dropExercise()
                    })
                }
            }
        }
        if (item.isBodyweight) Text("Укажите только дополнительный вес.", style = T.small, color = C.secondary)
        if (block.lines.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                if (!cardio) Text("№", Modifier.width(20.dp), style = T.caption)
                Text(left, Modifier.weight(1f), style = T.caption, textAlign = TextAlign.Center)
                Text(right, Modifier.weight(1f), style = T.caption, textAlign = TextAlign.Center)
                if (!cardio) Spacer(Modifier.width(44.dp))
            }
        }
        block.lines.forEachIndexed { i, line ->
            key(line.id) {
                val n = i + 1
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (!cardio) Text("$n", Modifier.width(20.dp), style = T.label)
                    for (first in listOf(true, false)) {
                        DiaryInput(
                            if (first) line.first else line.second,
                            "${item.name}, ${if (first) left else right}, $n", Modifier.weight(1f),
                            hint = "—", numeric = true, decimal = first != cardio, enabled = enabled,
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
                    ) { Text("×", color = C.secondary, style = T.section) }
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
        }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
        else Text("Обе цели можно оставить пустыми.", style = T.small, color = C.secondary)
    }
    if (removeExercise) {
        Confirm("Убрать упражнение?", "Заполненные цели будут потеряны.", "Удалить",
            { removeExercise = false }, ::dropExercise)
    }
    removeSet?.let { id ->
        Confirm("Удалить подход?", "Заполненные цели будут потеряны.", "Удалить",
            { removeSet = null }) { dropSet(id) }
    }
}

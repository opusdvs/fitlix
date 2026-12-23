package ru.fitlix.app.workouts

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import java.time.ZoneId
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun RecordEditor(progress: ProgressController, original: Summary, form: Draft, enabled: Boolean) {
    val context = LocalContext.current
    val date = LocalDate.parse(form.date)
    val today = LocalDate.now()
    WorkoutFields(form, enabled, chooseDate = {
        DatePickerDialog(context, { _, y, m, d ->
            val selected = LocalDate.of(y, m + 1, d)
            if (selected <= today) progress.change { copy(date = selected.toString()) }
        }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
            datePicker.maxDate = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        }.show()
    }, change = progress::change, editingRecord = true, dateLabel = "Дата тренировки", dateHint = {
        if (date > today) Text("Выберите сегодняшний или прошедший день.", color = C.error, style = T.label)
        else if (form.date != original.date) {
            val from = original.date.displayDate("d MMMM yyyy")
            val to = form.date.displayDate("d MMMM yyyy")
            Text("Тренировка переместится с $from на $to.", style = T.label, color = C.secondary)
        }
    })
    DiaryCard(gap = 8.dp) {
        form.blocks.forEach { block ->
            var expanded by remember(block.id) { mutableStateOf(false) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(block.exercise.name, Modifier.weight(1f), style = T.button)
                FitlixButton(if (expanded) "Свернуть" else "Изменить", { expanded = !expanded },
                    variant = ButtonVariant.Quiet, enabled = enabled)
            }
            if (expanded) Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                if (block.exercise.isBodyweight) Text("Укажите только дополнительный вес.", style = T.small, color = C.secondary)
                if (!block.cardio) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("№", Modifier.width(28.dp), style = T.small, color = C.secondary, textAlign = TextAlign.Center)
                        Text(if (block.exercise.isBodyweight) "+ кг" else "Вес, кг", Modifier.weight(1f),
                            style = T.small, color = C.secondary, textAlign = TextAlign.Center)
                        Text("Повторы", Modifier.weight(1f), style = T.small, color = C.secondary, textAlign = TextAlign.Center)
                    }
                }
                block.lines.forEach { line ->
                    EditLine(block, line, enabled) { first, text ->
                        progress.change {
                            change(block.id) { current ->
                                val row = current.lines.single { it.id == line.id }
                                current.replace(row.input(first, text, block.cardio))
                            }
                        }
                    }
                }
            }
            if (block.lines.any { !it.ready(block.cardio) }) {
                Text(if (block.cardio) "Укажите время в целых минутах. Проверьте дистанцию."
                    else "Укажите число повторений. Проверьте вес.", color = C.error, style = T.label)
            }
        }
    }
}

@Composable
private fun EditLine(block: EditableBlock, line: Line, enabled: Boolean, change: (Boolean, String) -> Unit) {
    val cardio = block.cardio
    val first = when {
        cardio -> "Время, мин"
        block.exercise.isBodyweight -> "+ кг"
        else -> "Вес, кг"
    }
    val second = if (cardio) "Дистанция, км" else "Повторы"
    val label = block.exercise.name + if (cardio) "" else ", подход ${line.id}"
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (!cardio) Text(line.id, Modifier.width(28.dp), style = T.small, color = C.secondary, textAlign = TextAlign.Center)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (cardio) Text(first, style = T.label, color = C.secondary)
            DiaryInput(line.first, "$label, $first", Modifier.fillMaxWidth(), numeric = true, decimal = !cardio,
                metric = cardio, hint = if (cardio) "Минуты" else if (block.exercise.isBodyweight) "0" else "—",
                enabled = enabled, invalid = !line.firstValid(cardio) || cardio && line.first.isEmpty()) { change(true, it) }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            if (cardio) Text(second, style = T.label, color = C.secondary)
            DiaryInput(line.second, "$label, $second", Modifier.fillMaxWidth(), numeric = true, decimal = cardio,
                metric = cardio, hint = if (cardio) "По желанию" else "—",
                enabled = enabled, invalid = !line.secondValid(cardio) || !cardio && line.second.isEmpty()) { change(false, it) }
        }
    }
}

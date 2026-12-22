package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import android.app.DatePickerDialog
import androidx.compose.ui.platform.LocalContext
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T
import java.time.LocalDate
import java.time.ZoneId

@Composable
internal fun RecordEditor(progress: ProgressController, original: Summary, form: Draft, enabled: Boolean) {
    val context = LocalContext.current
    val date = LocalDate.parse(form.date)
    val today = LocalDate.now()
    DiaryCard {
        Text("Сведения о тренировке", style = T.section)
        DiaryInput(form.name, "Название тренировки", Modifier.fillMaxWidth(), hint = "Название тренировки",
            invalid = !form.validName, enabled = enabled) { progress.change { copy(name = it) } }
        if (!form.validName) Text("Название должно занимать одну строку и содержать до 100 символов.", color = C.error, style = T.label)
        FitlixButton(form.date.displayDate("d MMMM yyyy"), {
            DatePickerDialog(context, { _, y, m, d ->
                val selected = LocalDate.of(y, m + 1, d)
                if (selected <= today) progress.change { copy(date = selected.toString()) }
            }, date.year, date.monthValue - 1, date.dayOfMonth).apply {
                datePicker.maxDate = today.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
            }.show()
        }, Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled)
        if (date > today) Text("Выберите сегодняшний или прошедший день.", color = C.error, style = T.label)
        else if (form.date != original.date) {
            val from = original.date.displayDate("d MMMM yyyy")
            val to = form.date.displayDate("d MMMM yyyy")
            Text("Тренировка переместится с $from на $to.", style = T.label, color = C.secondary)
        }
        DiaryInput(form.notes, "Заметки", Modifier.fillMaxWidth(), hint = "Заметки", enabled = enabled,
            invalid = !form.validNotes, multiline = true) { progress.change { copy(notes = it) } }
        if (!form.validNotes) Text("Проверьте текст заметок. Максимум 2000 символов.", color = C.error, style = T.label)
    }
    form.blocks.forEach { block ->
        var expanded by remember(block.id) { mutableStateOf(false) }
        DiaryCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(block.exercise.name, Modifier.weight(1f), style = T.section)
                TextButton({ expanded = !expanded }, enabled = enabled) {
                    Text(if (expanded) "Свернуть" else "Изменить", style = T.label)
                }
            }
            if (block.exercise.isBodyweight) Text("Укажите только дополнительный вес.", style = T.label, color = C.secondary)
            if (expanded) {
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
            } else if (block.lines.all { it.ready(block.cardio) }) {
                val result = block.result()
                ResultMetrics(BlockResult(block.id.toInt(), result.sets.map {
                    ResultSet(it.id.toInt(), it.weightGrams, requireNotNull(it.reps))
                }, result.cardio), block.exercise.isBodyweight)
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
        cardio -> "Минуты"
        block.exercise.isBodyweight -> "+ кг"
        else -> "Вес, кг"
    }
    val second = if (cardio) "Дистанция, км" else "Повторы"
    val label = block.exercise.name + if (cardio) "" else ", подход ${line.id}"
    if (!cardio) Text("Подход ${line.id}", style = T.label)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            Text(first, style = T.caption, color = C.secondary)
            DiaryInput(line.first, "$label, $first", Modifier.fillMaxWidth(), numeric = true, decimal = !cardio,
                enabled = enabled, invalid = !line.firstValid(cardio) || cardio && line.first.isEmpty()) { change(true, it) }
        }
        Column(Modifier.weight(1f)) {
            Text(second, style = T.caption, color = C.secondary)
            DiaryInput(line.second, "$label, $second", Modifier.fillMaxWidth(), numeric = true, decimal = cardio,
                enabled = enabled, invalid = !line.secondValid(cardio) || !cardio && line.second.isEmpty()) { change(false, it) }
        }
    }
}

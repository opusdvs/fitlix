package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun RecordMarks(records: ExerciseRecords?, position: Int, number: Int) {
    if (records == null) return
    fun PersonalRecord.winner() = improvement?.takeIf { it.position == position && it.number == number }
    records.weightGrams?.let { weight ->
        weight.winner()?.let {
            RecordMark("Рекорд по весу", "${formatAmount(weight.previousValue)} → ${formatAmount(it.value)} кг")
        }
    }
    records.reps.winner()?.let {
        RecordMark("Рекорд по повторениям", "${records.reps.previousValue} → ${it.value}")
    }
}

@Composable
private fun RecordMark(label: String, values: String) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, Modifier.weight(1.7f, fill = false).background(C.highlight, S.pill)
            .padding(horizontal = 10.dp, vertical = 4.dp), style = T.caption, color = C.onHighlight)
        Text(values, Modifier.weight(1f), style = T.label, color = C.ink, textAlign = TextAlign.End)
    }
}

@Composable
internal fun RecordDetails(summary: Summary) {
    if (summary.personalRecords.isEmpty()) return
    val groups = summary.exercises.filter { it.sets.isNotEmpty() && it.exerciseId in summary.personalRecords }
        .groupBy { it.exerciseId }
    val count = summary.personalRecords.values.sumOf {
        listOfNotNull(it.weightGrams?.improvement, it.reps.improvement).size
    }
    var expanded by rememberSaveable(summary.id) { mutableStateOf(false) }
    DiaryCard(gap = 8.dp) {
        TextButton(onClick = { expanded = !expanded }, contentPadding = PaddingValues(0.dp)) {
            Text("Личные рекорды", Modifier.weight(1f), style = T.section, color = C.primary)
            Text(if (count > 0) "Новых · $count" else "Без изменений", style = T.label, color = C.ink)
        }
        if (expanded) groups.forEach { (id, blocks) ->
            val block = blocks.first()
            val records = summary.personalRecords.getValue(id)
            HorizontalDivider(color = C.subtle)
            Text(block.name, style = T.button)
            Row {
                listOf("За подход", "До занятия", "После").forEachIndexed { index, title ->
                    Text(title, Modifier.weight(1f), style = T.caption, color = C.secondary,
                        textAlign = if (index == 0) TextAlign.Start else TextAlign.End)
                }
            }
            records.weightGrams?.let {
                BestResult(if (block.isBodyweight) "Доп. вес" else "Вес", it, summary.date, blocks.size > 1) { n ->
                    formatAmount(n) + " кг"
                }
            }
            BestResult("Повторы", records.reps, summary.date, blocks.size > 1) { it.toString() }
        }
    }
}

@Composable
private fun BestResult(label: String, record: PersonalRecord, date: String, repeated: Boolean, amount: (Int) -> String) {
    val best = record.improvement
    val before = record.previousValue
    val day = record.previousDate.displayDate(if (date.take(4) == record.previousDate.take(4)) "d MMMM" else "d MMMM yyyy")
    Row {
        Column(Modifier.weight(1f)) {
            Text(label, style = T.label)
            Text(if (best != null) "+" + amount(best.value - before) else "Без изм.", style = T.small, color = C.ink)
        }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
            Text(amount(before), style = T.button)
            Text(day, style = T.small, color = C.secondary)
        }
        Column(Modifier.weight(1f), horizontalAlignment = Alignment.End) {
            Text(amount(best?.value ?: before), style = T.button)
            if (best != null && repeated) Text("Позиция ${best.position}", style = T.small, color = C.secondary)
            Text(if (best != null) "Подход № ${best.number}" else day, style = T.small, color = C.secondary)
        }
    }
}

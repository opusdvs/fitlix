package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmPalette
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun SummaryScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val summary = ui.summary
    val changes = summary?.let { describeChanges(it.exercises) }
    val calendar: @Composable () -> Unit = {
        FitlixButton("Открыть календарь", { diary.openCalendar(LocalDate.now()) },
            Modifier.fillMaxWidth(), enabled = !ui.loading)
    }
    DiaryPage(bottom = if (changes == null) ({ calendar() }) else null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DiaryHeader(profile, initial, !ui.loading)
            Row(Modifier.heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically) {
                Text("Итоги тренировки", Modifier.weight(1f), style = T.title)
                FitlixBadge("Сохранено", tone = BadgeTone.Success)
            }
        }
        when {
            ui.loading -> LoadingCard()
            ui.error != null && ui.canRetry -> LoadError("Не удалось загрузить итоги", diary::retry,
                "Тренировка сохранена. Проверьте подключение к интернету и попробуйте ещё раз.")
            else -> Feedback(diary)
        }
        if (summary == null) return@DiaryPage
        WorkoutStats(summary) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(summary.name.ifBlank { "Без названия" }, Modifier.weight(1f), style = T.button)
                Text(summary.date.displayDate(), style = T.button, color = C.meta)
            }
        }
        summary.exercises.forEach { block ->
            DiaryCard(gap = 8.dp) {
                ResultTitle(block.name, resultKind(block.cardio != null, block.isBodyweight))
                val records = summary.personalRecords[block.exerciseId]
                if (block.comparison != null) ComparisonTable(block, summary.date, records)
                else ResultMetrics(block.result(), block.isBodyweight, records)
            }
        }
        RecordDetails(summary)
        if (summary.notes.isNotBlank()) Text(summary.notes, style = T.label, color = C.secondary)
        if (changes != null) {
            DiaryCard(gap = 16.dp) {
                Text("Что изменилось", style = T.section)
                Text(changes, style = T.body, color = C.secondary)
                calendar()
            }
        } else if (summary.isFirstWorkout) {
            DiaryCard(hero = true, inset = 16.dp, gap = 8.dp) {
                Text("ПЕРВАЯ ЗАПИСЬ", style = T.meta, color = C.highlight)
                Text("При следующем выполнении вы увидите прошлые результаты.", style = T.label)
            }
        }
    }
}

@Composable
private fun ComparisonTable(block: ResultBlock, date: String, records: ExerciseRecords?) {
    val previous = block.comparison?.date ?: return
    val cardio = block.cardio != null
    fun heading(day: String, role: String): String {
        val label = day.displayDate("d MMM").trimEnd('.')
        val year = if (previous.take(4) == date.take(4)) "" else " " + day.take(4)
        return (if (previous == date) "$role\n" else "") + label + year
    }
    ChangeRow(ComparisonRow(if (cardio) "" else "№", heading(previous, "Ранее"), heading(date, "Сейчас"),
        listOf(MetricChange("Разница"))),
        cardio, heading = true)
    if (!cardio) HorizontalDivider(color = C.subtle)
    block.comparisonRows().forEachIndexed { index, row ->
        ChangeRow(row, cardio)
        if (!cardio) RecordMarks(records, block.position, block.sets[index].number)
    }
    val legend = if (cardio) block.distanceNote(date)
        else (if (block.isBodyweight) "Доп. вес" else "Вес") + " в кг × повторения"
    if (legend != null) Text(legend, style = T.small, color = C.secondary)
}

internal fun RhythmPalette.changeColor(direction: ChangeDirection) = when (direction) {
    ChangeDirection.Increase -> success
    ChangeDirection.Decrease -> error
    ChangeDirection.Neutral -> secondary
}

@Composable
private fun ChangeRow(row: ComparisonRow, cardio: Boolean, heading: Boolean = false) {
    val style = when {
        heading -> T.caption
        cardio -> T.label
        else -> T.button
    }
    Row(Modifier.heightIn(min = if (heading) 16.dp else 28.dp),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(row.label, Modifier.weight(if (cardio) 1.2f else .24f),
            style = if (heading) T.caption else T.label, color = C.secondary)
        listOf(row.previous, row.current).forEach {
            Text(it, Modifier.weight(1f), style = style, textAlign = TextAlign.End,
                color = if (heading) C.secondary else C.primary)
        }
        Column(Modifier.weight(if (cardio) 1.5f else 1.2f), horizontalAlignment = Alignment.End) {
            row.differences.forEach { change ->
                val changeStyle = when {
                    heading -> T.caption
                    change.direction == ChangeDirection.Neutral -> T.small
                    else -> T.label
                }
                Text(change.text, style = changeStyle, textAlign = TextAlign.End, color = C.changeColor(change.direction))
            }
        }
    }
}

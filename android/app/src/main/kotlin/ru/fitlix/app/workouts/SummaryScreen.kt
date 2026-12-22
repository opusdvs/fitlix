package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T
import androidx.compose.ui.text.style.TextAlign
import java.time.LocalDate

@Composable
internal fun SummaryScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    DiaryPage(bottom = {
        FitlixButton("Открыть календарь", { diary.openCalendar(LocalDate.now()) },
            Modifier.fillMaxWidth(), enabled = !ui.loading)
    }) {
        DiaryHeader(profile, initial, !ui.loading)
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Итоги тренировки", Modifier.weight(1f), style = T.title)
            FitlixBadge("Сохранено", tone = BadgeTone.Success)
        }
        if (ui.error != null) Text("Тренировка сохранена. Не удалось загрузить итоги.", style = T.body)
        Feedback(diary)
        val summary = ui.summary ?: return@DiaryPage
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(summary.name.ifBlank { "Без названия" }, Modifier.weight(1f), style = T.button)
            Text(summary.date.displayDate(), style = T.button, color = C.secondary)
        }
        summary.exercises.forEach { block ->
            DiaryCard {
                ResultTitle(block.name, resultKind(block.cardio != null, block.isBodyweight))
                if (block.comparison != null) ComparisonTable(block, summary.date)
                else if (block.cardio != null) ResultMetrics(block.result(), false)
                else block.sets.forEach { set ->
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text("Подход ${set.number}", Modifier.weight(1f), color = C.secondary, style = T.label)
                        Text(set.display(block.isBodyweight, units = true), style = T.number)
                    }
                }
            }
        }
        if (summary.notes.isNotBlank()) Text(summary.notes, style = T.label, color = C.secondary)
        val changes = describeChanges(summary.exercises)
        if (changes != null) {
            val date = summary.exercises.mapNotNull { it.comparison?.date }.distinct().singleOrNull()
            DiaryCard(hero = true) {
                val title = if (date == null || date == summary.date) "ЧТО ИЗМЕНИЛОСЬ"
                    else "СРАВНЕНИЕ С " + date.displayDate().uppercase()
                Text(title, style = T.meta, color = C.highlight)
                Text(changes, style = T.label)
            }
        } else if (summary.isFirstWorkout) {
            DiaryCard(hero = true) {
                Text("ПЕРВАЯ ТРЕНИРОВКА", style = T.meta, color = C.highlight)
                Text("Когда вы снова выполните эти упражнения, здесь появится сравнение результатов.", style = T.label)
            }
        }
    }
}

@Composable
private fun ComparisonTable(block: ResultBlock, date: String) {
    val previous = block.comparison?.date ?: return
    val cardio = block.cardio != null
    fun heading(day: String, role: String): String {
        val label = day.displayDate("d MMM").trimEnd('.')
        val year = if (previous.take(4) == date.take(4)) "" else " " + day.take(4)
        return (if (previous == date) "$role\n" else "") + label + year
    }
    ChangeRow(ComparisonRow(if (cardio) "" else "№", heading(previous, "Ранее"), heading(date, "Сейчас"), "Разница"),
        cardio, heading = true)
    HorizontalDivider(color = C.subtle)
    block.comparisonRows().forEach { ChangeRow(it, cardio) }
    if (!cardio) Text((if (block.isBodyweight) "Доп. вес" else "Вес") + " в кг × повторения",
        style = T.small, color = C.secondary)
}

@Composable
private fun ChangeRow(row: ComparisonRow, cardio: Boolean, heading: Boolean = false) {
    val style = when {
        heading -> T.caption
        cardio -> T.label
        else -> T.button
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(row.label, Modifier.weight(if (cardio) 1.28f else .3f),
            style = if (heading) T.caption else T.label, color = C.secondary)
        listOf(row.previous, row.current).forEach {
            Text(it, Modifier.weight(1f), style = style, textAlign = TextAlign.End,
                color = if (heading) C.secondary else C.primary)
        }
        Text(row.difference, Modifier.weight(1.2f), style = style, textAlign = TextAlign.End,
            color = if (heading || row.difference == "—") C.secondary else C.ink)
    }
}

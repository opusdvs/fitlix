package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun SummaryScreen(diary: Diary) {
    val ui by diary.state.collectAsStateWithLifecycle()
    DiaryPage(bottom = {
        FitlixButton("На главную", diary::home, Modifier.fillMaxWidth(), enabled = !ui.loading)
    }) {
        Brand()
        Text("Итоги тренировки", style = T.title)
        FitlixBadge("Сохранено", tone = BadgeTone.Success)
        Feedback(diary)
        ui.summary?.let { summary ->
            DiaryCard(hero = true) {
                Text(summary.date.displayDate("d MMMM yyyy"), color = C.highlight, style = T.meta)
                Text(summary.name.ifBlank { "Без названия" }, style = T.title)
                if (summary.notes.isNotBlank()) Text(summary.notes, style = T.body)
            }
            summary.exercises.forEach { block ->
                DiaryCard {
                    Text("${block.position}. ${block.name}", style = T.section)
                    if (block.isBodyweight) FitlixBadge("Свой вес")
                    block.cardio?.let { Text(cardioText(it.durationMinutes, it.distanceMeters), style = T.number) }
                    block.sets.forEach { set ->
                        Row {
                            Text("Подход ${set.number}", Modifier.weight(1f), color = C.secondary, style = T.label)
                            val kg = set.weightGrams?.let { (if (block.isBodyweight) "+" else "") + formatAmount(it) + " кг" } ?: "—"
                            Text("$kg × ${set.reps}", style = T.number)
                        }
                    }
                }
            }
        }
    }
}

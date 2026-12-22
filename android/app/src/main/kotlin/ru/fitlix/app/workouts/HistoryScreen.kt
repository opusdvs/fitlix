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
import ru.fitlix.app.ui.theme.RhythmShapes as S

@Composable
internal fun HistoryCount(diary: Diary, id: String) {
    val progress = diary.progress
    val state by progress.count.collectAsStateWithLifecycle()
    LaunchedEffect(id) { progress.countHistory(id) }
    Text("В дневнике", style = T.label)
    if (state.id == id) {
        if (state.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        state.error?.let {
            Text(it, color = C.error, style = T.label)
            LinkButton("Повторить", { progress.countHistory(id) }, true)
        }
        state.data?.let {
            Text(count(it.workoutCount, "тренировка", "тренировки", "тренировок"), style = T.section)
        }
    }
    FitlixButton("История упражнения", { diary.openHistory(id) }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
}

@Composable
internal fun HistoryScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val state by diary.progress.history.collectAsStateWithLifecycle()
    DiaryPage(bottom = {
        FitlixButton("Назад к упражнениям", { diary.openCatalog(false) },
            Modifier.fillMaxWidth(), ButtonVariant.Quiet, enabled = !ui.loading)
    }) {
        DiaryHeader(profile, initial, !ui.loading)
        Text("История упражнения", style = T.title)
        Feedback(diary)
        if (state.loading) LinearProgressIndicator(Modifier.fillMaxWidth())
        state.error?.let {
            Text(it, color = C.error, style = T.label)
            LinkButton("Повторить", { diary.progress.openHistory(state.id) }, true)
        }
        val history = state.data ?: return@DiaryPage
        val exercise = history.exercise
        ResultTitle(exercise.name, resultKind(exercise.isCardio, exercise.isBodyweight))
        if (history.workouts.isEmpty()) DiaryCard {
            Text("Пока нет результатов", style = T.section)
            Text("Завершите тренировку с этим упражнением и отметьте хотя бы один подход или кардио.", style = T.body)
            FitlixButton("Начать тренировку", { diary.start() }, Modifier.fillMaxWidth(), enabled = !ui.loading)
        }
        history.workouts.forEach { workout ->
            DiaryCard {
                val sets = workout.results.sumOf { it.sets.size }
                ResultTitle(workout.date.displayDate("d MMMM yyyy"),
                    if (sets == 0) "Кардио" else count(sets, "подход", "подхода", "подходов"))
                Text(workout.name.ifBlank { "Без названия" }, style = T.label, color = C.secondary)
                workout.results.forEach { result ->
                    if (workout.results.size > 1) Text("Позиция ${result.position}", style = T.label)
                    ResultMetrics(result, exercise.isBodyweight)
                }
                TextButton(
                    { diary.openRecord(workout.id, workout.date) }, Modifier.fillMaxWidth().heightIn(min = 44.dp),
                    enabled = !ui.loading, shape = S.field,
                    colors = ButtonDefaults.textButtonColors(containerColor = C.soft, contentColor = C.action),
                ) {
                    Text("Открыть тренировку", style = T.label)
                    Spacer(Modifier.width(8.dp))
                    Text("↗", style = T.button, color = C.ink)
                }
            }
        }
    }
}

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
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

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
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DiaryHeader(profile, initial, !ui.loading)
            Box(Modifier.heightIn(min = 44.dp), contentAlignment = Alignment.CenterStart) {
                Text("История упражнения", style = T.title)
            }
        }
        Feedback(diary)
        if (state.loading) LoadingCard()
        state.error?.let { LoadError(it, { diary.progress.openHistory(state.id) }) }
        val history = state.data ?: return@DiaryPage
        val exercise = history.exercise
        ResultTitle(exercise.name, resultKind(exercise.isCardio, exercise.isBodyweight))
        if (history.workouts.isEmpty()) DiaryCard(inset = 21.dp) {
            Text("Пока нет завершённых тренировок с этим упражнением", style = T.section)
            val hint = if (exercise.isCardio) "Укажите время и отметьте выполнение упражнения."
                else "Отметьте хотя бы один выполненный подход."
            Text("$hint Результаты появятся здесь после завершения тренировки.", style = T.body, color = C.secondary)
            FitlixButton("Начать тренировку", { diary.start() }, Modifier.fillMaxWidth(), enabled = !ui.loading)
        }
        history.workouts.forEach { workout ->
            DiaryCard(gap = 8.dp) {
                val sets = workout.results.sumOf { it.sets.size }
                ResultTitle(workout.date.displayDate("d MMMM yyyy"),
                    if (sets == 0) "Кардио" else count(sets, "подход", "подхода", "подходов"))
                Text(workout.name.ifBlank { "Без названия" }, style = T.body, color = C.secondary)
                workout.results.forEach { result ->
                    if (workout.results.size > 1) Text("Позиция ${result.position}", style = T.label)
                    ResultMetrics(result, exercise.isBodyweight)
                }
                FitlixButton("Открыть тренировку", { diary.openRecord(workout.id, workout.date) },
                    Modifier.fillMaxWidth().padding(top = 8.dp), ButtonVariant.Quiet, !ui.loading,
                    trailingIcon = { RhythmIcon(R.drawable.arrow_up_right, Modifier.size(20.dp)) })
            }
        }
    }
}

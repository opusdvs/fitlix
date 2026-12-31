package ru.fitlix.app.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.workouts.WorkoutClock
import ru.fitlix.app.workouts.workoutTitle
import java.time.LocalDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun calendarWorkout(account: DiaryState): Entry? {
    val recording = account.recorder?.state?.collectAsStateWithLifecycle()?.value
    val remote = account.overview?.activeWorkout
    val confirmed = recording?.confirmed ?: account.saved?.confirmed ?: return remote
    val draft = recording?.draft ?: account.saved?.draft ?: return remote
    if (recording?.pending == false && remote?.id == confirmed.id && remote.version > confirmed.version) {
        return remote
    }
    val exercises = draft.blocks.map { block ->
        val sets = if (block.cardio) emptyList() else block.lines
        Preview(block.exercise.name, sets.size, completedSetCount = sets.count { it.done })
    }
    return Entry(confirmed.id, confirmed.version, draft.name, exercises, draft.date, confirmed.startedAt)
}

internal fun Entry.calendarDetail(today: LocalDate): String {
    val day = date ?: return ""
    val pattern = if (LocalDate.parse(day).year == today.year) "d MMMM" else "d MMMM yyyy"
    val total = exercises.sumOf { it.setCount }
    val done = exercises.sumOf { it.completedSetCount ?: 0 }
    return buildString {
        append(day.displayDate(pattern))
        if (startedAt != null && day == startedAt.take(10)) append(", " + startedAt.substring(11, 16))
        if (total > 0) append(" · $done из " + count(total, "подхода", "подходов", "подходов"))
    }
}

@Composable
internal fun CalendarWorkoutCard(entry: Entry?, today: LocalDate, enabled: Boolean, resume: () -> Unit) {
    val date = entry?.date
    val start = entry?.startedAt
    val backdated = start != null && date != null && date != start.take(10)
    val title = workoutTitle(entry?.name.orEmpty(), entry?.exercises.orEmpty().map { it.name })
    DiaryCard(hero = true, inset = 16.dp, gap = 12.dp) {
        Column {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(Modifier.size(8.dp).background(C.highlight, CircleShape))
                Text(if (backdated) "ЗАПИСЬ ЗАДНИМ ЧИСЛОМ" else "ТРЕНИРОВКА ИДЁТ",
                    Modifier.weight(1f), style = T.meta, color = C.highlight)
                if (!backdated && start != null && date != null) WorkoutClock(start, date, compact = true)
            }
            Text(title, Modifier.padding(top = 4.dp), style = T.section.copy(fontSize = 22.sp, lineHeight = 28.sp))
            if (entry != null && date != null) {
                Text(entry.calendarDetail(today), Modifier.padding(top = 2.dp), style = T.small, color = C.meta)
            }
        }
        FitlixButton("Продолжить", resume, Modifier.fillMaxWidth(), ButtonVariant.HighlightCompact, enabled)
    }
}

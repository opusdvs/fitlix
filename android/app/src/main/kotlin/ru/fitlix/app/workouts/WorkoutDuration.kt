package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.flow
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.serverClock
import java.time.OffsetDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

private val time = DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT)
private const val backdatedNote = "Время заполнения дневника не учитывается."

internal fun elapsedSeconds(start: OffsetDateTime, nowMillis: Long) =
    ((nowMillis - start.toInstant().toEpochMilli()) / 1000).coerceAtLeast(0)

internal fun elapsedClock(seconds: Long) =
    String.format(Locale.ROOT, "%02d:%02d:%02d", seconds / 3600, seconds / 60 % 60, seconds % 60)

internal fun durationLabel(seconds: Long?): String {
    if (seconds == null) return "Не указана"
    if (seconds < 60) return "$seconds с"
    val hours = seconds / 3600
    val minutes = seconds / 60 % 60
    return listOfNotNull(hours.takeIf { it > 0 }?.let { "$it ч" },
        minutes.takeIf { it > 0 }?.let { "$it мин" }).joinToString(" ")
}

internal fun workoutInterval(start: OffsetDateTime, seconds: Long) =
    "${start.format(time)}–${start.plusSeconds(seconds).format(time)}"

@Composable
internal fun WorkoutClock(startedAt: String, date: String, preview: Boolean = false, compact: Boolean = false) {
    val start = remember(startedAt) { OffsetDateTime.parse(startedAt) }
    if (date != start.toLocalDate().toString()) {
        if (preview) DurationRow(null, null, preview = true)
        else Column {
            Text("Запись задним числом", style = T.label, color = C.highlight)
            Text(backdatedNote, style = T.small, color = C.meta)
        }
        return
    }
    val clock = remember(start) {
        flow {
            while (true) {
                emit(elapsedSeconds(start, serverClock.now()))
                delay(1000)
            }
        }
    }
    val seconds by clock.collectAsStateWithLifecycle(initialValue = elapsedSeconds(start, serverClock.now()))
    if (compact) {
        Text(elapsedClock(seconds), style = T.meta.copy(fontSize = 16.sp, lineHeight = 20.sp), color = C.highlight)
        return
    }
    if (preview) {
        DurationRow(start, seconds, preview = true)
        return
    }
    HorizontalDivider(color = C.meta.copy(alpha = .25f))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(Modifier.size(8.dp).background(C.highlight, CircleShape))
        Text(elapsedClock(seconds), style = T.meta.copy(fontSize = 24.sp, lineHeight = 32.sp), color = C.highlight)
        Text("С ${start.format(time)}, включая отдых", Modifier.weight(1f), textAlign = TextAlign.End,
            style = T.small, color = C.onHero)
    }
}

@Composable
internal fun WorkoutStats(summary: Summary, heading: (@Composable () -> Unit)? = null) {
    val volume = summary.volume
    var expanded by rememberSaveable(summary.id) { mutableStateOf(false) }
    DiaryCard(hero = true, inset = 16.dp, gap = 8.dp) {
        heading?.invoke()
        val start = summary.startedAt?.let { OffsetDateTime.parse(it) }
        DurationRow(start, summary.durationSeconds, compact = volume != null)
        if (volume != null) VolumeHeader(summary, volume, expanded) { expanded = !expanded }
    }
    if (expanded && volume != null) VolumeBreakdown(summary, volume)
}

@Composable
private fun DurationRow(start: OffsetDateTime?, seconds: Long?, preview: Boolean = false, compact: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            if (!compact || start == null) Text("Длительность", style = T.label)
            if (start != null && seconds != null) Text("${workoutInterval(start, seconds)} · включая отдых",
                style = T.small, color = if (preview) C.secondary else C.meta)
            else if (preview) Text(backdatedNote, style = T.small, color = C.secondary)
        }
        if (compact) Text(durationLabel(seconds), style = T.button)
        else Text(durationLabel(seconds), style = if (preview) T.section else T.title,
            color = if (preview) C.ink else C.highlight)
    }
}

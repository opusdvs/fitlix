package ru.fitlix.app.workouts

import kotlinx.serialization.json.Json
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.ServerClock
import java.time.Instant
import java.time.OffsetDateTime

class WorkoutDurationTest {
    private val start = OffsetDateTime.parse("2026-02-01T18:00:00+03:00")

    @Test fun clockCorrectsFiveMinutesOfSkewAndIgnoresSubsecondNoise() {
        val now = start.plusMinutes(45).toInstant().toEpochMilli()
        val clock = ServerClock()
        val fast = now + 300_000
        clock.sync(now, fast)
        assertEquals(2700L, elapsedSeconds(start, clock.now(fast)))
        clock.sync(now, now + 900)
        assertEquals(now + 900, clock.now(now + 900))
    }

    @Test fun elapsedIncludesRestAndTimeAwayFromScreen() {
        val now = Instant.parse("2026-02-01T15:45:00Z").toEpochMilli()
        assertEquals("00:45:00", elapsedClock(elapsedSeconds(start, now)))
        assertEquals("24:45:00", elapsedClock(elapsedSeconds(start, now + 86_400_000)))
        assertEquals(0L, elapsedSeconds(start, now - 3_600_000))
    }

    @Test fun summaryKeepsServerDurationAndOriginalTimeZone() {
        val fields = """"id":"1","name":"Зал","date":"2026-02-01","notes":"","exercises":[],"isFirstWorkout":true"""
        val summary = Json.decodeFromString<Summary>("""{${fields},"startedAt":"$start","durationSeconds":2700}""")
        assertEquals("45 мин", durationLabel(summary.durationSeconds))
        assertEquals("18:00–18:45", workoutInterval(OffsetDateTime.parse(summary.startedAt), summary.durationSeconds!!))
        assertEquals("23:45–00:30", workoutInterval(start.withHour(23).withMinute(45), 2700))
        assertEquals("Не указана", durationLabel(Json.decodeFromString<Summary>("""{$fields}""").durationSeconds))
        assertEquals("0 с", durationLabel(0))
        assertEquals("1 ч 1 мин", durationLabel(3661))
    }
}

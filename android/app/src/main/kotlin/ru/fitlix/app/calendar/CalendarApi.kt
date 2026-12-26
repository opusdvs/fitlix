package ru.fitlix.app.calendar

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.identity.SessionRepository
import java.io.IOException
import java.time.YearMonth

@Serializable
internal data class CalendarMonth(
    val month: String, val completedCount: Int, val plannedCount: Int, val days: List<CalendarDay>,
)

@Serializable
internal data class CalendarDay(
    val date: String, val completedCount: Int, val plannedCount: Int, val workouts: List<CalendarWorkout>,
)

@Serializable
internal data class CalendarWorkout(
    val id: String, val status: String, val version: Int, val name: String, val notes: String = "",
    val exercises: List<String> = emptyList(), val goals: List<Goal> = emptyList(), val result: DayResult? = null,
)

@Serializable internal data class Goal(val setCount: Int, val durationMinutes: Int?)
@Serializable internal data class DayResult(
    val exerciseCount: Int, val setCount: Int, val durationMinutes: Long, val distanceMeters: Long?,
)

@Serializable private class PlanConflict(val plan: WorkoutPlan)

internal interface CalendarService {
    suspend fun month(month: YearMonth): CalendarMonth
    suspend fun plan(id: String): WorkoutPlan
    suspend fun planCopy(id: String): PlanCopy
    suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan
    suspend fun deletePlan(id: String, version: Int)
}

internal class CalendarApi(
    private val session: SessionRepository, private val owner: String,
) : CalendarService {
    override suspend fun month(month: YearMonth) = session.request(owner) { client, auth ->
        client.call("GET", "workouts/calendar?month=$month", auth = auth, expected = 200) {
            client.decode<CalendarMonth>(it)
        }
    }

    override suspend fun plan(id: String) = session.request(owner) { client, auth ->
        client.call("GET", "workouts/$id/plan", auth = auth, expected = 200) { client.decode<WorkoutPlan>(it) }
    }

    override suspend fun planCopy(id: String) = session.request(owner) { client, auth ->
        client.call("GET", "workouts/$id/plan-copy", auth = auth, expected = 200) { client.decode<PlanCopy>(it) }
    }

    override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan {
        val original = form.original
        val body = form.body(offset)
        return try {
            session.request(owner) { client, auth ->
                client.call(
                    if (original == null) "POST" else "PUT",
                    if (original == null) "workouts/plans" else "workouts/${original.id}/plan",
                    body.toString(), auth, expected = 200, alternate = if (original == null) 201 else null,
                ) { client.decode<WorkoutPlan>(it) }
            }
        } catch (e: IOException) {
            // A create can be retried under the same requestId. For a PUT the reply may
            // have been lost after commit. Compare goal IDs and values, ignoring catalog names.
            if (original == null) throw e
            val current = if (e is ApiFailure && e.status < 500) {
                val conflict = e.conflict ?: throw e
                val json = Json { ignoreUnknownKeys = true }
                try { json.decodeFromString<PlanConflict>(conflict).plan } catch (_: IllegalArgumentException) { throw e }
            } else plan(original.id)
            if (current.version == original.version) throw e
            if (current.id != original.id || current.version != original.version + 1 ||
                current.edit().copy(original = original).body(offset) != body) throw ApiFailure(409)
            current
        }
    }

    override suspend fun deletePlan(id: String, version: Int) {
        try {
            session.request(owner) { client, auth ->
                client.call("DELETE", "workouts/$id/plan?version=$version", auth = auth) {}
            }
        } catch (e: IOException) {
            if (e is ApiFailure && e.status < 500) throw e
            val current = try {
                plan(id)
            } catch (read: ApiFailure) {
                if (read.status == 404) return
                throw read
            }
            if (current.version != version) throw ApiFailure(409)
            throw e
        }
    }
}

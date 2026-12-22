package ru.fitlix.app.calendar

import kotlinx.serialization.Serializable
import ru.fitlix.app.identity.SessionRepository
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
    val exerciseCount: Int, val setCount: Int, val durationMinutes: Int, val distanceMeters: Int?,
)

internal interface CalendarService {
    suspend fun month(month: YearMonth): CalendarMonth
    suspend fun plan(id: String): WorkoutPlan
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

    override suspend fun savePlan(form: PlanForm, offset: Int) = session.request(owner) { client, auth ->
        val id = form.original?.id
        client.call(
            if (id == null) "POST" else "PUT",
            if (id == null) "workouts/plans" else "workouts/$id/plan",
            form.body(offset).toString(), auth, expected = 200, alternate = if (id == null) 201 else null,
        ) {
            client.decode<WorkoutPlan>(it)
        }
    }

    override suspend fun deletePlan(id: String, version: Int) = session.request(owner) { client, auth ->
        client.call("DELETE", "workouts/$id/plan?version=$version", auth = auth) {}
    }
}

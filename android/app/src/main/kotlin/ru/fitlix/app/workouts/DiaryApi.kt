package ru.fitlix.app.workouts

import kotlinx.serialization.json.*
import ru.fitlix.app.calendar.*
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.ExerciseCatalog
import ru.fitlix.app.home.Overview
import ru.fitlix.app.identity.SessionRepository
import java.time.LocalDate

internal interface DiaryService : CalendarService, ProgressService {
    suspend fun overview(date: LocalDate): Overview
    suspend fun active(): Workout?
    suspend fun start(planId: String?, version: Int?, offset: Int): Workout
    suspend fun startDate(date: LocalDate, offset: Int): Workout
    suspend fun repeat(id: String, version: Int, offset: Int): Workout
    suspend fun catalog(): ExerciseCatalog
    suspend fun saveExercise(id: String?, name: String, group: String?): Exercise
    suspend fun setFavorite(id: String, isFavorite: Boolean)
    suspend fun setExerciseNote(id: String, note: String?)
    suspend fun archive(id: String)
    suspend fun update(workout: Workout, details: Boolean): Workout
    suspend fun complete(workout: Workout)
    suspend fun cancel(workout: Workout)
}

internal class DiaryApi(private val session: SessionRepository, private val owner: String) :
    DiaryService, CalendarService by CalendarApi(session, owner), ProgressService by ProgressApi(session, owner) {
    private suspend inline fun <reified T> fetch(
        path: String, method: String = "GET", data: JsonObject? = null,
        status: Int = 200, alternate: Int? = null,
    ): T = session.request(owner) { client, auth ->
        client.call(method, path, data?.toString(), auth, expected = status, alternate = alternate) {
            client.decode<T>(it)
        }
    }

    override suspend fun overview(date: LocalDate): Overview = fetch("workouts/overview?date=$date")

    override suspend fun active(): Workout? = session.request(owner) { client, auth ->
        client.call("GET", "workouts/active", auth = auth, expected = 200, alternate = 204) {
            if (it.code == 204) null else client.decode<Workout>(it)
        }
    }

    override suspend fun start(planId: String?, version: Int?, offset: Int): Workout = fetch(
        if (planId == null) "workouts" else "workouts/$planId/plan/start", "POST",
        buildJsonObject {
            if (planId != null) put("version", requireNotNull(version))
            put("utcOffsetMinutes", offset)
        }, alternate = 201,
    )

    override suspend fun startDate(date: LocalDate, offset: Int): Workout = fetch(
        "workouts", "POST",
        buildJsonObject {
            put("date", date.toString())
            put("utcOffsetMinutes", offset)
        }, alternate = 201,
    )

    override suspend fun repeat(id: String, version: Int, offset: Int): Workout = fetch(
        "workouts/$id/repeat", "POST",
        buildJsonObject {
            put("version", version)
            put("utcOffsetMinutes", offset)
        }, alternate = 201,
    )

    override suspend fun catalog() = fetch<ExerciseCatalog>("exercises")

    override suspend fun saveExercise(id: String?, name: String, group: String?): Exercise = fetch(
        if (id == null) "exercises" else "exercises/$id", if (id == null) "POST" else "PUT",
        buildJsonObject {
            put("name", name)
            put("type", if (group == null) "cardio" else "strength")
            if (group != null) put("muscleGroup", group)
        }, if (id == null) 201 else 200,
    )

    override suspend fun setFavorite(id: String, isFavorite: Boolean) = session.request(owner) { client, auth ->
        val body = buildJsonObject { put("isFavorite", isFavorite) }
        client.call("PUT", "exercises/$id/favorite", body.toString(), auth) {}
    }

    override suspend fun setExerciseNote(id: String, note: String?) = session.request(owner) { client, auth ->
        val path = "exercises/$id/note"
        if (note == null) client.call("DELETE", path, auth = auth) {}
        else client.call("PUT", path, buildJsonObject { put("note", note) }.toString(), auth) {}
    }

    override suspend fun archive(id: String) = session.request(owner) { client, auth ->
        client.call("PUT", "exercises/$id/archive", "", auth) {}
    }

    override suspend fun update(workout: Workout, details: Boolean): Workout {
        val section = if (details) "details" else "exercises"
        return fetch("workouts/${workout.id}/$section", "PUT", buildJsonObject {
            put("version", workout.version)
            if (details) {
                put("name", workout.name)
                put("date", workout.date)
                put("notes", workout.notes)
            } else putJsonArray("exercises") {
                workout.exercises.forEach { block ->
                    addJsonObject {
                        put("id", block.id)
                        put("exerciseId", block.exercise.id)
                        if (block.cardio != null) put("cardio", writer.encodeToJsonElement(block.cardio))
                        else put("sets", writer.encodeToJsonElement(block.sets))
                    }
                }
            }
        })
    }

    override suspend fun complete(workout: Workout) {
        fetch<JsonObject>("workouts/${workout.id}/completion", "PUT", buildJsonObject { put("version", workout.version) })
    }

    override suspend fun cancel(workout: Workout) = session.request(owner) { client, auth ->
        val data = buildJsonObject { put("version", workout.version) }
        client.call("PUT", "workouts/${workout.id}/cancellation", data.toString(), auth) {}
    }

    // Explicit false is important: an omitted flag would retain the previous check mark.
    private val writer = Json { encodeDefaults = true }
}

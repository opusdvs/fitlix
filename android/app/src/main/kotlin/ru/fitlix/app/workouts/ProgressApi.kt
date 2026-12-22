package ru.fitlix.app.workouts

import kotlinx.serialization.json.*
import ru.fitlix.app.identity.SessionRepository

internal interface ProgressService {
    suspend fun summary(id: String): Summary
    suspend fun editSummary(summary: Summary, offset: Int): Summary
    suspend fun deleteSummary(id: String, version: Int)
    suspend fun history(id: String, countOnly: Boolean = false): ExerciseHistory
}

internal class ProgressApi(private val session: SessionRepository, private val owner: String) : ProgressService {
    override suspend fun summary(id: String): Summary = session.request(owner) { client, auth ->
        client.call("GET", "workouts/$id/summary", auth = auth, expected = 200) { client.decode<Summary>(it) }
    }

    override suspend fun editSummary(summary: Summary, offset: Int): Summary = session.request(owner) { client, auth ->
        val body = buildJsonObject {
            put("version", summary.version)
            put("date", summary.date)
            put("utcOffsetMinutes", offset)
            put("name", summary.name)
            put("notes", summary.notes)
            put("exercises", Json.encodeToJsonElement(summary.exercises.map { it.result() }))
        }
        client.call("PUT", "workouts/${summary.id}/summary", body.toString(), auth, expected = 200) {
            client.decode<Summary>(it)
        }
    }

    override suspend fun deleteSummary(id: String, version: Int) = session.request(owner) { client, auth ->
        client.call("DELETE", "workouts/$id/summary?version=$version", auth = auth) {}
    }

    override suspend fun history(id: String, countOnly: Boolean): ExerciseHistory = session.request(owner) { client, auth ->
        val path = "exercises/$id/history" + if (countOnly) "?countOnly=true" else ""
        client.call("GET", path, auth = auth, expected = 200) { client.decode<ExerciseHistory>(it) }
    }
}

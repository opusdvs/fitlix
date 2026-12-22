package ru.fitlix.app.workouts

import kotlinx.serialization.json.Json

internal class MemoryDrafts : WorkoutDraftStore {
    private var data: String? = null
    override suspend fun read() = data?.let { Json.decodeFromString<DraftSnapshot>(it) }
    override suspend fun write(snapshot: DraftSnapshot?) {
        data = snapshot?.let { Json.encodeToString(it) }
    }
}

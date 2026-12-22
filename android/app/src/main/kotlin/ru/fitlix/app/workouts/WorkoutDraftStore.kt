package ru.fitlix.app.workouts

import kotlinx.serialization.Serializable

// One active workout per account. A null snapshot clears that account's slot.
internal interface WorkoutDraftStore {
    suspend fun read(): DraftSnapshot?
    suspend fun write(snapshot: DraftSnapshot?)
}

@Serializable
internal data class DraftSnapshot(
    val confirmed: Workout,
    val draft: Draft,
    val sent: Workout?,
    val conflict: Boolean,
    val forbidden: Boolean,
    val format: Int = 1,
) {
    fun restore(remote: Workout) = Recording(confirmed, draft, conflict = conflict, sent = sent, forbidden = forbidden)
        .reconciled(remote)
}

internal fun Recording.snapshot(): DraftSnapshot? =
    if (detailsChanged || resultsChanged || conflict || sent != null)
        DraftSnapshot(confirmed, draft, sent, conflict, forbidden)
    else null

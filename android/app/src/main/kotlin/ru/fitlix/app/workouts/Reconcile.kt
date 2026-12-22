package ru.fitlix.app.workouts

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import ru.fitlix.app.identity.ApiFailure

@Serializable
private data class ConflictResponse(val code: String, val workout: Workout)

private val responseJson = Json { ignoreUnknownKeys = true }

internal fun ApiFailure.currentWorkout(id: String): Workout? {
    val body = conflict ?: return null
    val response = try {
        responseJson.decodeFromString<ConflictResponse>(body)
    } catch (_: IllegalArgumentException) {
        return null
    }
    return response.workout.takeIf { response.code == "workout_conflict" && it.id == id }
}

internal fun EditableBlock.matches(saved: Block?) =
    saved != null && id == saved.id && exercise.id == saved.exercise.id &&
        exercise.type == saved.exercise.type && lines.all { it.valid(cardio) } &&
        result().copy(exercise = saved.exercise) == saved

private fun Draft.sameDetails(saved: Workout) = name == saved.name && date == saved.date && notes == saved.notes

private fun Workout.sameContent(other: Workout): Boolean {
    val local = draft()
    return local.sameDetails(other) && local.blocks.size == other.exercises.size &&
        local.blocks.indices.all { local.blocks[it].matches(other.exercises[it]) }
}

// A reversal during a PUT counts as an edit, even if it matches the original value.
private fun Draft.merge(base: Workout, attempted: Workout, remote: Workout): Draft {
    val original = base.exercises.associateBy { it.id }
    val sent = attempted.exercises.associateBy { it.id }
    val server = remote.draft()
    val saved = server.blocks.associateBy { it.id }
    val changed = blocks.filter { !it.matches(original[it.id]) || !it.matches(sent[it.id]) }.associateBy { it.id }
    val ids = blocks.map { it.id }
    val useServerOrder = ids == original.keys.toList() && ids == sent.keys.toList() &&
        changed.keys.all { it in saved }
    val order = if (useServerOrder) server.blocks else blocks
    val details = if (sameDetails(base) && sameDetails(attempted)) server else this
    return details.copy(blocks = order.map { changed[it.id] ?: saved[it.id] ?: it })
}

internal enum class CheckSource { Active, SaveConflict, EndConflict }

internal fun Recording.reconciled(remote: Workout, source: CheckSource = CheckSource.Active): Recording {
    require(remote.id == confirmed.id)
    val unchanged = remote.version == confirmed.version && remote.sameContent(confirmed)
    // Only a subsequent GET can confirm a lost response. A 409 explicitly rejected the PUT.
    val accepted = source == CheckSource.Active && sent != null &&
        remote.version == confirmed.version + 1 && remote.sameContent(sent)
    val diverged = source != CheckSource.Active || !unchanged && !accepted
    val local = if (diverged && source != CheckSource.EndConflict)
        draft.merge(confirmed, sent ?: confirmed, remote) else draft
    val catalog = remote.exercises.associateBy { it.id }
    val next = Recording(remote, local.copy(blocks = local.blocks.map { block ->
        val item = catalog[block.id]?.exercise
        if (item != null && item.id == block.exercise.id && item.type == block.exercise.type)
            block.copy(exercise = item) else block
    }))
    val needsRetry = forbidden && next.pending
    return next.copy(
        conflict = next.pending && (conflict || diverged), forbidden = needsRetry,
        failure = if (needsRetry) "Проверьте правки и повторите отправку." else null,
        localError = localError,
    )
}

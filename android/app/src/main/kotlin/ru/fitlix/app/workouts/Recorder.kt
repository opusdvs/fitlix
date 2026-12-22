package ru.fitlix.app.workouts

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import ru.fitlix.app.identity.ApiFailure
import java.io.IOException

internal data class Recording(
    val confirmed: Workout,
    val draft: Draft = confirmed.draft(),
    val saving: Boolean = false,
    val conflict: Boolean = false,
    val failure: String? = null,
) {
    val detailsChanged get() = draft.name != confirmed.name || draft.notes != confirmed.notes || draft.date != confirmed.date
    val resultsChanged get() = !draft.validResults || draft.blocks.size != confirmed.exercises.size ||
        draft.blocks.indices.any { i ->
            val saved = confirmed.exercises[i]
            val local = draft.blocks[i].result()
            local.exercise.id != saved.exercise.id || local.copy(exercise = saved.exercise) != saved
        }
    val pending get() = saving || conflict || failure != null || detailsChanged || resultsChanged
}

internal class Recorder(
    initial: Workout,
    private val scope: CoroutineScope,
    private val update: suspend (Workout, Boolean) -> Workout,
    private val authError: (Int) -> Unit,
) {
    private val mutable = MutableStateFlow(Recording(initial))
    val state = mutable.asStateFlow()
    val pending get() = state.value.pending
    private val mutex = Mutex()
    private var debounce: Job? = null

    fun edit(immediate: Boolean = false, change: Draft.() -> Draft) {
        mutable.update { it.copy(draft = it.draft.change()) }
        if (state.value.failure == null) schedule(if (immediate) 0 else 700)
    }

    fun retry() {
        scope.launch { flush(retry = true) }
    }

    fun schedule(wait: Long = 0) {
        debounce?.cancel()
        val timer = scope.launch(start = CoroutineStart.LAZY) {
            if (wait > 0) delay(wait)
            // From here the request must survive typing during the round trip.
            debounce = null
            flush()
        }
        debounce = timer
        timer.start()
    }

    fun conflict() {
        debounce?.cancel()
        mutable.update { it.copy(conflict = true, saving = false) }
    }

    suspend fun flush(retry: Boolean = false): Boolean = mutex.withLock {
        if (state.value.failure != null && !retry) {
            val current = state.value
            if (current.detailsChanged || current.resultsChanged) return false
            mutable.update { it.copy(failure = null) }
        }
        while (true) {
            val current = state.value
            if (current.conflict) return false
            val draft = current.draft
            val details = current.detailsChanged && draft.validDetails
            val send = when {
                details -> current.confirmed.copy(name = draft.name, date = draft.date, notes = draft.notes)
                draft.validResults && current.resultsChanged -> current.confirmed.copy(exercises = draft.blocks.map { it.result() })
                else -> {
                    mutable.update { it.copy(failure = null) }
                    return !mutable.value.pending
                }
            }
            mutable.update { it.copy(saving = true, failure = null) }
            try {
                val accepted = update(send, details)
                // The server owns catalog metadata. Merge by block id without losing newer input.
                val catalog = accepted.exercises.associate { it.id to it.exercise }
                mutable.update { latest ->
                    val blocks = latest.draft.blocks.map { block ->
                        catalog[block.id]?.let { block.copy(exercise = it) } ?: block
                    }
                    latest.copy(confirmed = accepted, saving = false, draft = latest.draft.copy(blocks = blocks))
                }
            } catch (e: IOException) {
                val status = (e as? ApiFailure)?.status
                if (status == 409 || status == 404) conflict()
                else {
                    val message = when (status) {
                        400 -> "Проверьте данные тренировки."
                        401, 403 -> "Проверьте сессию и повторите сохранение."
                        else -> "Нет связи. Изменения пока только на этом устройстве."
                    }
                    mutable.update { it.copy(failure = message, saving = false) }
                    if (status == 401 || status == 403) authError(status)
                }
                return false
            }
        }
        @Suppress("UNREACHABLE_CODE")
        false
    }

    // Cancellation discards unsent edits, but must wait for the real server version.
    suspend fun cancel(send: suspend (Workout) -> Unit) {
        debounce?.cancel()
        mutex.withLock {
            if (state.value.conflict) throw ApiFailure(409)
            send(state.value.confirmed)
        }
    }
}

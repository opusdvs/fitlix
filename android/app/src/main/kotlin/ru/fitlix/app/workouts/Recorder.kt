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
    val sent: Workout? = null,
    val forbidden: Boolean = false,
    val localError: Boolean = false,
    val restored: Boolean = false,
    val folded: Set<String> = emptySet(),
) {
    val detailsChanged get() = draft.name != confirmed.name || draft.notes != confirmed.notes || draft.date != confirmed.date
    val resultsChanged get() = !draft.validResults || draft.blocks.size != confirmed.exercises.size ||
        draft.blocks.indices.any { i ->
            !draft.blocks[i].matches(confirmed.exercises[i])
        }
    val pending get() = saving || conflict || failure != null || detailsChanged || resultsChanged
}

internal class Recorder(
    initial: Workout,
    private val scope: CoroutineScope,
    private val update: suspend (Workout, Boolean) -> Workout,
    private val authError: (Int) -> Unit,
    private val store: WorkoutDraftStore? = null,
    saved: DraftSnapshot? = null,
    private val active: (suspend () -> Workout?)? = null,
    private val onClosed: () -> Unit = {},
    val rest: RestTimer = RestTimer(),
) {
    private val mutable = MutableStateFlow(saved?.restore(initial)?.copy(restored = true) ?: Recording(initial))
    val state = mutable.asStateFlow()
    val pending get() = state.value.pending
    private val mutex = Mutex()
    private var debounce: Job? = null

    init {
        if (saved != null) persist()
    }

    // Queue on the calling thread, before the next edit, PUT or account change.
    private fun persist(): Job? {
        if (!scope.isActive) return null
        val disk = store ?: return null
        val snapshot = state.value.snapshot()
        return scope.launch(start = CoroutineStart.UNDISPATCHED) {
            try {
                disk.write(snapshot)
                mutable.update { it.copy(localError = false) }
            } catch (_: IOException) {
                mutable.update { it.copy(localError = true) }
            }
        }
    }

    fun edit(immediate: Boolean = false, change: Draft.() -> Draft) {
        if (!scope.isActive) return
        mutable.update { it.copy(draft = it.draft.change(), restored = false) }
        persist()
        if (state.value.failure == null && !state.value.conflict) schedule(if (immediate) 0 else 700)
    }

    // A workout PUT also returns exercise metadata. Serialize the writes so an
    // older response cannot overwrite a note the account has already accepted.
    suspend fun saveExerciseNote(id: String, note: String?, send: suspend (String, String?) -> Unit) {
        mutex.withLock {
            send(id, note)
            fun Workout.withNote() = copy(exercises = exercises.map {
                if (it.exercise.id == id) it.copy(exercise = it.exercise.copy(note = note)) else it
            })
            mutable.update { current ->
                val blocks = current.draft.blocks.map {
                    if (it.exercise.id == id) it.copy(exercise = it.exercise.copy(note = note)) else it
                }
                current.copy(confirmed = current.confirmed.withNote(), sent = current.sent?.withNote(),
                    draft = current.draft.copy(blocks = blocks))
            }
            if (pending) persist()
        }
    }

    fun toggleExercise(blockId: String) {
        mutable.update { current ->
            val folded = current.folded
            current.copy(folded = if (blockId in folded) folded - blockId else folded + blockId)
        }
    }

    fun mark(blockId: String, lineId: String, completed: Boolean, now: Long): Boolean {
        if (!scope.isActive) return false
        val block = state.value.draft.blocks.find { it.id == blockId } ?: return false
        val line = block.lines.find { it.id == lineId } ?: return false
        if (line.done == completed || (completed && !line.ready(block.cardio))) return false
        edit(true) { change(blockId) { it.replace(line.copy(done = completed)) } }
        if (!block.cardio) rest.marked(state.value.confirmed.id, blockId, lineId, completed, now)
        return true
    }

    fun retry() {
        scope.launch { flush(retry = true) }
    }

    fun offline() {
        if (!state.value.conflict) failed(IOException())
    }

    fun resolve(usePhone: Boolean) {
        val current = state.value
        if (!current.conflict) return
        mutable.value = if (usePhone) current.copy(conflict = false, failure = null, forbidden = false)
            else Recording(current.confirmed)
        persist()
        if (usePhone) schedule()
    }

    fun leave() {
        debounce?.cancel()
        mutable.update { it.copy(restored = false) }
        if (pending) persist()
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

    fun rejected(error: ApiFailure, ending: Boolean = false) {
        debounce?.cancel()
        if (error.status == 404) {
            onClosed()
            return
        }
        val remote = error.currentWorkout(state.value.confirmed.id)
        mutable.update {
            when {
                remote != null -> it.reconciled(remote, if (ending) CheckSource.EndConflict else CheckSource.SaveConflict)
                active != null -> it.copy(failure = "Сверьте запись с аккаунтом.", saving = false)
                else -> it.copy(conflict = true, saving = false)
            }
        }
        persist()
    }

    private fun failed(error: IOException, duringSave: Boolean = false) {
        val status = (error as? ApiFailure)?.status
        val message = when (status) {
            400 -> "Проверьте данные тренировки."
            401, 403 -> "Проверьте сессию и повторите сохранение."
            else -> "Нет связи. Когда появится связь, повторите отправку."
        }
        mutable.update {
            it.copy(failure = message, saving = false, forbidden = status == 403 || it.forbidden,
                sent = if (duringSave && status in listOf(400, 401, 403)) null else it.sent)
        }
        persist()
        if (status == 401 || status == 403) authError(status)
    }

    suspend fun flush(retry: Boolean = false): Boolean = mutex.withLock {
        if (state.value.conflict) return false
        if (retry && state.value.failure != null && active != null) {
            mutable.update { it.copy(saving = true) }
            val remote = try {
                active.invoke()
            } catch (e: IOException) {
                failed(e)
                return false
            }
            if (remote == null || remote.id != state.value.confirmed.id) {
                onClosed()
                return false
            }
            mutable.update { it.copy(forbidden = false).reconciled(remote) }
            persist()
        }
        if (state.value.failure != null && !retry) {
            val current = state.value
            if (current.detailsChanged || current.resultsChanged || current.sent != null) return false
            mutable.update { it.copy(failure = null, forbidden = false) }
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
            mutable.update { it.copy(saving = true, failure = null, sent = send, forbidden = false) }
            persist()?.join()
            try {
                val accepted = update(send, details)
                // The server owns catalog metadata. Merge by block id without losing newer input.
                val catalog = accepted.exercises.associate { it.id to it.exercise }
                mutable.update { latest ->
                    val blocks = latest.draft.blocks.map { block ->
                        catalog[block.id]?.let { block.copy(exercise = it) } ?: block
                    }
                    latest.copy(confirmed = accepted, saving = false, sent = null, draft = latest.draft.copy(blocks = blocks))
                }
                persist()
            } catch (e: IOException) {
                if (e is ApiFailure && (e.status == 409 || e.status == 404)) rejected(e)
                else failed(e, duringSave = true)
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

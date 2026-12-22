package ru.fitlix.app.workouts

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.json.*
import ru.fitlix.app.identity.ApiFailure
import java.io.IOException
import java.time.OffsetDateTime

internal data class RecordState(
    val id: String = "",
    val date: String? = null,
    val summary: Summary? = null,
    val form: Draft? = null,
    val writing: Boolean = false,
    val verify: Boolean = false,
    val confirmingDelete: Boolean = false,
    val deleted: Boolean = false,
    val conflict: Boolean = false,
    val loading: Boolean = false,
    val error: String? = null,
)

internal data class HistoryState(
    val id: String = "",
    val data: ExerciseHistory? = null,
    val loading: Boolean = false,
    val error: String? = null,
)

internal class ProgressController(
    private val service: ProgressService,
    private val scope: CoroutineScope,
    private val authError: (Int) -> Unit,
) {
    private val mutableRecord = MutableStateFlow(RecordState())
    val record = mutableRecord.asStateFlow()
    val recordDate get() = record.value.date
    private var reading: Job? = null

    private val full = HistoryRequest(false)
    private val totals = HistoryRequest(true)
    val history = full.state
    val count = totals.state

    fun openHistory(id: String) = full.load(id)
    fun countHistory(id: String) = totals.load(id)

    fun refresh() {
        val state = record.value
        if (!state.loading && !state.confirmingDelete && !state.deleted && state.form == null && state.date != null) openRecord(state.id, state.date)
        if (!history.value.loading && history.value.id.isNotEmpty()) openHistory(history.value.id)
    }

    fun openRecord(id: String, date: String) {
        mutableRecord.value = RecordState(id, date)
        reload()
    }

    fun reload() {
        val state = record.value
        if (state.writing) return
        reading?.cancel()
        mutableRecord.value = state.copy(loading = true, error = null)
        reading = scope.launch {
            mutableRecord.value = try {
                val summary = service.summary(state.id)
                ensureActive()
                RecordState(summary.id, summary.date, summary)
            } catch (e: IOException) {
                ensureActive()
                state.copy(loading = false, error = failure(e, "Не удалось загрузить тренировку."))
            }
        }
    }

    fun back(): Boolean {
        val state = record.value
        if (state.form == null && !state.confirmingDelete) return false
        if (!state.writing && !state.loading) mutableRecord.value = RecordState(state.id, state.date, state.summary)
        return true
    }

    fun edit() {
        val state = record.value
        val summary = state.summary ?: return
        mutableRecord.value = state.copy(form = summary.form(), error = null)
    }

    fun change(update: Draft.() -> Draft) {
        val state = record.value
        if (!state.writing) mutableRecord.value = state.copy(form = state.form?.update(), error = null)
    }

    fun save() {
        val state = record.value
        val form = state.form ?: return
        if (form.validRecord) write(state.summary!!.edited(form))
    }

    fun askDelete() {
        val state = record.value
        if (state.summary != null && state.form == null) mutableRecord.value = state.copy(confirmingDelete = true)
    }

    fun delete() {
        if (record.value.confirmingDelete) write(null)
    }

    // Only the confirmed delete path submits a null result.
    private fun write(sent: Summary?) {
        val state = record.value
        if (state.writing || state.conflict || state.loading) return
        val base = state.summary ?: return
        mutableRecord.value = state.copy(writing = true, error = null)
        scope.launch {
            var verify = state.verify
            mutableRecord.value = try {
                val checked = if (verify) checkWrite(base, sent) else base
                verify = false
                val saved = if (checked?.version != base.version) checked else try {
                    if (sent != null) service.editSummary(sent, OffsetDateTime.now().offset.totalSeconds / 60)
                    else {
                        service.deleteSummary(base.id, base.version)
                        null
                    }
                } catch (e: IOException) {
                    if (e is ApiFailure && e.status < 500) throw e
                    verify = true
                    val latest = checkWrite(base, sent)
                    verify = false
                    if (latest?.version == base.version) throw e
                    latest
                }
                if (saved == null) RecordState(base.id, base.date, deleted = true)
                else RecordState(saved.id, saved.date, saved)
            } catch (e: IOException) {
                val message = if (sent == null) "Не удалось удалить тренировку." else "Не удалось сохранить изменения."
                if (e is ApiFailure && e.status == 409) {
                    val latest = e.conflict?.let { body ->
                        runCatching {
                            val json = Json { ignoreUnknownKeys = true }
                            val value = json.parseToJsonElement(body).jsonObject["summary"] ?: return@runCatching null
                            json.decodeFromJsonElement<Summary>(value)
                        }.getOrNull()
                    }
                    if (sent != null && latest != null && latest.confirms(sent)) RecordState(latest.id, latest.date, latest)
                    else state.copy(conflict = true, error = null)
                } else state.copy(verify = verify, error = failure(e, message))
            }
        }
    }

    private suspend fun checkWrite(base: Summary, sent: Summary?): Summary? {
        val latest = try {
            service.summary(base.id)
        } catch (e: ApiFailure) {
            if (sent == null && e.status == 404) return null
            throw e
        }
        if (latest.version == base.version) return latest
        if (sent == null || !latest.confirms(sent)) throw ApiFailure(409)
        return latest
    }

    private inner class HistoryRequest(private val countOnly: Boolean) {
        private val mutable = MutableStateFlow(HistoryState())
        val state = mutable.asStateFlow()
        private var job: Job? = null

        fun load(id: String) {
            job?.cancel()
            mutable.value = HistoryState(id, loading = true)
            job = scope.launch {
                mutable.value = try {
                    val history = service.history(id, countOnly)
                    ensureActive()
                    HistoryState(id, history)
                } catch (e: IOException) {
                    ensureActive()
                    HistoryState(id, error = failure(e, "Не удалось загрузить историю упражнения."))
                }
            }
        }
    }

    private fun failure(e: IOException, fallback: String): String {
        val status = (e as? ApiFailure)?.status
        if (status == 401 || status == 403) authError(status)
        return when (status) {
            403 -> "Сессия обновлена. Повторите действие."
            404 -> "Запись больше недоступна."
            else -> fallback
        }
    }
}

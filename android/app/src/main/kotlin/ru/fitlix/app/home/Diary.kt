package ru.fitlix.app.home

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.*
import ru.fitlix.app.exercises.*
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.workouts.*
import java.io.IOException
import java.time.LocalDate
import java.time.OffsetDateTime

internal enum class Page { Home, Workout, Catalog, Summary }

internal data class DiaryState(
    val page: Page = Page.Home,
    val overview: Overview? = null,
    val recorder: Recorder? = null,
    val catalog: Catalog = Catalog(false),
    val summary: Summary? = null,
    val loading: Boolean = false,
    val error: String? = null,
    val canRetry: Boolean = false,
)

// One instance per authenticated account, owned by AccountViewModel.
internal class Diary(
    private val service: DiaryService,
    parent: CoroutineScope,
    private val authError: (Int) -> Unit,
) {
    private val scope = CoroutineScope(parent.coroutineContext + SupervisorJob(parent.coroutineContext[Job]))
    private var editorScope: CoroutineScope? = null
    private val mutable = MutableStateFlow(DiaryState())
    val state = mutable.asStateFlow()
    private var ui: DiaryState
        get() = mutable.value
        set(value) { mutable.value = value }
    private val catalog get() = ui.catalog
    val recorder get() = ui.recorder
    private var retryAction: (() -> Unit)? = null

    fun close() = scope.cancel()
    fun retry() = retryAction?.invoke()

    private fun request(repeat: (() -> Unit)?, work: suspend () -> Unit) {
        if (ui.loading) return
        ui = ui.copy(loading = true, error = null, canRetry = false)
        retryAction = repeat
        scope.launch {
            try {
                work()
                retryAction = null
            } catch (e: IOException) {
                val status = (e as? ApiFailure)?.status
                if (status == 401 || status == 403) authError(status)
                val message = when (status) {
                    400 -> "Проверьте введённые данные."
                    403 -> "Сессия обновлена. Повторите действие."
                    404 -> "Запись больше недоступна."
                    409 -> "Данные изменились. Обновите запись."
                    else -> "Не удалось связаться с сервером."
                }
                ui = ui.copy(error = message)
            } finally {
                ui = ui.copy(loading = false, canRetry = retryAction != null)
            }
        }
    }

    private fun replace(workout: Workout?) {
        editorScope?.cancel()
        val next = workout?.let {
            val child = CoroutineScope(scope.coroutineContext + SupervisorJob(scope.coroutineContext[Job]))
            editorScope = child
            Recorder(it, child, service::update, authError)
        }
        ui = ui.copy(recorder = next)
    }

    fun home() {
        if (ui.loading) return
        ui = ui.copy(page = Page.Home, summary = null, catalog = Catalog(false))
        request(::home) {
            val record = recorder
            if (record != null && record.state.value.failure == null) record.flush()
            if (record?.pending == false) replace(null)
            ui = ui.copy(overview = service.overview(LocalDate.now()))
        }
    }

    fun refresh() {
        if (ui.loading || ui.error != null) return
        when (ui.page) {
            Page.Home -> home()
            Page.Workout -> if (recorder?.pending == false) resume()
            Page.Catalog -> if (catalog.form == null) loadCatalog()
            Page.Summary -> Unit
        }
    }

    fun start(plan: Entry? = null) {
        if (recorder != null) return resume()
        request({ start(plan) }) {
            val now = OffsetDateTime.now()
            if (plan != null && ui.overview?.date != now.toLocalDate().toString()) {
                ui = ui.copy(overview = service.overview(now.toLocalDate()))
                ui = ui.copy(error = "День изменился. Выберите план на сегодня.")
                return@request
            }
            try {
                replace(service.start(plan?.id, plan?.version, now.offset.totalSeconds / 60))
                ui = ui.copy(page = Page.Workout)
            } catch (e: ApiFailure) {
                if (e.status !in listOf(409, 404)) throw e
                ui = ui.copy(overview = service.overview(now.toLocalDate()))
                val message = when {
                    ui.overview?.activeWorkout != null -> "Другая тренировка уже идёт. Продолжите её."
                    e.conflict?.contains("plan_exercise_changed") == true -> "Тип упражнения изменился. Исправьте план в браузере."
                    else -> "План изменился. Выберите его заново."
                }
                ui = ui.copy(error = message)
            }
        }
    }

    fun resume(discard: Boolean = false) {
        if (ui.loading) return
        if (!discard && recorder?.pending == true) {
            ui = ui.copy(page = Page.Workout)
            return
        }
        request({ resume(discard) }) {
            val active = service.active()
            replace(active)
            if (active == null) {
                ui = ui.copy(page = Page.Home)
                retryAction = ::home
                ui = ui.copy(overview = service.overview(LocalDate.now()))
                ui = ui.copy(error = "Активной тренировки больше нет.")
            } else ui = ui.copy(page = Page.Workout)
        }
    }

    fun showSummary(id: String) {
        if (ui.loading) return
        ui = ui.copy(page = Page.Summary, summary = null)
        request({ showSummary(id) }) { ui = ui.copy(summary = service.summary(id)) }
    }

    fun end(cancel: Boolean) {
        val record = recorder ?: return
        request(null) {
            val id = record.state.value.confirmed.id
            try {
                if (cancel) record.cancel(service::cancel)
                else {
                    if (!record.state.value.draft.canFinish || !record.flush()) return@request
                    service.complete(record.state.value.confirmed)
                }
            } catch (e: ApiFailure) {
                if (e.status == 409 || e.status == 404) {
                    record.conflict()
                    return@request
                }
                throw e
            }
            replace(null)
            ui = ui.copy(overview = null)
            if (cancel) {
                ui = ui.copy(page = Page.Home)
                retryAction = ::home
                ui = ui.copy(overview = service.overview(LocalDate.now()))
            } else {
                ui = ui.copy(page = Page.Summary)
                retryAction = { showSummary(id) }
                ui = ui.copy(summary = service.summary(id))
            }
        }
    }

    fun back() {
        if (ui.loading) return
        ui = ui.copy(error = null)
        when {
            ui.page == Page.Catalog && catalog.form != null -> ui = ui.copy(catalog = catalog.copy(form = null, duplicate = null))
            ui.page == Page.Catalog && catalog.picking -> ui = ui.copy(page = Page.Workout)
            else -> home()
        }
    }

    fun openCatalog(picking: Boolean) {
        if (ui.loading) return
        ui = ui.copy(page = Page.Catalog, catalog = Catalog(picking))
        loadCatalog()
    }

    private fun loadCatalog() = request(::loadCatalog) {
        val items = service.catalog()
        ui = ui.copy(catalog = catalog.copy(items = items, selected = items.find { it.id == catalog.selected?.id }))
    }

    fun filter(filter: Filter) {
        ui = ui.copy(catalog = catalog.copy(filter = filter, selected = catalog.selected?.takeIf(filter::matches)))
    }

    fun select(item: Exercise) {
        ui = ui.copy(catalog = catalog.copy(selected = item.takeUnless { catalog.selected == it }))
    }

    fun add(item: Exercise) {
        recorder?.edit(true) { add(item) }
        ui = ui.copy(catalog = Catalog(false), error = null, page = Page.Workout)
    }

    fun edit(form: ExerciseForm) {
        ui = ui.copy(catalog = catalog.copy(form = form, duplicate = null))
        ui = ui.copy(error = null)
    }

    fun save() {
        val form = catalog.form ?: return
        if (!form.valid) return
        request(::save) {
            val saved = try {
                service.saveExercise(form.original?.id, form.name.normalizedName(), if (form.cardio) null else form.group)
            } catch (e: ApiFailure) {
                if (e.status != 409) throw e
                val duplicate = e.conflict?.let { body ->
                    runCatching { Json.parseToJsonElement(body).jsonObject["exercise"]?.let { Json.decodeFromJsonElement<Exercise>(it) } }.getOrNull()
                }
                ui = ui.copy(catalog = catalog.copy(duplicate = duplicate))
                ui = ui.copy(error = "Упражнение с таким названием уже есть.")
                return@request
            }
            if (catalog.picking) add(saved)
            else {
                ui = ui.copy(catalog = Catalog(false, filter = Filter(query = saved.name)))
                reloadAfterChange()
            }
        }
    }

    fun archive() {
        val item = catalog.form?.original ?: return
        request(null) {
            service.archive(item.id)
            ui = ui.copy(catalog = catalog.copy(form = null, duplicate = null, items = null))
            reloadAfterChange()
        }
    }

    private suspend fun reloadAfterChange() {
        retryAction = ::loadCatalog
        val items = service.catalog()
        ui = ui.copy(catalog = catalog.copy(items = items))
    }
}

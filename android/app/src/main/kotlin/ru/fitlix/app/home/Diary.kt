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

internal data class RepeatRequest(val id: String, val version: Int, val name: String, val date: String)

internal data class StartIssue(val message: String, val active: Boolean = false)

private val workoutActive = StartIssue("Другая тренировка уже идёт. Вы можете продолжить её.", active = true)

private fun ApiFailure.startIssue(): StartIssue {
    if (status == 404) return StartIssue("Запись больше недоступна.")
    val code = conflict?.let {
        runCatching { Json.parseToJsonElement(it).jsonObject["code"]?.jsonPrimitive?.content }.getOrNull()
    }
    return when (code) {
        "workout_active" -> workoutActive
        "plan_changed" -> StartIssue("План изменился. Обновите календарь и проверьте его перед стартом.")
        "plan_exercise_changed" -> StartIssue("Тип упражнения изменился. Исправьте план в календаре.")
        "workout_exercise_changed" -> StartIssue("Тип упражнения изменился. Эту тренировку нельзя повторить.")
        else -> StartIssue("Запись изменилась. Обновите её перед повтором.")
    }
}

internal data class DiaryState(
    val startIssue: StartIssue? = null,
    val repeat: RepeatRequest? = null,
    val page: Page = Page.Home,
    val overview: Overview? = null,
    val recorder: Recorder? = null,
    val saved: DraftSnapshot? = null,
    val draftUnreadable: Boolean = false,
    val restoring: Boolean = false,
    val notice: String? = null,
    val catalog: Catalog = Catalog(false),
    val summary: Summary? = null,
    val loading: Boolean = false,
    val error: String? = null,
    val canRetry: Boolean = false,
) {
    val running get() = recorder != null || saved != null || draftUnreadable || overview?.activeWorkout != null
}

// One instance per authenticated account, owned by AccountViewModel.
internal class Diary(
    private val service: DiaryService,
    parent: CoroutineScope,
    private val store: WorkoutDraftStore? = null,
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
    val hasDraft get() = ui.draftUnreadable || ui.saved != null || recorder?.pending == true
    private var retryAction: (() -> Unit)? = null

    fun close() = scope.cancel()
    fun retry() = retryAction?.invoke()

    private fun request(repeat: (() -> Unit)?, work: suspend () -> Unit) {
        if (ui.loading) return
        ui = ui.copy(loading = true, error = null, notice = null, canRetry = false)
        retryAction = repeat
        scope.launch {
            try {
                work()
                retryAction = null
            } catch (e: IOException) {
                val status = (e as? ApiFailure)?.status
                if (status == 401 || status == 403) authError(status)
                val message = if (ui.draftUnreadable) "Не удалось прочитать черновик на телефоне. Повторите попытку."
                else when (status) {
                    400 -> "Проверьте введённые данные."
                    403 -> "Сессия обновлена. Повторите действие."
                    404 -> "Запись больше недоступна."
                    409 -> "Данные изменились. Обновите запись."
                    else -> "Не удалось связаться с сервером."
                }
                ui = ui.copy(error = message)
            } finally {
                ui = ui.copy(loading = false, restoring = false, canRetry = retryAction != null)
            }
        }
    }

    private fun replace(workout: Workout?, saved: DraftSnapshot? = null) {
        editorScope?.cancel()
        val next = workout?.let {
            val child = CoroutineScope(scope.coroutineContext + SupervisorJob(scope.coroutineContext[Job]))
            editorScope = child
            Recorder(it, child, service::update, authError, store, saved, service::active, ::closed)
        }
        ui = ui.copy(recorder = next, saved = null)
    }

    suspend fun clearDraft() {
        try {
            store?.write(null)
        } catch (_: IOException) {
            ui = ui.copy(error = "Не удалось удалить черновик с телефона.")
        }
    }

    private fun closed() {
        replace(null)
        ui = ui.copy(page = Page.Home, overview = null, catalog = Catalog(false),
            notice = "Тренировка больше не активна. Черновик удалён.")
        scope.launch(start = CoroutineStart.UNDISPATCHED) {
            clearDraft()
            try {
                ui = ui.copy(overview = service.overview(LocalDate.now()))
            } catch (e: IOException) {
                if (e is ApiFailure && (e.status == 401 || e.status == 403)) authError(e.status)
                retryAction = ::home
                ui = ui.copy(error = "Не удалось обновить дневник.", canRetry = true)
            }
        }
    }

    private suspend fun readDraft() {
        try {
            val saved = store?.read()
            ui = ui.copy(saved = saved, draftUnreadable = false)
        } catch (e: IOException) {
            ui = ui.copy(draftUnreadable = true)
            throw e
        }
    }

    fun home() {
        if (ui.loading) return
        recorder?.leave()
        ui = ui.copy(page = Page.Home, summary = null, catalog = Catalog(false))
        request(::home) {
            val record = recorder
            if (record != null && record.state.value.failure == null) record.flush()
            if (record != null && recorder !== record) return@request
            if (record?.pending == false) replace(null)
            if (recorder == null) readDraft()
            ui = ui.copy(overview = service.overview(LocalDate.now()))
        }
    }

    fun refresh() {
        if (ui.loading || ui.error != null || ui.repeat != null || ui.startIssue != null) return
        when (ui.page) {
            Page.Home -> home()
            Page.Workout -> resume()
            Page.Catalog -> if (catalog.form == null) loadCatalog()
            Page.Summary -> Unit
        }
    }

    fun askRepeat(id: String, version: Int, name: String, date: String) {
        if (ui.loading) return
        ui = ui.copy(repeat = RepeatRequest(id, version, name, date), error = null, canRetry = false)
    }

    fun confirmRepeat() {
        val source = ui.repeat ?: return
        begin { offset -> repeat(source.id, source.version, offset) }
    }

    private fun begin(create: suspend DiaryService.(Int) -> Workout) {
        if (ui.loading) return
        if (ui.running) {
            startIssue(workoutActive)
            return
        }
        request({ begin(create) }) {
            val workout = try {
                service.create(OffsetDateTime.now().offset.totalSeconds / 60)
            } catch (e: ApiFailure) {
                if (e.status != 409 && e.status != 404) throw e
                startIssue(e.startIssue())
                return@request
            }
            replace(workout)
            ui = ui.copy(page = Page.Workout, repeat = null)
        }
    }

    private fun startIssue(issue: StartIssue) {
        retryAction = null
        ui = ui.copy(repeat = null, startIssue = issue, canRetry = false, error = null)
    }

    fun start(plan: Entry? = null) {
        if (recorder != null || hasDraft) return resume()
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

    fun resume() {
        if (ui.loading) return
        recorder?.leave()
        ui = ui.copy(restoring = hasDraft, startIssue = null, repeat = null)
        request(::resume) {
            if (ui.draftUnreadable) readDraft()
            val active = try {
                service.active()
            } catch (e: IOException) {
                val current = recorder
                if (current == null || e is ApiFailure && e.status != 503) throw e
                // Back within the verified session must not strand an offline editor on Home.
                current.offline()
                ui = ui.copy(page = Page.Workout)
                return@request
            }
            val saved = recorder?.state?.value?.snapshot() ?: ui.saved
            if (saved != null && saved.confirmed.id != active?.id) {
                closed()
            } else if (active == null) {
                replace(null)
                ui = ui.copy(page = Page.Home)
                retryAction = ::home
                ui = ui.copy(overview = service.overview(LocalDate.now()))
                ui = ui.copy(error = "Активной тренировки больше нет.")
            } else {
                replace(active, saved)
                ui = ui.copy(page = Page.Workout)
                if (saved != null) recorder?.schedule()
            }
        }
    }

    fun showSummary(id: String) {
        if (ui.loading) return
        ui = ui.copy(page = Page.Summary, summary = null)
        request({ showSummary(id) }) { ui = ui.copy(summary = service.summary(id)) }
    }

    fun end(cancel: Boolean) {
        val record = recorder ?: return
        if (record.state.value.conflict) return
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
                    record.rejected(e, ending = true)
                    if (e.status == 409 && !record.state.value.conflict) {
                        ui = ui.copy(notice = "Запись обновилась. Проверьте результаты и подтвердите действие заново.")
                    }
                    return@request
                }
                throw e
            }
            replace(null)
            clearDraft()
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
            ui.startIssue != null -> {
                ui = ui.copy(startIssue = null)
                refresh()
            }
            ui.repeat != null -> {
                retryAction = null
                ui = ui.copy(repeat = null, canRetry = false)
            }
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

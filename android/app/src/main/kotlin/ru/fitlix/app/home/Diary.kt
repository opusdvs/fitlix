package ru.fitlix.app.home

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.json.*
import ru.fitlix.app.calendar.CalendarController
import ru.fitlix.app.calendar.CopyChoice
import ru.fitlix.app.exercises.*
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.workouts.*
import java.io.IOException
import java.time.LocalDate
import java.time.OffsetDateTime

internal enum class Page { Home, Calendar, Workout, Catalog, Summary, Record, History }

private data class PreviousPage(val page: Page, val id: String = "", val date: String? = null, val catalog: Catalog? = null)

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
    val copying: CopyChoice? = null,
    val page: Page = Page.Home,
    val overview: Overview? = null,
    val recorder: Recorder? = null,
    val saved: DraftSnapshot? = null,
    val draftUnreadable: Boolean = false,
    val restoring: Boolean = false,
    val resumedFromCalendar: Boolean = false,
    val notice: String? = null,
    val catalog: Catalog = Catalog(),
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
    private val rest: RestTimer = RestTimer(),
    private val authError: (Int) -> Unit,
) {
    private val scope = CoroutineScope(parent.coroutineContext + SupervisorJob(parent.coroutineContext[Job]))
    val calendar = CalendarController(service, scope, ::refreshOverview, authError)
    val progress = ProgressController(service, scope, authError)
    private val path = mutableListOf<PreviousPage>()
    private var editorScope: CoroutineScope? = null
    private val mutable = MutableStateFlow(DiaryState())
    val state = mutable.asStateFlow()
    private var ui: DiaryState
        get() = mutable.value
        set(value) { mutable.value = value }
    private val catalog get() = ui.catalog
    val pickingPlan get() = catalog.picking && calendar.editing
    val recorder get() = ui.recorder
    val hasDraft get() = ui.draftUnreadable || ui.saved != null || recorder?.pending == true
    private var retryAction: (() -> Unit)? = null
    private var overviewRead: Job? = null

    fun close() = scope.cancel()
    fun retry() = retryAction?.invoke()

    private fun request(repeat: (() -> Unit)?, work: suspend () -> Unit) {
        if (ui.loading) return
        overviewRead?.cancel()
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
            if (rest.timer.value?.workoutId != it.id) rest.stop()
            val child = CoroutineScope(scope.coroutineContext + SupervisorJob(scope.coroutineContext[Job]))
            editorScope = child
            Recorder(it, child, service::update, authError, store, saved, service::active, ::closed, rest)
        }
        ui = ui.copy(recorder = next, saved = null)
    }

    suspend fun clearDraft() {
        rest.stop()
        try {
            store?.write(null)
        } catch (_: IOException) {
            ui = ui.copy(error = "Не удалось удалить черновик с телефона.")
        }
    }

    private fun closed() {
        path.clear()
        replace(null)
        ui = ui.copy(page = Page.Home, overview = null, catalog = Catalog(),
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

    fun collapse() {
        if (ui.resumedFromCalendar) back() else home()
    }

    fun home() {
        if (ui.loading) return
        path.clear()
        recorder?.leave()
        ui = ui.copy(page = Page.Home, summary = null, catalog = Catalog())
        request(::home) {
            val record = recorder
            if (record != null && record.state.value.failure == null) record.flush()
            if (record != null && recorder !== record) return@request
            if (record?.pending == false) replace(null)
            if (recorder == null) readDraft()
            ui = ui.copy(overview = service.overview(LocalDate.now()))
        }
    }

    fun openCalendar(date: LocalDate) {
        if (ui.loading) return
        clearFeedback()
        showCalendar(date)
    }

    fun chooseCopy(choice: CopyChoice?) {
        if (!ui.loading) ui = ui.copy(copying = choice)
    }

    fun copyPlan(choice: CopyChoice) {
        if (calendar.editing || choice.target < LocalDate.now()) return
        chooseCopy(null)
        request({ copyPlan(choice) }) {
            val source = try {
                service.planCopy(choice.id)
            } catch (e: ApiFailure) {
                if (e.status != 409) throw e
                ui = ui.copy(error = "Тип упражнения изменился. Создать копию нельзя.")
                return@request
            }
            if (source.version != choice.version) {
                ui = ui.copy(error = "Запись изменилась. Обновите её перед копированием.")
                return@request
            }
            calendar.openCopy(choice, source)
            enterCalendar()
        }
    }

    private fun enterCalendar() {
        path.clear()
        ui = ui.copy(page = Page.Calendar, summary = null, catalog = Catalog())
    }

    private fun showCalendar(date: LocalDate) {
        calendar.open(date)
        enterCalendar()
        refreshOverview()
    }

    // A background overview must not replace the visible form, feedback or retry action.
    private fun refreshOverview() {
        overviewRead?.cancel()
        val page = ui.page
        overviewRead = scope.launch {
            try {
                val latest = service.overview(LocalDate.now())
                ensureActive()
                if (ui.page != page) return@launch
                val current = recorder?.state?.value
                if (current != null && !current.pending && current.confirmed.id != latest.activeWorkout?.id) {
                    replace(null)
                }
                ui = ui.copy(overview = latest)
            } catch (e: IOException) {
                ensureActive()
                if (e is ApiFailure && (e.status == 401 || e.status == 403)) authError(e.status)
            }
        }
    }

    private fun clearFeedback() {
        retryAction = null
        ui = ui.copy(error = null, notice = null, canRetry = false)
    }

    private fun rememberPage() {
        path += when (ui.page) {
            Page.Record -> PreviousPage(ui.page, progress.record.value.id, progress.recordDate)
            Page.History -> PreviousPage(ui.page, progress.history.value.id)
            Page.Catalog -> PreviousPage(ui.page, catalog = catalog)
            else -> PreviousPage(ui.page)
        }
    }

    fun openRecord(id: String, date: String) {
        if (ui.loading) return
        clearFeedback()
        rememberPage()
        progress.openRecord(id, date)
        ui = ui.copy(page = Page.Record)
    }

    fun openHistory(id: String) {
        if (ui.loading) return
        clearFeedback()
        rememberPage()
        progress.openHistory(id)
        ui = ui.copy(page = Page.History)
    }

    private fun enterWorkout(resuming: Boolean = false) {
        if (ui.page == Page.Workout) return
        rememberPage()
        ui = ui.copy(page = Page.Workout, repeat = null, resumedFromCalendar = resuming && ui.page == Page.Calendar)
    }

    fun refresh() {
        if (ui.page == Page.Calendar && !ui.loading) refreshOverview()
        if (ui.loading || ui.error != null || ui.repeat != null || ui.copying != null || ui.startIssue != null) return
        when (ui.page) {
            Page.Home -> home()
            Page.Calendar -> calendar.refresh()
            Page.Workout -> resume()
            Page.Catalog -> if (catalog.form == null) loadCatalog()
            Page.History, Page.Record -> progress.refresh()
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
            enterWorkout()
        }
    }

    private fun startIssue(issue: StartIssue) {
        retryAction = null
        ui = ui.copy(repeat = null, startIssue = issue, canRetry = false, error = null)
        if (issue.active) refreshOverview()
    }

    fun startDate(date: LocalDate) {
        if (ui.running) return resume()
        if (date > LocalDate.now()) {
            ui = ui.copy(error = "Выберите сегодня или прошедшую дату.")
            return
        }
        begin { offset -> startDate(date, offset) }
    }

    fun start(plan: Entry? = null) {
        if (plan != null) {
            if (ui.overview?.date != LocalDate.now().toString()) {
                startIssue(StartIssue("День изменился. Выберите план на сегодня."))
                return
            }
            return startPlan(plan.id, plan.version)
        }
        if (ui.running) return resume()
        begin { offset -> start(null, null, offset) }
    }

    fun startPlan(id: String, version: Int) = begin { offset -> start(id, version, offset) }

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
                enterWorkout(resuming = true)
                return@request
            }
            val saved = recorder?.state?.value?.snapshot() ?: ui.saved
            if (saved != null && saved.confirmed.id != active?.id) {
                closed()
            } else if (active == null) {
                replace(null)
                if (ui.page == Page.Calendar) {
                    ui = ui.copy(overview = ui.overview?.copy(activeWorkout = null))
                    calendar.refresh()
                    refreshOverview()
                } else {
                    ui = ui.copy(page = Page.Home)
                    retryAction = ::home
                    ui = ui.copy(overview = service.overview(LocalDate.now()))
                }
                ui = ui.copy(error = "Активной тренировки больше нет.")
            } else {
                replace(active, saved)
                enterWorkout(resuming = true)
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
            path.clear()
            val sourcePlan = record.state.value.confirmed.sourcePlan
            replace(null)
            clearDraft()
            ui = ui.copy(overview = null)
            if (cancel && sourcePlan != null) {
                showCalendar(LocalDate.parse(sourcePlan.date))
            } else if (cancel) {
                ui = ui.copy(page = Page.Home)
                retryAction = ::home
                ui = ui.copy(overview = service.overview(LocalDate.now()))
            } else {
                ui = ui.copy(page = Page.Summary, summary = null)
                retryAction = { showSummary(id) }
                ui = ui.copy(summary = service.summary(id))
            }
        }
    }

    fun back() {
        if (ui.loading) return
        clearFeedback()
        when {
            ui.startIssue != null -> {
                ui = ui.copy(startIssue = null)
                refresh()
            }
            ui.copying != null -> chooseCopy(null)
            ui.repeat != null -> {
                retryAction = null
                ui = ui.copy(repeat = null, canRetry = false)
            }
            ui.page == Page.Catalog && catalog.form != null -> ui = ui.copy(catalog = catalog.copy(form = null, duplicate = null))
            ui.page == Page.Calendar && calendar.back() -> Unit
            ui.page == Page.Record && progress.back() -> Unit
            ui.page == Page.Catalog && catalog.picking -> closePicker()
            else -> returnToPrevious()
        }
    }

    private fun returnToPrevious() {
        val previous = path.removeLastOrNull() ?: return home()
        val record = recorder.takeIf { ui.page == Page.Workout }
        record?.leave()
        when (previous.page) {
            Page.Home -> return home()
            Page.Calendar -> {
                val date = if (ui.page == Page.Record) progress.recordDate?.let(LocalDate::parse) else null
                calendar.open(date ?: calendar.selected)
            }
            Page.History -> progress.openHistory(previous.id)
            Page.Record -> progress.openRecord(previous.id, checkNotNull(previous.date))
            Page.Catalog -> ui = ui.copy(catalog = checkNotNull(previous.catalog))
            Page.Workout, Page.Summary -> Unit
        }
        ui = ui.copy(page = previous.page)
        if (record != null && record.state.value.failure == null) {
            request(null) {
                record.flush()
                if (ui.page == Page.Calendar) refreshOverview()
            }
        } else if (previous.page == Page.Calendar) refreshOverview()
    }

    fun openPlanCatalog() {
        if (ui.page == Page.Calendar && calendar.editing) openCatalog(true)
    }

    private fun closePicker() {
        val page = if (pickingPlan) Page.Calendar else Page.Workout
        ui = ui.copy(catalog = Catalog(), error = null, page = page)
        if (page == Page.Calendar) refreshOverview()
    }

    fun openReplacement(blockId: String) {
        val state = recorder?.state?.value ?: return
        if (ui.page != Page.Workout || state.conflict || state.draft.blocks.none { it.id == blockId }) return
        openCatalog(CatalogMode.Replace(blockId))
    }

    fun openCatalog(picking: Boolean) = openCatalog(if (picking) CatalogMode.Add else CatalogMode.Browse)

    private fun openCatalog(mode: CatalogMode) {
        if (ui.loading) return
        clearFeedback()
        if (mode == CatalogMode.Browse && ui.page == Page.History) {
            val index = path.indexOfLast { it.page == Page.Catalog }
            if (index >= 0) {
                path.subList(index + 1, path.size).clear()
                return returnToPrevious()
            }
            path.clear()
        }
        ui = ui.copy(page = Page.Catalog, catalog = Catalog(mode))
        loadCatalog()
    }

    private fun loadCatalog() = request(::loadCatalog) {
        updateCatalog(service.catalog())
    }

    private fun updateCatalog(data: ExerciseCatalog) {
        val byId = data.exercises.associateBy { it.id }
        val selected = catalog.selected.mapNotNull { byId[it.id] }
        val mode = catalog.mode
        val changed = mode is CatalogMode.Replace && selected != catalog.selected
        ui = ui.copy(catalog = catalog.copy(data = data, selected = selected,
            mode = if (changed) mode.copy(confirming = false) else mode))
    }

    fun filter(filter: Filter) {
        ui = ui.copy(catalog = catalog.copy(filter = filter))
    }

    suspend fun saveExerciseNote(id: String, note: String?): Boolean {
        val current = recorder ?: return false
        return try {
            current.saveExerciseNote(id, note, service::setExerciseNote)
            true
        } catch (e: IOException) {
            if (e is ApiFailure && (e.status == 401 || e.status == 403)) authError(e.status)
            false
        }
    }

    fun setFavorite(id: String, isFavorite: Boolean) {
        if (ui.page != Page.Catalog || catalog.items.orEmpty().none { it.id == id }) return
        request({ setFavorite(id, isFavorite) }) {
            try {
                service.setFavorite(id, isFavorite)
            } catch (e: ApiFailure) {
                if (e.status == 404) retryAction = ::loadCatalog
                throw e
            }
            val data = catalog.data ?: return@request
            val items = data.exercises.map { if (it.id == id) it.copy(isFavorite = isFavorite) else it }
            updateCatalog(data.copy(exercises = items))
        }
    }

    fun select(item: Exercise) {
        if (!catalog.picking || ui.loading || catalog.replacement?.confirming == true) return
        val items = catalog.selected
        val selected = when {
            items.any { it.id == item.id } -> items.filterNot { it.id == item.id }
            catalog.replacement != null -> listOf(item)
            else -> items + item
        }
        ui = ui.copy(catalog = catalog.copy(selected = selected))
    }

    fun addSelected() {
        if (!catalog.picking || ui.loading || catalog.selected.isEmpty()) return
        val replacement = catalog.replacement ?: return append(catalog.selected)
        if (!replacement.confirming) replaceSelected(replacement)
    }

    fun confirmReplacement() {
        val replacement = catalog.replacement ?: return
        if (replacement.confirming) replaceSelected(replacement)
    }

    private fun replaceSelected(replacement: CatalogMode.Replace) {
        val record = recorder ?: return
        val state = record.state.value
        val block = state.draft.blocks.find { it.id == replacement.blockId }
        val choice = catalog.selected.singleOrNull() ?: return
        if (state.conflict || block == null || choice.id == block.exercise.id) return closePicker()
        if (block.hasInput && !replacement.confirming) {
            ui = ui.copy(catalog = catalog.copy(mode = replacement.copy(confirming = true)))
            return
        }
        record.edit(true) { replaceExercise(block.id, choice.copy(isFavorite = false)) }
        if (record.rest.timer.value?.blockId == block.id) record.rest.stop()
        closePicker()
    }

    // Returning from the catalog recreates the editor. Only the new blocks should enter.
    var addedExerciseIds: List<String> = emptyList()
        private set

    fun exercisesShown() { addedExerciseIds = emptyList() }

    private fun append(selection: List<Exercise>) {
        // Favorites belong to the catalog, not to workout snapshots or saved drafts.
        val items = selection.map { it.copy(isFavorite = false) }
        val draft = if (pickingPlan) {
            calendar.add(items)
            calendar.state.value.form?.draft
        } else recorder?.let { record ->
            val repeating = record.state.value.confirmed.sourceWorkout != null
            record.edit(true) { addAll(items, initialSets = if (repeating) 3 else 0) }
            record.state.value.draft
        }
        addedExerciseIds = draft?.blocks.orEmpty().takeLast(items.size).map { it.id }
        closePicker()
    }

    fun chooseCreated(item: Exercise) {
        if (!catalog.picking || catalog.replacement != null) return
        if (catalog.selected.isEmpty()) return append(listOf(item))
        val data = catalog.data ?: return
        val items = (data.exercises + item).associateBy { it.id }.values.sortedBy { it.name }
        val selected = (catalog.selected + item).associateBy { it.id }.values.toList()
        ui = ui.copy(catalog = Catalog(CatalogMode.Add, data.copy(exercises = items), Filter(query = item.name), selected), error = null)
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
            if (catalog.picking) chooseCreated(saved)
            else {
                ui = ui.copy(catalog = Catalog(filter = Filter(query = saved.name)))
                reloadAfterChange()
            }
        }
    }

    fun archive() {
        val item = catalog.form?.original ?: return
        request(null) {
            service.archive(item.id)
            ui = ui.copy(catalog = catalog.copy(form = null, duplicate = null, data = null))
            reloadAfterChange()
        }
    }

    private suspend fun reloadAfterChange() {
        retryAction = ::loadCatalog
        updateCatalog(service.catalog())
    }
}

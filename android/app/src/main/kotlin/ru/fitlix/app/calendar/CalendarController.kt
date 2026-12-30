package ru.fitlix.app.calendar

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.workouts.Draft
import java.io.IOException
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.OffsetDateTime
import java.time.YearMonth

internal enum class PlanAction { Details, Edit, Move }

internal data class CalendarState(
    val selected: LocalDate = LocalDate.now(),
    val month: CalendarMonth? = null,
    val entry: CalendarWorkout? = null,
    val action: PlanAction = PlanAction.Details,
    val details: WorkoutPlan? = null,
    val form: PlanForm? = null,
    val moveTarget: LocalDate? = null,
    val saving: Boolean = false,
    val deleting: Boolean = false,
    val conflict: Boolean = false,
    val missing: Boolean = false,
    val error: String? = null,
    val creationUnconfirmed: Boolean = false,
) {
    val locked get() = saving || conflict || missing

    // A retry can recover a plan saved before midnight under the same request ID.
    fun needsNewDate(today: LocalDate) = form != null && form.original == null &&
        !creationUnconfirmed && LocalDate.parse(form.draft.date) < today
}

internal class CalendarController(
    private val service: CalendarService,
    private val scope: CoroutineScope,
    private val onWeekPlansChanged: () -> Unit = {},
    private val authError: (Int) -> Unit,
) {
    private val mutable = MutableStateFlow(CalendarState())
    val state = mutable.asStateFlow()
    private var ui: CalendarState
        get() = mutable.value
        set(value) { mutable.value = value }
    val selected get() = ui.selected
    val editing get() = ui.form != null
    private var preferredDay = selected.dayOfMonth
    private var read: Job? = null

    fun open(date: LocalDate) {
        preferredDay = date.dayOfMonth
        loadMonth(date)
    }

    fun select(date: LocalDate) {
        if (YearMonth.from(date) != YearMonth.from(selected)) return open(date)
        preferredDay = date.dayOfMonth
        ui = ui.copy(selected = date)
    }

    fun dayChanged(previous: LocalDate, today: LocalDate) {
        if (selected == previous && !editing && ui.entry == null) select(today)
    }

    fun stepMonth(delta: Int) {
        val month = YearMonth.from(selected).plusMonths(delta.toLong())
        if (month.year in 1..9999) loadMonth(month.atDay(minOf(preferredDay, month.lengthOfMonth())))
    }

    fun refresh() {
        if (editing) return
        val entry = ui.entry
        if (entry == null) loadMonth(selected) else view(entry, ui.action)
    }

    private fun loadMonth(date: LocalDate) {
        read?.cancel()
        ui = CalendarState(date)
        read = scope.launch {
            try {
                val month = service.month(YearMonth.from(date))
                ensureActive()
                ui = ui.copy(month = month)
            } catch (e: IOException) {
                ensureActive()
                handleAuth(e)
                ui = ui.copy(error = "Не удалось загрузить календарь.")
            }
        }
    }

    fun back(): Boolean {
        if (ui.saving) return true
        if (ui.moveTarget != null) {
            ui = ui.copy(moveTarget = null)
            return true
        }
        if (!editing && ui.entry == null) return false
        read?.cancel()
        if (ui.conflict || ui.missing || ui.month == null) loadMonth(selected)
        else ui = CalendarState(selected, ui.month)
        return true
    }

    fun view(entry: CalendarWorkout, action: PlanAction = PlanAction.Details) {
        if (editing) return
        read?.cancel()
        ui = CalendarState(selected, ui.month, entry, action)
        read = scope.launch {
            try {
                val plan = service.plan(entry.id)
                ensureActive()
                if (plan.version != entry.version || plan.date != selected.toString()) throw ApiFailure(409)
                ui = ui.copy(details = plan)
                if (action != PlanAction.Details) editPlan()
            } catch (e: IOException) {
                ensureActive()
                failed(e, "Не удалось загрузить цели.")
            }
        }
    }

    fun reloadPlan() {
        val id = ui.entry?.id ?: return
        if (ui.saving) return
        ui = ui.copy(saving = true)
        scope.launch {
            try {
                val latest = service.plan(id)
                if (!editing) {
                    open(LocalDate.parse(latest.date))
                    return@launch
                }
                // A concurrent edit can move this plan to another month.
                preferredDay = LocalDate.parse(latest.date).dayOfMonth
                ui = CalendarState(LocalDate.parse(latest.date), entry = ui.entry, form = latest.edit())
            } catch (e: IOException) {
                failed(e, "Не удалось обновить план.")
            }
        }
    }

    fun create() {
        if (selected < LocalDate.now() || editing) return
        ui = ui.copy(form = PlanForm(Draft("", selected.toString(), "", emptyList())), error = null)
    }

    fun openCopy(choice: CopyChoice, source: PlanCopy) {
        read?.cancel()
        preferredDay = choice.date.dayOfMonth
        ui = CalendarState(choice.date, form = source.onDate(choice))
    }

    fun editPlan() {
        val details = ui.details ?: return
        val move = ui.action == PlanAction.Move
        ui = ui.copy(form = details.edit(), details = null, action = PlanAction.Edit)
        if (move) movePlan()
    }

    fun movePlan(date: LocalDate? = null) {
        val form = ui.form ?: return
        if (ui.locked) return
        val target = date ?: maxOf(form.earliestDate(), LocalDate.parse(form.draft.date))
        ui = ui.copy(moveTarget = target)
    }

    fun confirmMove() {
        val form = ui.form ?: return
        val target = ui.moveTarget ?: return
        if (ui.locked || !form.canMoveTo(target)) return
        ui = ui.copy(moveTarget = null)
        edit { copy(date = target.toString()) }
        if (form.original != null) save()
    }

    fun edit(change: Draft.() -> Draft) {
        val form = ui.form ?: return
        if (!ui.locked) ui = ui.copy(form = form.copy(draft = form.draft.change()), error = null,
            deleting = false, creationUnconfirmed = false)
    }

    fun add(exercises: List<Exercise>) = edit { addAll(exercises) }

    fun save() {
        val form = ui.form ?: return
        if (!form.draft.validDetails || !form.draft.validResults || ui.needsNewDate(LocalDate.now())) return
        submit(deleting = false) {
            service.savePlan(form, OffsetDateTime.now().offset.totalSeconds / 60).date
        }
    }

    fun delete() {
        val plan = ui.form?.original ?: return
        submit(deleting = true) {
            service.deletePlan(plan.id, plan.version)
            plan.date
        }
    }

    private fun submit(deleting: Boolean, change: suspend () -> String) {
        if (ui.locked) return
        val originalDate = ui.form?.original?.date?.let(LocalDate::parse)
        ui = ui.copy(saving = true, deleting = deleting, error = null)
        scope.launch {
            try {
                val date = LocalDate.parse(change())
                open(date)
                val monday = LocalDate.now().with(DayOfWeek.MONDAY)
                val week = monday..monday.plusDays(6)
                if (date in week || (originalDate != null && originalDate in week)) onWeekPlansChanged()
            } catch (e: IOException) {
                failed(e, "Не удалось подтвердить изменения. Проверьте соединение и повторите попытку.")
            }
        }
    }

    private fun failed(e: IOException, fallback: String) {
        handleAuth(e)
        val status = (e as? ApiFailure)?.status
        val message = when (status) {
            400 -> "Проверьте дату и состав плана. Если упражнение изменилось, добавьте его заново."
            403 -> "Сессия обновлена. Повторите действие."
            404 -> "План больше недоступен."
            409 -> if (ui.entry == null) "План уже сохранён с другими данными. Вернитесь в календарь."
                else "План изменён на другом устройстве. При загрузке новой версии ваши правки будут потеряны."
            else -> fallback
        }
        val creating = ui.form != null && ui.form?.original == null
        ui = ui.copy(saving = false, conflict = ui.conflict || status == 409, missing = status == 404,
            error = message, creationUnconfirmed = creating && (status == null || status >= 500))
    }

    private fun handleAuth(e: IOException) {
        if (e is ApiFailure && (e.status == 401 || e.status == 403)) authError(e.status)
    }
}

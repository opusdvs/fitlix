package ru.fitlix.app.calendar

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.workouts.Draft
import java.time.OffsetDateTime
import java.io.IOException
import java.time.LocalDate
import java.time.YearMonth

internal data class CalendarState(
    val selected: LocalDate = LocalDate.now(),
    val month: CalendarMonth? = null,
    val form: PlanForm? = null,
    val saving: Boolean = false,
    val error: String? = null,
)

internal class CalendarController(
    private val service: CalendarService,
    private val scope: CoroutineScope,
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

    fun stepMonth(delta: Int) {
        val month = YearMonth.from(selected).plusMonths(delta.toLong())
        if (month.year in 1..9999) loadMonth(month.atDay(minOf(preferredDay, month.lengthOfMonth())))
    }

    fun refresh() {
        if (!editing) loadMonth(selected)
    }

    fun create() {
        if (selected <= LocalDate.now() || editing) return
        ui = ui.copy(form = PlanForm(Draft("", selected.toString(), "", emptyList())), error = null)
    }

    fun edit(change: Draft.() -> Draft) {
        val form = ui.form ?: return
        if (!ui.saving) ui = ui.copy(form = form.copy(draft = form.draft.change()), error = null)
    }

    fun add(item: Exercise) = edit { add(item) }

    fun back(): Boolean {
        if (!editing) return false
        if (!ui.saving) ui = ui.copy(form = null, error = null)
        return true
    }

    fun save() {
        val form = ui.form ?: return
        if (ui.saving || !form.draft.validDetails || !form.draft.validResults) return
        ui = ui.copy(saving = true, error = null)
        scope.launch {
            try {
                val saved = service.savePlan(form, OffsetDateTime.now().offset.totalSeconds / 60)
                open(LocalDate.parse(saved.date))
            } catch (e: IOException) {
                handleAuth(e)
                ui = ui.copy(saving = false, error = "Не удалось сохранить план.")
            }
        }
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

    private fun handleAuth(e: IOException) {
        if (e is ApiFailure && (e.status == 401 || e.status == 403)) authError(e.status)
    }
}

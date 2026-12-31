package ru.fitlix.app.workouts

import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.ExerciseCatalog
import ru.fitlix.app.exercises.Filter
import ru.fitlix.app.home.*
import ru.fitlix.app.calendar.*
import java.time.YearMonth
import java.time.LocalDate
import java.io.IOException

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class DiaryFlowTest {
    @Test fun changingAnExerciseNoteKeepsPendingInputAndUpdatesEveryOccurrence() = runTest {
        val server = RecoveryService()
        val run = Exercise("33", "Бег", "cardio", false)
        val squat = Exercise("1", "Приседания", "strength", false, "legs", note = "Стойка 5")
        val workout = server.first.copy(notes = "Зал", exercises = listOf(
            Block("a", run, emptyList(), Cardio(10, null)),
            Block("b", squat, emptyList()),
            Block("c", run, emptyList(), Cardio(null, null)),
        ))
        server.remote = workout
        val diary = Diary(object : DiaryService by server {
            override suspend fun setExerciseNote(id: String, note: String?) {
                assertEquals(run.id, id)
                assertEquals("Уклон 2%", note)
            }
        }, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        val recorder = checkNotNull(diary.recorder)
        recorder.edit { copy(notes = "Зал утром") }
        assertTrue(diary.saveExerciseNote(run.id, "Уклон 2%"))
        val current = recorder.state.value
        assertEquals(listOf("Уклон 2%", "Стойка 5", "Уклон 2%"), current.draft.blocks.map { it.exercise.note })
        assertEquals("Зал утром", current.draft.notes)
        assertEquals("Зал", current.confirmed.notes)
        assertEquals(workout.version, current.confirmed.version)
        assertFalse(current.resultsChanged)
        assertTrue(current.detailsChanged)
    }

    @Test fun replacementKeepsNeighborsAndDiscardsOnlyConfirmedResults() = runTest {
        val bench = Exercise("1", "Жим штанги лёжа", "strength", false, "chest")
        val dumbbells = Exercise("2", "Жим гантелей лёжа", "strength", false, "chest")
        val run = Exercise("3", "Бег", "cardio", false)
        val original = listOf(
            Block("a", bench, listOf(Lift("warmup", 40000, 12, true))),
            Block("b", bench, listOf(Lift("first", 80000, 10, true), Lift("draft", 75000, 8))),
            Block("c", run, emptyList(), Cardio(20, 3200)),
        )
        val server = RecoveryService().apply { remote = first.copy(exercises = original) }
        val diary = Diary(object : DiaryService by server {
            override suspend fun catalog() = ExerciseCatalog(listOf(bench, dumbbells, run))
        }, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        val recorder = checkNotNull(diary.recorder)
        recorder.toggleExercise("a")
        fun choose() {
            diary.openReplacement("b")
            testScheduler.runCurrent()
            diary.select(run)
            diary.filter(Filter(query = "гантел"))
            diary.select(dumbbells)
            assertEquals(listOf(dumbbells), diary.state.value.catalog.selected)
            diary.addSelected()
            assertTrue(diary.state.value.catalog.replacement?.confirming == true)
        }
        choose()
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        assertEquals(original, recorder.state.value.draft.blocks.map { it.result() })
        assertTrue(server.requests.none { it.startsWith("PUT") })
        choose()
        diary.confirmReplacement()
        diary.confirmReplacement()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        val blocks = server.remote!!.exercises
        assertEquals(listOf(bench, dumbbells, run), blocks.map { it.exercise })
        assertEquals(original.first(), blocks.first())
        assertEquals(original.last(), blocks.last())
        assertEquals(setOf("a"), recorder.state.value.folded)
        assertNotEquals("b", blocks[1].id)
        val blank = blocks[1].sets.single()
        assertEquals(Lift(blank.id, null, null), blank)
        assertEquals(listOf("PUT 1"), server.requests.filter { it.startsWith("PUT") })
    }

    @Test fun reopeningTheSameWorkoutPreservesTheRestDeadline() = runTest {
        val bench = Exercise("1", "Жим", "strength", false, "chest")
        val service = RecoveryService().apply {
            remote = first.copy(exercises = listOf(Block("a", bench, listOf(Lift("set", null, 10)))))
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        val recorder = checkNotNull(diary.recorder)
        recorder.rest.configure(RestSettings(enabled = true))
        recorder.mark("a", "set", true, 1000)
        testScheduler.runCurrent()
        diary.home()
        testScheduler.runCurrent()
        diary.resume()
        testScheduler.runCurrent()
        assertEquals(61_000L, diary.recorder!!.rest.timer.value?.endsAt)
        diary.home()
        testScheduler.runCurrent()
        service.remote = service.remote!!.copy(id = "another")
        diary.resume()
        testScheduler.runCurrent()
        assertNull(diary.recorder!!.rest.timer.value)
    }

    @Test fun confirmSelectionAppendsInOrderWithOneSaveAcrossFilters() = runTest {
        val squat = Exercise("1", "Приседания", "strength", false, "legs", true)
        val bench = Exercise("2", "Жим штанги лёжа", "strength", false, "chest")
        val run = Exercise("3", "Бег", "cardio", false)
        val server = RecoveryService().apply {
            remote = first.copy(exercises = listOf(Block("existing", run, emptyList(), Cardio(5, null))))
        }
        val diary = Diary(object : DiaryService by server {
            override suspend fun catalog() = ExerciseCatalog(listOf(run, bench, squat))
        }, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        diary.openCatalog(true)
        testScheduler.runCurrent()
        diary.filter(Filter(type = "strength", group = "legs"))
        diary.select(squat)
        diary.filter(Filter(query = "жим"))
        diary.select(bench)
        diary.filter(Filter(type = "cardio"))
        diary.select(run)
        diary.select(bench)
        assertEquals(listOf(squat, run), diary.state.value.catalog.selected)
        assertEquals(1, diary.recorder!!.state.value.draft.blocks.size)
        diary.addSelected()
        diary.addSelected()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        val blocks = server.remote!!.exercises
        assertEquals(listOf(run, squat, run), blocks.map { it.exercise })
        assertEquals(3, blocks.map { it.id }.distinct().size)
        assertEquals(5, blocks.first().cardio?.durationMinutes)
        assertNull(blocks.last().cardio?.durationMinutes)
        assertEquals(listOf("PUT 1"), server.requests.filter { it.startsWith("PUT") })
    }

    @Test fun dismissingMoveKeepsTheMissedPlanOpenThroughTheExercisePicker() = runTest {
        val past = LocalDate.now().minusMonths(1)
        val diary = Diary(object : DiaryService by RecoveryService() {
            override suspend fun plan(id: String) = WorkoutPlan(id, 3, "Пропущено", past.toString(), "", emptyList())
            override suspend fun catalog() = ExerciseCatalog(emptyList())
        }, backgroundScope) { fail() }
        diary.openCalendar(past)
        testScheduler.runCurrent()
        diary.calendar.view(CalendarWorkout("35", "planned", 3, "Пропущено"), PlanAction.Move)
        testScheduler.runCurrent()
        val target = LocalDate.now().plusMonths(2)
        assertEquals(LocalDate.now().plusDays(1), diary.calendar.state.value.moveTarget)
        diary.calendar.movePlan(target)
        diary.refresh()
        testScheduler.runCurrent()
        assertEquals(target, diary.calendar.state.value.moveTarget)
        diary.back()
        diary.openPlanCatalog()
        testScheduler.runCurrent()
        assertEquals(Page.Catalog, diary.state.value.page)
        diary.back()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertNull(diary.calendar.state.value.moveTarget)
        assertEquals(past.toString(), diary.calendar.state.value.form?.draft?.date)
    }

    @Test fun collapsingAResumedWorkoutReturnsToTheSelectedCalendarDay() = runTest {
        val date = LocalDate.now().plusMonths(1)
        val server = RecoveryService().apply { remote = first }
        val diary = Diary(server, backgroundScope) { fail() }
        diary.openCalendar(date)
        testScheduler.runCurrent()
        diary.resume()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        diary.collapse()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(date, diary.calendar.selected)
        assertTrue(diary.state.value.running)
    }

    @Test fun calendarTracksRemoteStartsAndFinishesAndKeepsTheSelectedDayAfterResume() = runTest {
        val date = LocalDate.now().minusMonths(2)
        val server = RecoveryService().apply { remote = null }
        val diary = Diary(server, backgroundScope) { fail() }
        diary.home()
        testScheduler.runCurrent()
        server.remote = server.first
        diary.openCalendar(date)
        testScheduler.runCurrent()
        assertTrue(diary.state.value.running)
        diary.start()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        diary.back()
        testScheduler.runCurrent()
        server.remote = null
        diary.refresh()
        testScheduler.runCurrent()
        assertFalse(diary.state.value.running)
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(date, diary.calendar.selected)

        server.remote = server.first.copy(id = "8")
        diary.refresh()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.running)
        assertEquals("8", diary.state.value.overview?.activeWorkout?.id)
        assertEquals(date, diary.calendar.selected)
        server.remote = null
        diary.resume()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(date, diary.calendar.selected)
        assertFalse(diary.state.value.running)
    }

    @Test fun calendarRefreshKeepsWorkoutDraftAndOpenPlanWhenTheServerNoLongerHasTheWorkout() = runTest {
        val date = LocalDate.now().plusMonths(1)
        val server = RecoveryService()
        val disk = MemoryDrafts()
        val diary = Diary(server, backgroundScope, disk) { fail() }
        diary.openCalendar(date)
        testScheduler.runCurrent()
        diary.resume()
        testScheduler.runCurrent()
        server.offline = true
        diary.recorder!!.edit { copy(notes = "С телефона") }
        diary.back()
        testScheduler.runCurrent()
        server.offline = false
        server.remote = null
        diary.calendar.create()
        diary.calendar.edit { copy(name = "На будущее") }
        diary.refresh()
        testScheduler.runCurrent()
        assertNull(diary.state.value.overview?.activeWorkout)
        assertTrue(diary.state.value.running)
        assertEquals("С телефона", disk.read()?.draft?.notes)
        assertEquals("На будущее", diary.calendar.state.value.form?.draft?.name)
        assertEquals(date, diary.calendar.selected)
    }

    @Test fun foregroundOverviewCannotReplaceTheRetryForABackdatedStart() = runTest {
        val past = LocalDate.now().minusMonths(2)
        val server = RecoveryService().apply { remote = null }
        val diary = Diary(object : DiaryService by server {
            override suspend fun startDate(date: LocalDate, offset: Int): Workout {
                if (server.offline) throw IOException()
                return server.first.copy(date = date.toString()).also { server.remote = it }
            }
        }, backgroundScope) { fail() }
        diary.openCalendar(past)
        testScheduler.runCurrent()
        server.offline = true
        diary.startDate(past)
        testScheduler.runCurrent()
        server.offline = false
        diary.refresh()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.canRetry)
        diary.retry()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        assertEquals(past.toString(), server.remote?.date)
    }

    @Test fun leavingStartedPlanDetailsReopensTheDayAndCancelRestoresOriginalDate() = runTest {
        val past = LocalDate.now().minusMonths(1)
        val server = RecoveryService().apply { remote = null }
        val service = object : DiaryService by server {
            override suspend fun plan(id: String): WorkoutPlan {
                check(server.remote == null)
                return WorkoutPlan(id, 3, "Пропущено", past.toString(), "", emptyList())
            }
            override suspend fun start(planId: String?, version: Int?, offset: Int): Workout {
                assertEquals("35", planId)
                assertEquals(3, version)
                return server.first.copy(sourcePlan = Plan("Пропущено", past.toString())).also { server.remote = it }
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.openCalendar(past)
        testScheduler.runCurrent()
        diary.calendar.view(CalendarWorkout("35", "planned", 3, "Пропущено"))
        testScheduler.runCurrent()
        diary.startPlan("35", 3)
        testScheduler.runCurrent()
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertNull(diary.calendar.state.value.entry)
        assertEquals(past, diary.calendar.selected)
        diary.resume()
        testScheduler.runCurrent()
        diary.end(cancel = true)
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(past, diary.calendar.selected)
        assertNull(diary.recorder)
    }

    @Test fun historyKeepsCatalogFiltersAndBackRestoresUnsavedPersonalEdits() = runTest {
        val exercise = Exercise("12", "Бег", "cardio", true)
        val diary = Diary(object : DiaryService by RecoveryService() {
            override suspend fun catalog() = ExerciseCatalog(listOf(exercise))
            override suspend fun history(id: String, countOnly: Boolean) = ExerciseHistory(exercise, 0)
        }, backgroundScope) { fail() }
        diary.openCatalog(false)
        testScheduler.runCurrent()
        val filter = ru.fitlix.app.exercises.Filter(query = "Бе", personal = true)
        diary.filter(filter)
        val form = ru.fitlix.app.exercises.ExerciseForm(exercise, "Бег по парку", true, null)
        diary.edit(form)
        diary.openHistory("12")
        testScheduler.runCurrent()
        diary.back()
        assertEquals(form, diary.state.value.catalog.form)
        diary.back()
        diary.openHistory("12")
        testScheduler.runCurrent()
        diary.openCatalog(false)
        testScheduler.runCurrent()
        assertEquals(Page.Catalog, diary.state.value.page)
        assertEquals(filter, diary.state.value.catalog.filter)
        diary.back()
        assertEquals(Page.Home, diary.state.value.page)
    }

    @Test fun historyBackRestoresTheSelectedRecordAndItsUpdatedCalendarDate() = runTest {
        val date = LocalDate.now().minusMonths(2)
        val moved = date.minusMonths(1)
        val other = date.plusDays(2)
        val exercise = Exercise("12", "Бег", "cardio", false)
        val service = object : DiaryService by RecoveryService() {
            override suspend fun history(id: String, countOnly: Boolean) = ExerciseHistory(exercise, 2)
            override suspend fun summary(id: String) = Summary(
                id, "Утро", (if (id == "13") moved else other).toString(), "",
                listOf(ResultBlock("Бег", 1, exerciseId = "12", cardio = Cardio(25, null))), false,
            )
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.openCalendar(date)
        diary.openRecord("13", date.toString())
        testScheduler.runCurrent()
        diary.openHistory("12")
        testScheduler.runCurrent()
        diary.openRecord("11", other.toString())
        testScheduler.runCurrent()
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.History, diary.state.value.page)
        assertEquals("12", diary.progress.history.value.id)
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.Record, diary.state.value.page)
        assertEquals("13", diary.progress.record.value.id)
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(moved, diary.calendar.selected)
    }

    @Test fun repeatAddsThreeDistinctBlankSetsAndSavesWithoutStartingAgain() = runTest {
        val server = RecoveryService().apply {
            remote = first.copy(sourceWorkout = SourceWorkout("8", 3, "2026-12-15"))
        }
        val lift = Exercise("9", "Приседания", "strength", false, "legs")
        val diary = Diary(object : DiaryService by server {
            override suspend fun catalog() = ExerciseCatalog(listOf(lift))
        }, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        diary.openCatalog(true)
        testScheduler.runCurrent()
        diary.select(lift)
        diary.addSelected()
        testScheduler.runCurrent()
        val sets = server.remote!!.exercises.single().sets
        assertEquals(3, sets.map { it.id }.distinct().size)
        assertTrue(sets.all { !it.completed && it.reps == null && it.weightGrams == null })
        assertEquals("2026-12-15", diary.recorder!!.state.value.confirmed.sourceWorkout?.date)
    }

    @Test fun planPickerKeepsPlanEditsSeparateFromAnActiveWorkout() = runTest {
        val service = RecoveryService()
        val squat = Exercise("1", "Приседания", "strength", false, "legs", true)
        val run = Exercise("6", "Бег", "cardio", false)
        val diary = Diary(object : DiaryService by service {
            override suspend fun catalog() = ExerciseCatalog(listOf(run, squat))
        }, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        diary.back()
        testScheduler.runCurrent()
        diary.openCalendar(LocalDate.now().plusDays(2))
        testScheduler.runCurrent()
        diary.calendar.create()
        diary.calendar.edit { copy(name = "На будущее") }
        diary.openPlanCatalog()
        testScheduler.runCurrent()
        diary.select(squat)
        diary.select(run)
        diary.back()
        assertTrue(diary.calendar.editing)
        assertTrue(diary.calendar.state.value.form!!.draft.blocks.isEmpty())
        diary.openPlanCatalog()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.catalog.selected.isEmpty())
        diary.select(squat)
        diary.filter(Filter(type = "cardio"))
        diary.select(run)
        diary.addSelected()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        val draft = diary.calendar.state.value.form!!.draft
        assertEquals("На будущее", draft.name)
        assertEquals(listOf(squat, run), draft.blocks.map { it.exercise })
        assertTrue(service.remote!!.exercises.isEmpty())
    }

    @Test fun backdatedWorkoutReturnsToItsCalendarDayAndResumesWithoutStartingAgain() = runTest {
        val past = LocalDate.now().minusMonths(2)
        val server = RecoveryService().apply { remote = null }
        val service = object : DiaryService by server {
            override suspend fun startDate(date: LocalDate, offset: Int): Workout {
                assertNull(server.remote)
                assertEquals(past, date)
                return server.first.copy(date = date.toString()).also { server.remote = it }
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.openCalendar(past)
        diary.startDate(past)
        testScheduler.runCurrent()
        assertEquals(past.toString(), diary.recorder!!.state.value.draft.date)
        diary.recorder!!.edit { copy(notes = "Задним числом") }
        diary.back()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        assertEquals(past, diary.calendar.selected)
        assertEquals("Задним числом", server.remote?.notes)
        diary.startDate(past)
        testScheduler.runCurrent()
        assertEquals("Задним числом", diary.recorder!!.state.value.draft.notes)
        diary.home()
        testScheduler.runCurrent()
        assertEquals(Page.Home, diary.state.value.page)
        assertEquals(server.first.id, diary.state.value.overview?.activeWorkout?.id)
    }

    @Test fun serverConflictOffersContinueWithoutRetryingTheStart() = runTest {
        val existing = RecoveryService()
        val service = object : DiaryService by existing {
            override suspend fun repeat(id: String, version: Int, offset: Int): Workout {
                throw ru.fitlix.app.identity.ApiFailure(409, conflict = """{"code":"workout_active"}""")
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.askRepeat("8", 3, "Приседания", "2026-12-15")
        diary.confirmRepeat()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.startIssue?.active == true)
        assertTrue(diary.state.value.running)
        assertEquals(existing.first.id, diary.state.value.overview?.activeWorkout?.id)
        assertFalse(diary.state.value.canRetry)
        assertNull(diary.state.value.repeat)
        diary.resume()
        testScheduler.runCurrent()
        assertEquals(existing.first, diary.recorder!!.state.value.confirmed)
    }

    @Test fun repeatWithUnsentEditsOffersToContinueTheOriginalInsteadOfStartingAnother() = runTest {
        val service = RecoveryService()
        val diary = Diary(service, backgroundScope, MemoryDrafts()) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        service.offline = true
        diary.recorder!!.edit { copy(notes = "На телефоне") }
        diary.back()
        testScheduler.runCurrent()
        diary.askRepeat("8", 3, "Приседания", "2026-12-15")
        diary.confirmRepeat()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.startIssue?.active == true)
        assertFalse(diary.state.value.canRetry)
        assertEquals(Page.Home, diary.state.value.page)
        diary.resume()
        testScheduler.runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        assertEquals("На телефоне", diary.recorder!!.state.value.draft.notes)
    }

    @Test fun repeatRequiresConfirmationAndRetriesTheSameSourceAfterALostResponse() = runTest {
        val existing = RecoveryService().first.copy(
            sourceWorkout = SourceWorkout("8", 3, "2026-12-15"), notes = "Уже введено",
        )
        var requests = 0
        val service = object : DiaryService by RecoveryService() {
            override suspend fun repeat(id: String, version: Int, offset: Int): Workout {
                assertEquals("8", id)
                assertEquals(3, version)
                if (++requests == 1) throw IOException()
                return existing
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.askRepeat("8", 3, "Грудь и кардио", "2026-12-15")
        diary.back()
        testScheduler.runCurrent()
        assertEquals(0, requests)
        diary.askRepeat("8", 3, "Грудь и кардио", "2026-12-15")
        diary.confirmRepeat()
        diary.confirmRepeat()
        testScheduler.runCurrent()
        assertTrue(diary.state.value.canRetry)
        assertEquals(1, requests)
        diary.retry()
        testScheduler.runCurrent()
        assertEquals(2, requests)
        assertEquals(Page.Workout, diary.state.value.page)
        assertEquals("Уже введено", diary.recorder!!.state.value.draft.notes)
        assertEquals("2026-12-15", diary.recorder!!.state.value.confirmed.sourceWorkout?.date)
    }

    @Test fun todaysSavedPlanRemainsAvailableIfTheNextHomeRefreshFails() = runTest {
        val today = LocalDate.now()
        val service = object : DiaryService by RecoveryService() {
            var offline = false
            var plan: WorkoutPlan? = null
            override suspend fun savePlan(form: PlanForm, offset: Int) =
                WorkoutPlan("15", 1, form.draft.name, form.draft.date, "", emptyList()).also { plan = it }
            override suspend fun month(month: YearMonth): CalendarMonth {
                val items = listOfNotNull(plan?.let { CalendarWorkout(it.id, "planned", it.version, it.name) })
                val days = if (items.isEmpty()) emptyList() else listOf(CalendarDay(today.toString(), 0, 1, items))
                return CalendarMonth(month.toString(), 0, items.size, days)
            }
            override suspend fun overview(date: LocalDate): Overview {
                if (offline) throw IOException()
                val plans = listOfNotNull(plan?.let { Entry(it.id, it.version, it.name, emptyList()) })
                val days = if (plans.isEmpty()) emptyList() else listOf(Day(today.toString(), 0, 1))
                return Overview(date.toString(), Week(0, plans.size, days), plans, null, null)
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.openCalendar(today)
        testScheduler.runCurrent()
        diary.calendar.create()
        diary.calendar.edit { copy(name = "Вечерняя прогулка") }
        diary.calendar.save()
        testScheduler.runCurrent()
        assertEquals(Page.Calendar, diary.state.value.page)
        val saved = diary.calendar.state.value.month!!.days.single().workouts.single()
        assertEquals("planned", saved.status)
        service.offline = true
        diary.home()
        testScheduler.runCurrent()
        val home = diary.state.value
        assertTrue(home.canRetry)
        assertEquals(listOf("Вечерняя прогулка"), home.overview!!.plans.map { it.name })
        assertEquals(1, home.overview.week.plannedCount)
        assertFalse(home.running)
    }

    @Test fun startFromPlanAndCancelLeavesPlanAvailable() = runTest {
        val today = LocalDate.now().toString()
        val plan = Entry("15", 2, "Зал", emptyList())
        val service = object : DiaryService by RecoveryService() {
            var started = false
            override suspend fun overview(date: LocalDate) = Overview(today, Week(0, 1, emptyList()), listOf(plan), null, null)
            override suspend fun month(month: YearMonth): CalendarMonth {
                val count = if (started) 0 else 1
                val item = CalendarWorkout("15", "planned", 3, "Зал")
                val days = if (started) emptyList() else listOf(CalendarDay(today, 0, count, listOf(item)))
                return CalendarMonth(month.toString(), 0, count, days)
            }
            override suspend fun start(planId: String?, version: Int?, offset: Int): Workout {
                assertEquals("15", planId)
                assertEquals(2, version)
                assertFalse(started)
                started = true
                return Workout("15", 3, "Зал", today, "", today+"T10:00:00Z", emptyList(), Plan("Зал", today))
            }
            override suspend fun cancel(workout: Workout) {
                assertEquals(3, workout.version)
                started = false
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.home()
        testScheduler.runCurrent()
        diary.start(plan)
        diary.start(plan)
        testScheduler.runCurrent()
        assertTrue(service.started)
        assertEquals(Page.Workout, diary.state.value.page)
        diary.end(cancel = true)
        testScheduler.runCurrent()
        assertFalse(service.started)
        assertEquals(Page.Calendar, diary.state.value.page)
        assertNull(diary.recorder)
        assertEquals(LocalDate.now(), diary.calendar.selected)
        assertEquals(1, diary.calendar.state.value.month?.plannedCount)
    }
}

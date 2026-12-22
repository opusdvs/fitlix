package ru.fitlix.app.workouts

import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.home.*
import java.time.LocalDate
import java.io.IOException

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class DiaryFlowTest {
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

    @Test fun startFromPlanAndCancelLeavesPlanAvailable() = runTest {
        val today = LocalDate.now().toString()
        val plan = Entry("15", 2, "Зал", emptyList())
        val service = object : DiaryService {
            var started = false
            override suspend fun overview(date: LocalDate) = Overview(today, Week(0, 1, emptyList()), listOf(plan), null, null)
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
            override suspend fun summary(id: String): Summary = error("unexpected")
            override suspend fun complete(workout: Workout): Unit = error("unexpected")
            override suspend fun update(workout: Workout, details: Boolean): Workout = error("unexpected")
            override suspend fun active(): Workout? = error("unexpected")
            override suspend fun startDate(date: LocalDate, offset: Int): Workout = error("unexpected")
            override suspend fun repeat(id: String, version: Int, offset: Int): Workout = error("unexpected")
            override suspend fun catalog(): List<Exercise> = error("unexpected")
            override suspend fun saveExercise(id: String?, name: String, group: String?): Exercise = error("unexpected")
            override suspend fun archive(id: String): Unit = error("unexpected")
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
        assertEquals(Page.Home, diary.state.value.page)
        assertNull(diary.recorder)
        assertEquals(plan, diary.state.value.overview!!.plans.single())
    }
}

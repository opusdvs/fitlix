package ru.fitlix.app.workouts

import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.home.*
import java.time.LocalDate

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class DiaryFlowTest {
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

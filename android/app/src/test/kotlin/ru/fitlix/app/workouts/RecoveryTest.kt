package ru.fitlix.app.workouts

import java.io.IOException
import ru.fitlix.app.calendar.*
import java.time.YearMonth
import java.time.LocalDate
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.*
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.ExerciseCatalog
import ru.fitlix.app.home.*

internal class RecoveryService : DiaryService {
    val first = Workout("7", 1, "", "2026-12-22", "", "2026-12-22T11:00:00Z", emptyList())
    var remote: Workout? = first
    var offline = false
    val requests = mutableListOf<String>()
    override suspend fun overview(date: LocalDate) = Overview(date.toString(), Week(0, 0, emptyList()), emptyList(),
        remote?.let { Entry(it.id, it.version, it.name, emptyList(), it.date) }, null)
    override suspend fun active(): Workout? {
        requests.add("GET")
        if (offline) throw IOException()
        return remote
    }
    override suspend fun update(workout: Workout, details: Boolean): Workout {
        requests.add("PUT ${workout.version}")
        if (offline) throw IOException()
        check(workout.version == remote?.version)
        return workout.copy(version = workout.version + 1).also { remote = it }
    }
    override suspend fun cancel(workout: Workout) {
        val latest = checkNotNull(remote)
        if (latest.version != workout.version) throw ru.fitlix.app.identity.ApiFailure(409,
            conflict = """{"code":"workout_conflict","workout":${kotlinx.serialization.json.Json.encodeToString(latest)}}""")
        remote = null
    }
    override suspend fun complete(workout: Workout) { remote = null }
    override suspend fun start(planId: String?, version: Int?, offset: Int): Workout = error("unexpected")
    override suspend fun summary(id: String): Summary = error("unexpected")
    override suspend fun startDate(date: LocalDate, offset: Int): Workout = error("unexpected")
    override suspend fun repeat(id: String, version: Int, offset: Int): Workout = error("unexpected")
    override suspend fun catalog(): ExerciseCatalog = error("unexpected")
    override suspend fun saveExercise(id: String?, name: String, group: String?): Exercise = error("unexpected")
    override suspend fun month(month: YearMonth) = CalendarMonth(month.toString(), 0, 0, emptyList())
    override suspend fun plan(id: String): WorkoutPlan = error("unexpected")
    override suspend fun planCopy(id: String): PlanCopy = error("unexpected")
    override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan = error("unexpected")
    override suspend fun deletePlan(id: String, version: Int): Unit = error("unexpected")
    override suspend fun editSummary(summary: Summary, offset: Int): Summary = error("unexpected")
    override suspend fun deleteSummary(id: String, version: Int): Unit = error("unexpected")
    override suspend fun history(id: String, countOnly: Boolean): ExerciseHistory = error("unexpected")
    override suspend fun setFavorite(id: String, isFavorite: Boolean): Unit = error("unexpected")
    override suspend fun setExerciseNote(id: String, note: String?): Unit = error("unexpected")
    override suspend fun archive(id: String): Unit = error("unexpected")
}

@OptIn(ExperimentalCoroutinesApi::class)
class RecoveryTest {
    private val service = RecoveryService()
    private val disk = MemoryDrafts()
    private val saved = DraftSnapshot(service.first, service.first.draft().copy(notes = "Зал"), null, false, false)

    @Test fun failedReadCannotBeMistakenForAnEmptyDraft() = runTest {
        disk.write(saved)
        var unavailable = true
        val store = object : WorkoutDraftStore by disk {
            override suspend fun read() = if (unavailable) throw IOException() else disk.read()
        }
        val diary = Diary(service, backgroundScope, store) { fail() }
        diary.home()
        runCurrent()
        assertTrue(diary.hasDraft)
        diary.resume()
        runCurrent()
        assertNull(diary.recorder)
        assertEquals(saved, disk.read())
        unavailable = false
        diary.retry()
        runCurrent()
        assertEquals("Зал", diary.recorder!!.state.value.draft.notes)
    }

    @Test fun rejectedCancellationShowsTheChangeAndRequiresAnotherConfirmation() = runTest {
        val diary = Diary(service, backgroundScope, disk) { fail() }
        diary.resume()
        runCurrent()
        service.remote = service.first.copy(version = 2, name = "В браузере")
        diary.end(cancel = true)
        runCurrent()
        val recorder = checkNotNull(diary.recorder)
        assertTrue(recorder.state.value.conflict)
        assertEquals("", recorder.state.value.draft.name)
        assertEquals("В браузере", recorder.state.value.confirmed.name)
        recorder.resolve(usePhone = false)
        runCurrent()
        assertNotNull(service.remote)
        diary.end(cancel = true)
        runCurrent()
        assertNull(service.remote)
    }

    @Test fun backWhileOfflineAllowsContinuedEditingWithoutBlindUpload() = runTest {
        val diary = Diary(service, backgroundScope, disk) { fail() }
        diary.resume()
        runCurrent()
        service.offline = true
        diary.recorder!!.edit { copy(notes = "До") }
        diary.back()
        runCurrent()
        assertEquals("До", disk.read()?.draft?.notes)
        diary.resume()
        runCurrent()
        assertEquals(Page.Workout, diary.state.value.page)
        diary.recorder!!.edit { copy(notes = "После") }
        advanceTimeBy(800)
        assertEquals("После", disk.read()?.draft?.notes)
        assertEquals(listOf("GET", "PUT 1", "GET"), service.requests)
        service.offline = false
        diary.recorder!!.retry()
        runCurrent()
        assertEquals("После", service.remote?.notes)
        assertNull(disk.read())
    }

    @Test fun acceptingServerDataAndCancellationBothClearTheDraft() = runTest {
        service.remote = service.first.copy(version = 3, notes = "Браузер")
        disk.write(saved)
        val diary = Diary(service, backgroundScope, disk) { fail() }
        diary.home()
        runCurrent()
        diary.resume()
        runCurrent()
        val record = checkNotNull(diary.recorder)
        record.resolve(usePhone = false)
        runCurrent()
        assertEquals("Браузер", record.state.value.draft.notes)
        assertNull(disk.read())
        record.edit { copy(notes = "Удалить") }
        diary.end(cancel = true)
        runCurrent()
        assertNull(disk.read())
        assertNull(service.remote)
        assertEquals(listOf("GET"), service.requests)
    }

    @Test fun failedCheckRetainsDraftUntilServerConfirmsClosureOrReplacement() = runTest {
        for (next in listOf(null, service.first.copy(id = "9"))) {
            disk.write(saved)
            service.remote = service.first
            val diary = Diary(service, backgroundScope, disk) { fail() }
            diary.home()
            runCurrent()
            service.offline = true
            diary.resume()
            runCurrent()
            assertEquals(saved, disk.read())
            service.offline = false
            service.remote = next
            diary.retry()
            runCurrent()
            assertNull(disk.read())
            assertNotNull(diary.state.value.notice)
            assertNull(diary.recorder)
            assertFalse(diary.hasDraft)
            assertEquals(Page.Home, diary.state.value.page)
        }
    }

    @Test fun forbiddenDraftRequiresExplicitRetryEvenAfterRestart() = runTest {
        disk.write(saved.copy(forbidden = true))
        val diary = Diary(service, backgroundScope, disk) { fail() }
        diary.home()
        runCurrent()
        diary.resume()
        runCurrent()
        assertEquals(listOf("GET"), service.requests)
        diary.recorder!!.retry()
        runCurrent()
        assertEquals(listOf("GET", "GET", "PUT 1"), service.requests)
        assertNull(disk.read())
    }

    @Test fun noUploadUntilContinueThenReadBeforeWriting() = runTest {
        disk.write(saved)
        val diary = Diary(service, backgroundScope, disk) { fail() }
        diary.home()
        runCurrent()
        assertTrue(diary.hasDraft)
        assertEquals(Page.Home, diary.state.value.page)
        assertTrue(service.requests.isEmpty())
        diary.resume()
        runCurrent()
        assertEquals(listOf("GET", "PUT 1"), service.requests)
        assertEquals("Зал", service.remote?.notes)
        assertTrue(diary.recorder!!.state.value.restored)
        assertNull(disk.read())
    }
}

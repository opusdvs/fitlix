package ru.fitlix.app.workouts

import kotlinx.coroutines.*
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.identity.ApiFailure
import java.io.IOException
import java.time.LocalDate

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class ProgressFlowTest {
    private val exercise = Exercise("1", "Жим", "strength", false, "chest")
    private val initial = Summary("7", "Зал", "2024-12-18", "", listOf(
        ResultBlock("Жим", 2, sets = listOf(ResultSet(3, 60000, 8)), exerciseId = "1"),
        ResultBlock("Бег", 5, cardio = Cardio(20, 3000), exerciseId = "2"),
    ), false, version = 4)

    private open inner class Server : ProgressService {
        var current = initial
        override suspend fun summary(id: String): Summary = current
        override suspend fun editSummary(summary: Summary, offset: Int): Summary = error("unexpected edit")
        override suspend fun deleteSummary(id: String, version: Int): Unit = error("unexpected delete")
        override suspend fun history(id: String, countOnly: Boolean): ExerciseHistory = error("unexpected history")
    }

    @Test fun historyKeepsItsOwnExerciseWhileOpeningAndRefreshingTheSourceRecord() = runTest {
        val server = object : Server() {
            override suspend fun history(id: String, countOnly: Boolean) = ExerciseHistory(exercise, 1,
                if (countOnly) emptyList() else listOf(HistoryWorkout("7", current.date, current.name,
                    listOf(current.exercises.first().result()))))
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openHistory("1")
        testScheduler.runCurrent()
        val source = controller.history.value.data!!.workouts.single()
        controller.openRecord(source.id, source.date)
        testScheduler.runCurrent()
        assertEquals(initial, controller.record.value.summary)
        server.current = initial.copy(date = "2024-12-17", version = 5)
        controller.refresh()
        controller.countHistory("1")
        testScheduler.runCurrent()
        assertEquals("2024-12-17", controller.recordDate)
        assertEquals("2024-12-17", controller.history.value.data!!.workouts.single().date)
        assertEquals(1, controller.count.value.data?.workoutCount)
    }

    @Test fun lostSaveReplyIsConfirmedByNextVersionAndMatchingInputsOnly() = runTest {
        val server = object : Server() {
            var edits = 0
            override suspend fun editSummary(summary: Summary, offset: Int): Summary {
                edits++
                assertEquals(4, summary.version)
                current = summary.copy(version = 5, exercises = summary.exercises.map { it.copy(name = "Новое название") })
                throw IOException()
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord(initial.id, initial.date)
        testScheduler.runCurrent()
        controller.edit()
        controller.change { copy(date = "2024-12-17", notes = "С перенесённой датой")
            .change("2") { it.replace(Line("3", "62,", "10")) } }
        controller.save()
        testScheduler.runCurrent()
        assertEquals(0, server.edits)
        controller.refresh()
        testScheduler.runCurrent()
        assertEquals("62,", controller.record.value.form!!.blocks.first().lines.single().first)
        controller.change {
            change("2") { it.replace(Line("3", "62,5", "10")) }
                .change("5") { it.replace(Line("5", "21", "")) }
        }
        controller.save()
        controller.save()
        testScheduler.runCurrent()
        val saved = controller.record.value.summary!!
        assertEquals(1, server.edits)
        assertEquals(5, saved.version)
        assertEquals(ResultSet(3, 62500, 10), saved.exercises.first().sets.single())
        assertEquals(Cardio(21, null), saved.exercises.last().cardio)
        assertEquals("2024-12-17", controller.recordDate)
        assertNull(controller.record.value.form)
    }

    @Test fun conflictingEditKeepsFormUntilExplicitReloadAndBackCancelsWithoutWriting() = runTest {
        val server = object : Server() {
            var edits = 0
            override suspend fun editSummary(summary: Summary, offset: Int): Summary {
                edits++
                current = initial.copy(notes = "С компьютера", version = 5)
                throw ApiFailure(409)
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord(initial.id, initial.date)
        testScheduler.runCurrent()
        controller.edit()
        controller.change { copy(notes = "С телефона") }
        controller.save()
        testScheduler.runCurrent()
        assertTrue(controller.record.value.conflict)
        assertEquals("С телефона", controller.record.value.form?.notes)
        controller.save()
        testScheduler.runCurrent()
        assertEquals(1, server.edits)
        controller.reload()
        testScheduler.runCurrent()
        assertNull(controller.record.value.form)
        assertEquals("С компьютера", controller.record.value.summary?.notes)
        controller.edit()
        controller.change { copy(notes = "") }
        assertTrue(controller.back())
        assertFalse(controller.back())
        assertEquals("С компьютера", controller.record.value.summary?.notes)
        assertEquals(1, server.edits)
    }

    @Test fun deleteNeedsConfirmationAgainAfterConflictAndChecksLostReplyByReading() = runTest {
        val server = object : Server() {
            var removed = false
            val deleted = mutableListOf<Int>()
            override suspend fun summary(id: String): Summary {
                if (removed) throw ApiFailure(404)
                return current
            }
            override suspend fun deleteSummary(id: String, version: Int) {
                deleted.add(version)
                if (version == 4) {
                    current = initial.copy(date = "2024-12-17", version = 5)
                    throw ApiFailure(409)
                }
                removed = true
                throw IOException()
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord(initial.id, initial.date)
        testScheduler.runCurrent()
        controller.askDelete()
        assertTrue(controller.back())
        controller.delete()
        testScheduler.runCurrent()
        assertTrue(server.deleted.isEmpty())
        controller.askDelete()
        controller.delete()
        testScheduler.runCurrent()
        assertTrue(controller.record.value.conflict)
        controller.reload()
        testScheduler.runCurrent()
        controller.delete()
        testScheduler.runCurrent()
        assertEquals(listOf(4), server.deleted)
        controller.askDelete()
        controller.delete()
        controller.delete()
        testScheduler.runCurrent()
        assertEquals(listOf(4, 5), server.deleted)
        assertTrue(controller.record.value.deleted)
        assertEquals("2024-12-17", controller.recordDate)
    }

    @Test fun failedVerificationPreservesEditsAndReadsAgainBeforeRetryingWrite() = runTest {
        val server = object : Server() {
            var edits = 0
            var offline = false
            override suspend fun summary(id: String): Summary {
                if (offline) throw IOException()
                return current
            }
            override suspend fun editSummary(summary: Summary, offset: Int): Summary {
                edits++
                current = summary.copy(version = 5)
                offline = true
                throw IOException()
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord(initial.id, initial.date)
        testScheduler.runCurrent()
        controller.edit()
        controller.change { copy(name = "Зал 2") }
        controller.save()
        testScheduler.runCurrent()
        assertNotNull(controller.record.value.error)
        assertEquals("Зал 2", controller.record.value.form?.name)
        server.offline = false
        controller.save()
        testScheduler.runCurrent()
        assertEquals(1, server.edits)
        assertNull(controller.record.value.form)
        assertEquals("Зал 2", controller.record.value.summary?.name)
    }

    @Test fun exactAlreadySavedConflictConfirmsWriteWithoutDiscardingEdits() = runTest {
        val server = object : Server() {
            override suspend fun editSummary(summary: Summary, offset: Int): Summary {
                val json = kotlinx.serialization.json.Json.encodeToString(summary.copy(version = 5))
                throw ApiFailure(409, conflict = """{"code":"summary_conflict","summary":$json}""")
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord(initial.id, initial.date)
        testScheduler.runCurrent()
        controller.edit()
        controller.change { copy(name = "Зал 2") }
        controller.save()
        testScheduler.runCurrent()
        assertFalse(controller.record.value.conflict)
        assertNull(controller.record.value.form)
        assertEquals(5, controller.record.value.summary?.version)
    }

    @Test fun delayedResponsesAfterCancellationCannotReplaceNewerPages() = runTest {
        val server = object : Server() {
            override suspend fun summary(id: String): Summary {
                if (id == "6") withContext(NonCancellable) {
                    delay(100)
                    throw IOException()
                }
                return current
            }
            override suspend fun history(id: String, countOnly: Boolean): ExerciseHistory {
                if (id == "2") withContext(NonCancellable) { delay(100) }
                return ExerciseHistory(exercise.copy(id = id), 0)
            }
        }
        val controller = ProgressController(server, backgroundScope) { fail() }
        controller.openRecord("6", initial.date)
        controller.openHistory("2")
        testScheduler.runCurrent()
        controller.openRecord("7", initial.date)
        controller.openHistory("1")
        testScheduler.advanceTimeBy(101)
        assertEquals(initial, controller.record.value.summary)
        assertEquals("1", controller.history.value.id)
    }
}

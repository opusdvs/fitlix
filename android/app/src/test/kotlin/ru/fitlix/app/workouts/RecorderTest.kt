package ru.fitlix.app.workouts

import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.*
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.identity.ApiFailure

@OptIn(ExperimentalCoroutinesApi::class)
class RecorderTest {
    private val first = Workout("7", 1, "", "2026-12-22", "", "2026-12-22T11:00:00Z", emptyList())
    private val bench = Exercise("1", "Жим", "strength", false, "chest")
    private val run = Exercise("2", "Бег", "cardio", false)

    @Test fun queuedInputSurvivesEarlierResponseAndUsesNextVersion() = runTest {
        val gate = CompletableDeferred<Unit>()
        val sent = mutableListOf<Workout>()
        val recorder = Recorder(first, this, { data, _ ->
            sent.add(data)
            gate.await()
            data.copy(version = data.version + 1)
        }, { fail() })
        recorder.edit { copy(name = "Зал") }
        advanceTimeBy(699)
        assertTrue(sent.isEmpty())
        advanceTimeBy(2)
        assertEquals(1, sent.size)
        recorder.edit(true) { add(bench) }
        recorder.edit(true) { add(bench) }
        gate.complete(Unit)
        advanceUntilIdle()
        assertEquals(listOf(1, 2), sent.map { it.version })
        assertEquals(2, sent.last().exercises.map { it.id }.distinct().size)
        assertFalse(recorder.pending)
    }

    @Test fun immediateDispatchKeepsAnInFlightSaveAlive() = runTest(UnconfinedTestDispatcher()) {
        val gate = CompletableDeferred<Unit>()
        val sent = mutableListOf<Int>()
        val recorder = Recorder(first, this, { data, _ ->
            sent.add(data.version)
            gate.await()
            data.copy(version = data.version + 1)
        }, {})
        recorder.edit(true) { add(bench) }
        recorder.edit { copy(name = "Зал") }
        gate.complete(Unit)
        advanceUntilIdle()
        assertEquals(listOf(1, 2), sent)
        assertFalse(recorder.pending)
    }

    @Test fun mixedNumbersAndMarks() {
        val set = Line("s", "62,125", "8", true)
        assertEquals(62125, set.lift().weightGrams)
        assertFalse(set.input(false, "").done)
        assertNull(set.copy(first = "").lift().weightGrams)
        assertEquals(0, set.copy(first = "0").lift().weightGrams)
        assertFalse(set.copy(first = "1.2005").valid(false))
        val cardio = Line("c", "20", "3.025", true)
        assertEquals(3025, cardio.cardio().distanceMeters)
        assertTrue(cardio.input(false, "", true).done)
        assertFalse(cardio.input(true, "", true).done)
        assertFalse(cardio.copy(second = "0").valid(true))
        assertFalse(cardio.copy(first = "2147483648").valid(true))
    }

    @Test fun offlineEditsAndPartialDecimalsAreKeptUntilAValidRetry() = runTest {
        val sent = mutableListOf<Workout>()
        val recorder = Recorder(first, this, { data, _ ->
            sent.add(data)
            if (sent.size == 1) throw java.io.IOException()
            data.copy(version = data.version + 1)
        }, {})
        recorder.edit(true) { add(run) }
        advanceUntilIdle()
        assertNotNull(recorder.state.value.failure)
        val block = recorder.state.value.draft.blocks.single()
        recorder.edit { change(block.id) { it.copy(lines = listOf(Line(block.id, "20", "2,"))) } }
        assertFalse(recorder.flush())
        assertEquals("2,", recorder.state.value.draft.blocks.single().lines.single().second)
        recorder.edit { change(block.id) { it.copy(lines = listOf(Line(block.id, "20", "2,5", true))) } }
        advanceUntilIdle()
        assertEquals(1, sent.size)
        recorder.retry()
        advanceUntilIdle()
        assertEquals(Cardio(20, 2500, true), sent.last().exercises.single().cardio)
        assertFalse(recorder.pending)
    }

    @Test fun detailsRejectControlCharactersButAllowMultipleLinesOfNotes() {
        val draft = first.draft().copy(notes = "Зал\nУтро")
        assertTrue(draft.validDetails)
        assertFalse(draft.copy(name = "Зал\nУтро").validDetails)
        assertFalse(draft.copy(notes = "Зал\u0000").validDetails)
    }

    @Test fun conflictNeverRetriesWithNewVersionWithoutConsent() = runTest {
        var calls = 0
        val recorder = Recorder(first, this, { _, _ -> calls++; throw ApiFailure(409) }, {})
        recorder.edit(true) { add(run) }
        advanceUntilIdle()
        assertFalse(recorder.flush())
        assertEquals(1, calls)
        assertTrue(recorder.pending)
        assertTrue(recorder.state.value.conflict)
        assertEquals(run, recorder.state.value.draft.blocks.single().exercise)
    }

    @Test fun serverRenamingExerciseDoesNotCauseAnotherWrite() = runTest {
        var calls = 0
        val renamed = bench.copy(name = "Жим лёжа")
        val recorder = Recorder(first, this, { data, _ ->
            check(++calls == 1)
            data.copy(version = 2, exercises = data.exercises.map { it.copy(exercise = renamed) })
        }, {})
        recorder.edit(true) { add(bench) }
        advanceUntilIdle()
        assertFalse(recorder.pending)
        assertEquals(renamed, recorder.state.value.draft.blocks.single().exercise)
    }

    @Test fun forbiddenStopsQueuedChangesUntilManualRetry() = runTest {
        val gate = CompletableDeferred<Unit>()
        var calls = 0
        val recorder = Recorder(first, this, { data, _ ->
            if (++calls == 1) {
                gate.await()
                throw ApiFailure(403)
            }
            data.copy(version = 2)
        }, {})
        recorder.edit(true) { copy(name = "новое") }
        runCurrent()
        recorder.edit(true) { copy(name = "другое") }
        runCurrent()
        gate.complete(Unit)
        advanceUntilIdle()
        assertEquals(1, calls)
        recorder.edit { copy(name = "") }
        assertTrue(recorder.flush())
        assertFalse(recorder.pending)
    }
}

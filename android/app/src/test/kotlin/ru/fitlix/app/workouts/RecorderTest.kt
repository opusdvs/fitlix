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

    @Test fun undoMergesOnlyTheRemovedResultIntoTheCurrentDraftOnce() {
        val firstSet = Line("a", "70", "10")
        val secondSet = Line("b", "72,5", "8", true)
        val press = EditableBlock("press", bench, listOf(firstSet, secondSet))
        val jog = EditableBlock("jog", run, listOf(Line("jog", "15")))
        val draft = Draft("", "2026-12-22", "", listOf(press, jog))
        val removedSet = RemovedResult(press, 0, secondSet.id)
        val editedSet = firstSet.copy(first = "71,")
        val pending = removedSet.removeFrom(draft).change(press.id) { it.replace(editedSet) }
        val restored = removedSet.restore(pending)
        assertEquals(listOf(editedSet, secondSet), restored.blocks.first().lines)
        assertEquals(restored, removedSet.restore(restored))

        val removedExercise = RemovedResult(press, 0, null)
        val changed = removedExercise.removeFrom(draft).copy(notes = "Интервалы")
        val reopened = removedExercise.restore(changed)
        assertEquals(draft.copy(notes = "Интервалы"), reopened)
        assertEquals(reopened, removedExercise.restore(reopened))
    }

    @Test fun markReportsOnlyAcceptedChanges() = runTest {
        val workout = first.copy(exercises = listOf(
            Block("a", bench, listOf(Lift("set", 90000, 6), Lift("empty", null, null))),
        ))
        val recorder = Recorder(workout, this, { data, _ -> data.copy(version = data.version + 1) }, {})
        assertFalse(recorder.mark("a", "empty", true, 1000))
        assertFalse(recorder.mark("a", "removed", true, 1000))
        assertTrue(recorder.mark("a", "set", true, 1000))
        assertFalse(recorder.mark("a", "set", true, 1000))
        assertTrue(recorder.mark("a", "set", false, 2000))
        assertFalse(recorder.mark("a", "set", false, 2000))
    }

    @Test fun onlyANewStrengthMarkStartsTheChosenRest() = runTest {
        val workout = first.copy(exercises = listOf(
            Block("a", bench, listOf(Lift("set", null, 10), Lift("empty", null, null))),
            Block("b", run, emptyList(), Cardio(5, null)),
        ))
        val recorder = Recorder(workout, this, { data, _ -> data.copy(version = data.version + 1) }, {})
        recorder.mark("a", "set", true, 1000)
        assertNull(recorder.rest.timer.value)
        recorder.rest.configure(RestSettings(seconds = 90, enabled = true))
        recorder.mark("a", "set", false, 2000)
        recorder.mark("a", "empty", true, 2000)
        recorder.mark("b", "b", true, 2000)
        assertNull(recorder.rest.timer.value)
        recorder.mark("a", "set", true, 3000)
        recorder.mark("a", "set", true, 5000)
        advanceUntilIdle()
        val timer = checkNotNull(recorder.rest.timer.value)
        assertEquals(90, timer.remainingSeconds(3000))
        assertEquals(88, timer.remainingSeconds(5100))
        assertEquals(0, timer.remainingSeconds(93000))
        recorder.mark("a", "set", false, 6000)
        assertNull(recorder.rest.timer.value)
    }

    @Test fun onlyTheCurrentDeadlineCanSignalOnceAndSkippingNeverSignals() {
        val rest = RestTimer(RestSettings(enabled = true))
        rest.marked("workout", "a", "set", true, 0)
        val original = checkNotNull(rest.timer.value)
        rest.togglePause(18_000)
        rest.extend(30_000)
        assertFalse(rest.finish(checkNotNull(rest.timer.value), 95_000))
        rest.togglePause(100_000)
        val resumed = checkNotNull(rest.timer.value)
        assertFalse(rest.finish(original, 110_000))
        assertFalse(rest.finish(resumed, 171_999))
        assertTrue(rest.finish(resumed, 172_000))
        val finished = checkNotNull(rest.timer.value)
        assertTrue(finished.finished)
        assertFalse(rest.finish(resumed, 175_000))
        assertFalse(rest.finish(finished, 180_000))
        rest.marked("workout", "a", "next", true, 190_000)
        val next = checkNotNull(rest.timer.value)
        assertFalse(next.finished)
        rest.stop()
        assertFalse(rest.finish(next, 260_000))
        assertNull(rest.timer.value)
    }

    @Test fun extendedRestStaysPausedAndDisablingAutostartStopsIt() {
        val rest = RestTimer(RestSettings(enabled = true))
        rest.marked("workout", "a", "set", true, 0)
        rest.togglePause(18_000)
        rest.extend(30_000)
        assertEquals(72, rest.timer.value?.remainingSeconds(50_000))
        rest.togglePause(50_000)
        assertEquals(1, rest.timer.value?.remainingSeconds(121_999))
        rest.configure(RestSettings())
        assertNull(rest.timer.value)
    }

    @Test fun diskFailureWarnsWithoutStoppingServerSaves() = runTest {
        val disk = object : WorkoutDraftStore {
            override suspend fun read(): DraftSnapshot? = null
            override suspend fun write(snapshot: DraftSnapshot?) {
                if (snapshot != null) throw java.io.IOException()
            }
        }
        val recorder = Recorder(first, this, { data, _ -> data.copy(version = 2) }, {}, disk)
        recorder.edit { copy(notes = "Зал") }
        runCurrent()
        assertTrue(recorder.state.value.localError)
        assertEquals("Зал", recorder.state.value.draft.notes)
        advanceUntilIdle()
        assertFalse(recorder.state.value.localError)
        assertEquals("Зал", recorder.state.value.confirmed.notes)
    }

    @Test fun restartAfterLostSaveWithNewerInputUsesAcknowledgedVersion() = runTest {
        val disk = MemoryDrafts()
        val gate = CompletableDeferred<Unit>()
        val old = Recorder(first, this, { _, _ ->
            gate.await()
            throw java.io.IOException()
        }, {}, disk)
        old.edit(true) { copy(name = "Зал") }
        runCurrent()
        old.edit { copy(notes = "Вторая правка") }
        old.leave()
        gate.complete(Unit)
        advanceUntilIdle()
        val restored = Recorder(first.copy(version = 2, name = "Зал"), this, { data, details ->
            assertTrue(details)
            assertEquals(2, data.version)
            data.copy(version = 3)
        }, {}, disk, checkNotNull(disk.read()))
        assertTrue(restored.flush())
        assertEquals("Вторая правка", restored.state.value.confirmed.notes)
        assertNull(disk.read())
    }

    @Test fun explicitConflictCannotConfirmAnInFlightEdit() = runTest {
        val gate = CompletableDeferred<Unit>()
        val remote = first.copy(notes = "Зал", version = 2)
        val recorder = Recorder(first, this, { data, _ ->
            gate.await()
            check(data.version == 1)
            throw ApiFailure(409, conflict = """{"code":"workout_conflict","workout":${kotlinx.serialization.json.Json.encodeToString(remote)}}""")
        }, { fail() })
        recorder.edit(true) { copy(notes = "Зал") }
        runCurrent()
        recorder.edit(true) { copy(notes = "Дома") }
        runCurrent()
        gate.complete(Unit)
        advanceUntilIdle()
        assertTrue(recorder.state.value.conflict)
        assertEquals("Дома", recorder.state.value.draft.notes)
    }

    @Test fun expiredSessionWhileCheckingLostResponsePreservesAnUndo() = runTest {
        val disk = MemoryDrafts()
        val recorder = Recorder(first, this, { _, _ -> throw java.io.IOException() },
            { assertEquals(401, it) }, disk, active = { throw ApiFailure(401) })
        recorder.edit { copy(notes = "Зал") }
        advanceUntilIdle()
        recorder.edit { copy(notes = "") }
        recorder.retry()
        advanceUntilIdle()
        val remote = first.copy(notes = "Зал", version = 2)
        val restored = checkNotNull(disk.read()).restore(remote)
        assertEquals("", restored.draft.notes)
        assertTrue(restored.detailsChanged)
        assertFalse(restored.conflict)
    }

    @Test fun restartRetainsExactInputBeforeDebounceAndDoesNotSubmitInvalidResults() = runTest {
        val disk = MemoryDrafts()
        val recorder = Recorder(first, this, { _, _ -> error("invalid input") }, {}, disk)
        recorder.edit {
            copy(blocks = listOf(EditableBlock("block", bench, listOf(Line("line", "62,", "8")))))
        }
        runCurrent()
        val saved = checkNotNull(disk.read())
        val next = Recorder(first, this, { _, _ -> error("invalid input") }, {}, disk, saved)
        assertEquals("62,", next.state.value.draft.blocks.single().lines.single().first)
        assertFalse(next.flush())
        assertNotNull(disk.read())
    }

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

    @Test fun lostResponseIsVerifiedBeforeSubmittingOnlyTheRemainingSection() = runTest {
        val disk = MemoryDrafts()
        var remote = first
        val saved = mutableListOf<Pair<Int, Boolean>>()
        val recorder = Recorder(first, this, { data, details ->
            saved.add(data.version to details)
            remote = data.copy(version = data.version + 1)
            if (details) throw java.io.IOException()
            remote
        }, {}, disk, active = { remote })
        recorder.edit { copy(name = "Зал").add(bench) }
        advanceUntilIdle()
        assertNotNull(disk.read()?.sent)
        recorder.retry()
        advanceUntilIdle()
        assertEquals(listOf(1 to true, 2 to false), saved)
        assertEquals(1, remote.exercises.size)
        assertNull(disk.read())
    }

    @Test fun restartDuringConflictRequiresConsentEvenAfterMoreEdits() = runTest {
        val disk = MemoryDrafts()
        val remote = first.copy(name = "Сервер", version = 2)
        val local = DraftSnapshot(first, first.draft().copy(name = "Телефон"), null, false, false)
        val sent = mutableListOf<Workout>()
        val recorder = Recorder(remote, this, { data, _ -> sent.add(data); data.copy(version = 3) }, {}, disk, local)
        recorder.edit { copy(name = "Общий вариант") }
        advanceUntilIdle()
        assertTrue(checkNotNull(disk.read()).conflict)
        val reopened = Recorder(remote, this, { data, _ -> sent.add(data); data.copy(version = 3) }, {}, disk, disk.read())
        assertFalse(reopened.flush())
        assertTrue(sent.isEmpty())
        reopened.resolve(usePhone = true)
        advanceUntilIdle()
        assertEquals(remote.copy(name = "Общий вариант"), sent.single())
        assertNull(disk.read())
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

    @Test fun previousLiftFillsOnlyItsOwnLineAndCanBeEditedBeforeMarking() {
        val warmup = Line("first", "70", "12", done = true)
        val block = EditableBlock("bench", bench, listOf(warmup, Line("second"), Line("extra")))
        val previous = Hint(blockId = block.id, sets = listOf(Lift("second", 80000, 10)))
        val filled = block.applyPrevious("second", previous)
        assertEquals(listOf(warmup, Line("second", "80", "10"), Line("extra")), filled.lines)
        val edited = filled.replace(filled.lines[1].input(false, "8"))
        assertEquals(Lift("second", 80000, 8), edited.result().sets[1])
        assertEquals(10, previous.sets.single().reps)
        assertEquals(block, block.applyPrevious("extra", previous))
    }

    @Test fun previousCardioFillsTimeAndOnlyTheRecordedDistance() {
        val block = EditableBlock("run", run, listOf(Line("run", "", "4")))
        val previous = Hint(blockId = "run", cardio = Cardio(20, 3200))
        val filled = block.applyPrevious("run", previous)
        assertEquals(Line("run", "20", "3,2"), filled.lines.single())
        val edited = filled.replace(filled.lines.single().input(false, "3", cardio = true))
        assertEquals(Cardio(20, 3000), edited.result().cardio)
        val timeOnly = previous.copy(cardio = Cardio(15, null))
        assertEquals(Line("run", "15", ""), edited.applyPrevious("run", timeOnly).lines.single())
        assertEquals(block, block.applyPrevious("run", previous.copy(blockId = "other")))
    }

    @Test fun copiedLiftGetsItsOwnIdentityAndKeepsTheNextLiftInPlace() {
        val source = Line("first", "62,5", "10", done = true)
        val next = Line("next", "", "8")
        val block = EditableBlock("bench", bench, listOf(source, next))
        val result = block.copySet(source.id).result().sets
        assertEquals(3, result.map { it.id }.distinct().size)
        assertEquals(listOf(source.lift(), Lift(result[1].id, 62500, 10, false), next.lift()), result)
        assertEquals(listOf(source, next), block.lines)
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

    @Test fun conflictExposesBothVersionsAndRetainsUneditedServerDetails() = runTest {
        val remote = first.copy(version = 2, name = "В браузере", notes = "Заметка")
        val recorder = Recorder(first, this, { _, _ ->
            throw ApiFailure(409, conflict = """{"code":"workout_conflict","workout":${kotlinx.serialization.json.Json.encodeToString(remote)}}""")
        }, { fail() })
        recorder.edit { add(bench) }
        advanceUntilIdle()
        val state = recorder.state.value
        assertTrue(state.conflict)
        assertEquals(remote, state.confirmed)
        assertEquals("Заметка", state.draft.notes)
        assertEquals(bench, state.draft.blocks.single().exercise)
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

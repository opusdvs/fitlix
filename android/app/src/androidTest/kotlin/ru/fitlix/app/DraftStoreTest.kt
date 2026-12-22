package ru.fitlix.app

import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.workouts.*

class DraftStoreTest {
    @Test fun reopeningOnlyRestoresTheOwnersDraft() = runBlocking {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        fun open(owner: String) = KeystoreDraftStore(context, owner)
        val workout = Workout("7", 1, "", "2026-12-22", "", "2026-12-22T11:00:00Z", emptyList())
        val draft = DraftSnapshot(workout, workout.draft().copy(notes = "Заметка"), null, false, false)
        val alice = open("test-alice")
        val bob = open("test-bob")
        try {
            alice.write(draft)
            assertNull(bob.read())
            bob.write(draft.copy(conflict = true))
            assertEquals(draft, open("test-alice").read())
            alice.write(null)
            assertNull(open("test-alice").read())
            assertTrue(checkNotNull(bob.read()).conflict)
        } finally {
            alice.write(null)
            bob.write(null)
        }
    }
}

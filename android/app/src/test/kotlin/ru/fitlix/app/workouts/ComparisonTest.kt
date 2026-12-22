package ru.fitlix.app.workouts

import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise

class ComparisonTest {
    private val item = Exercise("1", "Жим", "strength", false)
    private val a = Block("a", item, listOf(Lift("s", 70000, 10, true), Lift("t", null, 8)))
    private val b = a.copy(id = "b")
    private val run = Block("c", Exercise("2", "Бег", "cardio", false), emptyList(), Cardio(10, 2500))
    private val saved = Workout("7", 1, "", "2026-12-22", "", "2026-12-22T11:00:00Z", listOf(a, b, run))

    @Test fun removingOneSetInARepeatedExerciseDoesNotMoveTheNextSet() {
        val local = saved.draft().change("b") { it.copy(lines = it.lines.drop(1)) }
        val difference = compare(local, saved).single()
        assertEquals("b", difference.blockId)
        assertEquals("Нет подхода", difference.phone)
        assertTrue(difference.server.contains("70 кг × 10"))
    }

    @Test fun comparesOrderCardioMarksAndUnfinishedFields() {
        val local = saved.draft().move("b", -1).copy(notes = "Зал")
            .change("a") { it.replace(Line("s", "70,", "10", true)) }
            .change("c") { it.replace(Line("c", "10", "2,5", true)) }
        val differences = compare(local, saved)
        assertEquals(2, differences.count { it.phone.contains("Позиция") })
        assertTrue(differences.any { it.phone.contains("70,") })
        assertTrue(differences.any { it.phone == "Зал" })
        assertTrue(differences.any { it.blockId == "c" && it.phone != it.server })
    }
}

package ru.fitlix.app.workouts

import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise

class CompletedResultTest {
    private val squat = Exercise("1", "Приседания со штангой", "strength", false, "legs")

    @Test fun completedCardioShowsTimeAndOptionalDistance() {
        val run = Exercise("2", "Бег", "cardio", false)
        fun result(distance: String, done: Boolean) =
            EditableBlock("b", run, listOf(Line("b", "20", distance, done))).completedResult()
        assertNull(result("3,2", false))
        assertNull(result("3,", true))
        assertEquals("20 мин", result("", true))
        assertEquals("20 мин · 3,2 км", result("3.2", true))
    }

    @Test fun weightCanBeOptionalOrAdditional() {
        val block = EditableBlock("a", squat.copy(isBodyweight = true), listOf(Line("1", "", "1", true)))
        assertEquals("1 подход · 1 повтор", block.completedResult())
        assertEquals("1 подход · +2,5 кг · 1 повтор",
            block.replace(Line("1", "2.5", "1", true)).completedResult())
        val mixed = block.copy(lines = block.lines + Line("2", "2.5", "10", true))
        assertEquals("2 подхода · +0–2,5 кг · 11 повторов", mixed.completedResult())
    }

    @Test fun onlyFinishedSetsWithValidValuesHaveASummary() {
        val block = EditableBlock("a", squat, listOf(
            Line("1", "60", "12", true),
            Line("2", "80", "10", true),
            Line("3", "70", "12", true),
        ))
        assertEquals("3 подхода · 60–80 кг · 34 повтора", block.completedResult())
        assertNull(block.copy(lines = emptyList()).completedResult())
        assertNull(block.replace(Line("2", "80", "10", false)).completedResult())
        assertNull(block.replace(Line("2", "80,", "10", true)).completedResult())
    }
}

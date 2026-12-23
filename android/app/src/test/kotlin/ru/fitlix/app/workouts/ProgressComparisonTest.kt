package ru.fitlix.app.workouts

import org.junit.Assert.*
import org.junit.Test

class ProgressComparisonTest {
    private val strength = ResultBlock("Подтягивания", 1, true,
        sets = listOf(ResultSet(1, null, 6), ResultSet(3, 5000, 10), ResultSet(4, null, 5), ResultSet(5, null, 5)),
        comparison = ResultComparison("2024-12-15", listOf(
            SetChange(ResultSet(3, 6250, 8), -1250, 2),
            SetChange(ResultSet(4, 5000, 5), null, 0),
            SetChange(ResultSet(5, null, 5), null, 0),
        )),
    )
    private val cardio = ResultBlock("Бег", 2, cardio = Cardio(20, 3200),
        comparison = ResultComparison("2024-12-15", cardio = CardioChange(Cardio(20, 3000), 0, 200)))

    @Test fun comparisonMatchesSetNumbersAndDistinguishesUnchangedFromMissing() {
        assertEquals(listOf(
            ComparisonRow("1", "—", "— × 6", "—"),
            ComparisonRow("3", "+6,25 × 8", "+5 × 10", "−1,25 кг, +2 повт."),
            ComparisonRow("4", "+5 × 5", "— × 5", "—"),
            ComparisonRow("5", "— × 5", "— × 5", "Без изм."),
        ), strength.comparisonRows())
        assertEquals(listOf(
            ComparisonRow("Время", "20 мин", "20 мин", "Без изм."),
            ComparisonRow("Дистанция", "3 км", "3,2 км", "+0,2 км"),
        ), cardio.comparisonRows())
    }

    @Test fun changesPreferBothKindsOfExerciseAndCombineEqualConsecutiveSets() {
        val bench = ResultBlock("Жим", 1, sets = listOf(ResultSet(2, 70000, 12), ResultSet(3, 80000, 10)),
            comparison = ResultComparison("2024-12-15", listOf(
                SetChange(ResultSet(2, 70000, 10), 0, 2),
                SetChange(ResultSet(3, 80000, 8), 0, 2),
            )))
        assertEquals("При том же весе во втором и третьем подходах вы сделали на 2 повтора больше. " +
            "За 20 минут пробежали на 200 м дальше.",
            describeChanges(listOf(bench, cardio)))
        val mixed = describeChanges(listOf(bench, strength, cardio))!!
        assertTrue(mixed.contains("Жим"))
        assertTrue(mixed.contains("200 м"))
        assertFalse(mixed.contains("Подтягивания"))
        val same = cardio.copy(cardio = Cardio(20, null), comparison = ResultComparison("2024-12-18",
            cardio = CardioChange(Cardio(20, null), 0, null)))
        assertEquals(1, same.comparisonRows().size)
        assertEquals("Сопоставимые показатели не изменились.", describeChanges(listOf(same)))
        assertNull(describeChanges(listOf(bench.copy(comparison = null))))
    }

    @Test fun changesDistinguishUnknownWeightFromExtraWeightAndDescribeOppositeDeltas() {
        assertEquals("В третьем подходе дополнительный вес снизился на 1,25 кг, а вы сделали на 2 повтора больше.",
            describeChanges(listOf(strength)))
        val changes = listOf(
            SetChange(ResultSet(1, null, 4), null, 2),
            SetChange(ResultSet(2, 5000, 4), 0, 2),
        )
        val pullUps = strength.copy(sets = listOf(ResultSet(1, 5000, 6), ResultSet(2, 5000, 6)),
            comparison = ResultComparison("2024-12-15", changes))
        assertEquals("В первом подходе вы сделали на 2 повтора больше. " +
            "При том же дополнительном весе во втором подходе вы сделали на 2 повтора больше.",
            describeChanges(listOf(pullUps)))
    }
}

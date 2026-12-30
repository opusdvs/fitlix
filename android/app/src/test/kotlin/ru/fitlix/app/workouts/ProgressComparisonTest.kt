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

    @Test fun comparisonKeepsOppositeWeightAndRepetitionChangesSeparate() {
        val bench = ResultBlock("Жим", 1, sets = listOf(ResultSet(1, 75000, 8)),
            comparison = ResultComparison("2024-12-15", listOf(SetChange(ResultSet(1, 70000, 10), 5000, -2))))
        assertEquals(listOf(MetricChange("+5 кг", ChangeDirection.Increase), MetricChange("−2 повтора", ChangeDirection.Decrease)),
            bench.comparisonRows().single().differences)
    }

    @Test fun distanceNoteIdentifiesTheWorkoutWithMissingData() {
        val previous = cardio.copy(comparison = ResultComparison("2024-12-15",
            cardio = CardioChange(Cardio(20, null), 0, null)))
        assertEquals("Дистанция за 15 декабря не указана.", previous.distanceNote("2024-12-18"))
        assertEquals("В прошлой тренировке дистанция не указана.", previous.distanceNote("2024-12-15"))
        val current = cardio.copy(cardio = Cardio(20, null), comparison = ResultComparison("2024-12-15",
            cardio = CardioChange(Cardio(20, 3000), 0, null)))
        assertEquals("Дистанция за 3 января 2025 не указана.", current.distanceNote("2025-01-03"))
        assertNull(cardio.distanceNote("2024-12-18"))
        assertNull(previous.copy(cardio = Cardio(20, null)).distanceNote("2024-12-18"))
    }

    @Test fun comparisonMatchesSetNumbersAndDistinguishesUnchangedFromMissing() {
        assertEquals(listOf(
            ComparisonRow("1", "—", "— × 6", listOf(MetricChange("—"))),
            ComparisonRow("3", "+6,25 × 8", "+5 × 10",
                listOf(MetricChange("−1,25 кг", ChangeDirection.Decrease), MetricChange("+2 повтора", ChangeDirection.Increase))),
            ComparisonRow("4", "+5 × 5", "— × 5", listOf(MetricChange("—"))),
            ComparisonRow("5", "— × 5", "— × 5", listOf(MetricChange("Без изменений"))),
        ), strength.comparisonRows())
        assertEquals(listOf(
            ComparisonRow("Время", "20 мин", "20 мин", listOf(MetricChange("Без изменений"))),
            ComparisonRow("Дистанция", "3 км", "3,2 км", listOf(MetricChange("+0,2 км", ChangeDirection.Increase))),
        ), cardio.comparisonRows())
        val shorter = cardio.copy(cardio = Cardio(18, null), comparison = ResultComparison("2024-12-15",
            cardio = CardioChange(Cardio(20, 3000), -2, null)))
        assertEquals(listOf(
            ComparisonRow("Время", "20 мин", "18 мин", listOf(MetricChange("−2 мин", ChangeDirection.Decrease))),
            ComparisonRow("Дистанция", "3 км", "—", listOf(MetricChange("—"))),
        ), shorter.comparisonRows())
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

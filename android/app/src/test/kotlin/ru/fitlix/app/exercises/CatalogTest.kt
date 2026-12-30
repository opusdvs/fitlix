package ru.fitlix.app.exercises

import org.junit.Assert.*
import org.junit.Test

class CatalogTest {
    @Test fun removingOneConditionPreservesTheQueryAndIndependentConditions() {
        val filter = Filter("жим", "strength", "legs", personal = true, favoritesOnly = true)
        val applied = filter.applied.associateBy { it.label }
        assertEquals(listOf("Силовые", "Ноги", "Только мои", "Избранное"), applied.keys.toList())
        assertEquals(Filter("жим", personal = true, favoritesOnly = true), applied.getValue("Силовые").remove())
        assertEquals(filter.copy(group = null), applied.getValue("Ноги").remove())
        assertEquals(filter.copy(personal = false), applied.getValue("Только мои").remove())
        assertEquals(filter.copy(favoritesOnly = false), applied.getValue("Избранное").remove())
        assertEquals(Filter("жим"), Filter("жим", "cardio").applied.single().remove())
    }

    @Test fun activeFilterCountExcludesTheSearchAndCountsEachConditionOnce() {
        assertEquals(0, Filter(query = "жим").activeCount)
        assertEquals(1, Filter(type = "cardio").activeCount)
        assertEquals(2, Filter("жим", "strength", "legs").activeCount)
        assertEquals(4, Filter("жим", "strength", "legs", personal = true, favoritesOnly = true).activeCount)
    }

    @Test fun wordsInAnyOrderCombinedWithGroupAndOwnership() {
        val filter = Filter("  лежа  ЖИМ", "strength", "chest", true)
        val press = Exercise("1", "Жим штанги лёжа", "strength", true, "chest")
        assertTrue(filter.matches(press))
        assertFalse(filter.matches(press.copy(isPersonal = false)))
        assertFalse(filter.matches(press.copy(muscleGroup = "arms")))
        assertFalse(filter.matches(press.copy(name = "Жим")))
        assertTrue(Filter().matches(press.copy(type = "cardio", muscleGroup = null)))
    }
}

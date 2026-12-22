package ru.fitlix.app.exercises

import org.junit.Assert.*
import org.junit.Test

class CatalogTest {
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

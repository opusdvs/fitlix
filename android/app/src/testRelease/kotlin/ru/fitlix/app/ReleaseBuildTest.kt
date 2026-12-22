package ru.fitlix.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class ReleaseBuildTest {
    @Test
    fun releaseUsesPublicPackageWithoutDebugging() {
        assertEquals("ru.fitlix.app", BuildConfig.APPLICATION_ID)
        assertEquals("https://fitlix.ru", BuildConfig.ORIGIN)
        assertFalse(BuildConfig.DEBUG)
    }
}

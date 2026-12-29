package ru.fitlix.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

class StageBuildTest {
    @Test
    fun stageUsesIsolatedPackageAndStagingApiWithoutDebugging() {
        assertEquals("ru.fitlix.app.stage", BuildConfig.APPLICATION_ID)
        assertEquals("https://staging.fitlix.ru", BuildConfig.ORIGIN)
        assertFalse(BuildConfig.DEBUG)
    }
}

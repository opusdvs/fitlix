package ru.fitlix.app

import org.junit.Assert.assertEquals
import org.junit.Test

class DebugBuildTest {
    @Test
    fun debugInstallsAlongsideRelease() {
        assertEquals("ru.fitlix.app.debug", BuildConfig.APPLICATION_ID)
        assertEquals("https://localhost:8443", BuildConfig.ORIGIN)
    }
}

package ru.fitlix.app

import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.identity.KeystoreSessionStore
import ru.fitlix.app.identity.SessionCookie

class SessionStoreTest {
    @Test fun encryptedCookieSurvivesReopeningAndCanBeRemoved() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        fun open() = KeystoreSessionStore(context, "test-session")
        open().write(SessionCookie("only-this-installation", 123456789))
        val cookie = open().read()!!
        assertEquals("only-this-installation", cookie.value)
        assertEquals(123456789L, cookie.expiresAt)
        open().write(null)
        assertNull(open().read())
    }
}

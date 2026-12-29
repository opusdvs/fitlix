package ru.fitlix.app

import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import ru.fitlix.app.identity.IdentityApi

class StageAccessTest {
    @Test
    fun onlyTheUnlockedClientSendsBasicAuthOnHealthAndLoginRequests() {
        MockWebServer().use { server ->
            val origin = server.url("/").toString().removeSuffix("/")
            server.enqueue(MockResponse().setBody("""{"status":"ok"}"""))
            server.enqueue(MockResponse().setResponseCode(204))
            server.enqueue(MockResponse().setResponseCode(204))

            val stage = connectStage(origin, "test-only")
            stage.requestCode("test@example.com")
            IdentityApi(origin).requestCode("test@example.com")

            val health = server.takeRequest()
            assertEquals("/api/v1/health", health.path)
            assertEquals("Basic c3RhZ2luZzp0ZXN0LW9ubHk=", health.getHeader("Authorization"))
            val login = server.takeRequest()
            assertEquals("/api/v1/auth/codes", login.path)
            assertEquals(origin, login.getHeader("Origin"))
            assertEquals(health.getHeader("Authorization"), login.getHeader("Authorization"))
            assertNull(server.takeRequest().getHeader("Authorization"))
        }
    }
}

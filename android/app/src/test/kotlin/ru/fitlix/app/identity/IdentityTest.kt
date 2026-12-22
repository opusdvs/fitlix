package ru.fitlix.app.identity

import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.*
import org.junit.Test

class IdentityTest {
    private val server = MockWebServer()
    private val origin = server.url("/").toString().removeSuffix("/")
    private val api = IdentityApi(origin)
    private val email = "test@example.com"

    @After fun close() = server.shutdown()

    @Test fun requestCodeUsesPublicOriginWithoutCredentials() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        api.requestCode(email)
        val sent = server.takeRequest()
        assertEquals("POST /api/v1/auth/codes HTTP/1.1", sent.requestLine)
        assertEquals(listOf(origin), sent.headers.values("Origin"))
        assertNull(sent.getHeader("Cookie"))
        assertNull(sent.getHeader("X-CSRF-Token"))
        assertEquals("""{"email":"test@example.com"}""", sent.body.readUtf8())
    }

    private val csrf = "t".repeat(43)
    private val cookie = "__Host-fitlix_session=abc"
    private val header = "$cookie; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=2592000"
    private var saved: SessionCookie? = null
    private val store = object : SessionStore {
        override fun read() = saved
        override fun write(cookie: SessionCookie?) { saved = cookie }
    }

    private fun sessionResponse(token: String = csrf) = MockResponse().setBody(
        """{"userId":"12","email":"$email","name":null,"csrfToken":"$token"}""",
    )

    @Test fun loginPersistsCookieBeforeFetchingProfileAndRestoresWithoutExtending() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204).addHeader("Set-Cookie", header))
        server.enqueue(MockResponse().setResponseCode(503))
        val repository = SessionRepository(api, store)
        repository.login(email, "012345")
        val login = server.takeRequest()
        assertEquals("/api/v1/auth/sessions", login.path)
        assertEquals("""{"email":"$email","code":"012345"}""", login.body.readUtf8())
        assertEquals(origin, login.getHeader("Origin"))
        val expiry = saved!!.expiresAt
        assertTrue(expiry - System.currentTimeMillis() in 2591990000L..2592000000L)
        assertTrue(runCatching { repository.restore() }.exceptionOrNull() is java.io.IOException)
        server.takeRequest()
        server.enqueue(sessionResponse())
        assertEquals(Profile("12", null, email), SessionRepository(api, store).restore())
        val get = server.takeRequest()
        assertEquals("GET /api/v1/auth/session HTTP/1.1", get.requestLine)
        assertEquals(cookie, get.getHeader("Cookie"))
        assertNull(get.getHeader("X-CSRF-Token"))
        assertEquals(expiry, saved!!.expiresAt)
        saved = SessionCookie("abc", 100)
        assertNull(SessionRepository(api, store).restore())
        assertNull(saved)
        assertEquals(3, server.requestCount)
    }

    private suspend fun restored(): SessionRepository {
        saved = SessionCookie("abc", Long.MAX_VALUE)
        val repository = SessionRepository(api, store)
        server.enqueue(sessionResponse())
        repository.restore()
        server.takeRequest()
        return repository
    }

    private fun assertChange(method: String, path: String, body: String) {
        val request = server.takeRequest()
        assertEquals("$method /api/v1/$path HTTP/1.1", request.requestLine)
        assertEquals(listOf(origin), request.headers.values("Origin"))
        assertEquals(listOf(csrf), request.headers.values("X-CSRF-Token"))
        assertEquals(cookie, request.getHeader("Cookie"))
        assertEquals(body, request.body.readUtf8())
    }

    @Test fun clearNameAndLogoutUseTheVerifiedSession() = runBlocking {
        val repository = restored()
        server.enqueue(MockResponse().setBody("""{"name":null,"email":"$email"}"""))
        assertEquals(Profile("12", null, email), repository.saveName(null))
        assertChange("PATCH", "profile", """{"name":null}""")
        server.enqueue(MockResponse().setResponseCode(503))
        assertTrue(runCatching { repository.logout() }.isFailure)
        assertChange("DELETE", "auth/session", "")
        assertNotNull(saved)
        server.enqueue(MockResponse().setResponseCode(204))
        repository.logout()
        assertNull(saved)
    }

    @Test fun deletionNeedsSeparateCodeAndOnlySuccessEndsTheSession() = runBlocking {
        val repository = restored()
        server.enqueue(MockResponse().setResponseCode(204))
        repository.requestDeletionCode()
        assertChange("POST", "account/deletion-codes", "")
        server.enqueue(MockResponse().setResponseCode(422).setBody("""{"code":"invalid_code"}"""))
        val failure = runCatching { repository.deleteAccount("012345") }.exceptionOrNull()
        assertEquals(422, (failure as ApiFailure).status)
        assertChange("POST", "account/deletion", """{"code":"012345"}""")
        assertNotNull(saved)
        server.enqueue(MockResponse().setResponseCode(204))
        repository.deleteAccount("654321")
        assertNull(saved)
    }

    @Test fun throttledRequestUsesServerCooldown() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(429).addHeader("Retry-After", "531")
            .setBody("""{"code":"rate_limited"}"""))
        val failure = runCatching { api.requestCode(email) }.exceptionOrNull() as ApiFailure
        assertEquals(429, failure.status)
        assertEquals(531, failure.retryAfter)
    }

    @Test fun unauthorizedProfileWithoutSetCookieInvalidatesLocalSession() = runBlocking {
        val repository = restored()
        server.enqueue(MockResponse().setResponseCode(401).setBody("""{"code":"unauthorized"}"""))
        val failure = runCatching { repository.saveName("New") }.exceptionOrNull()
        assertEquals(401, (failure as ApiFailure).status)
        assertNull(saved)
        assertNull(repository.restore())
        assertEquals(2, server.requestCount)
    }

    @Test fun invalidLoginCookieDoesNotStartSession() = runBlocking {
        val repository = SessionRepository(api, store)
        for (invalid in listOf(header.replace("Secure;", ""), header.replace("2592000", "0"))) {
            server.enqueue(MockResponse().setResponseCode(204).addHeader("Set-Cookie", invalid))
            assertTrue(runCatching { repository.login(email, "123456") }.isFailure)
            assertNull(saved)
        }
    }

    @Test fun oldScreenCannotRevokeOrClearTheNewInstallSession() = runBlocking {
        val old = restored()
        saved = SessionCookie("replacement", Long.MAX_VALUE)
        server.enqueue(MockResponse().setResponseCode(204))
        val failure = runCatching { old.logout() }.exceptionOrNull()
        assertTrue(failure is ApiFailure && failure.status == 401)
        assertEquals("replacement", saved?.value)
        assertEquals(1, server.requestCount)
    }
}

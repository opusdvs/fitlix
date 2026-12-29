package ru.fitlix.app.identity

import java.io.IOException
import kotlinx.serialization.Serializable
import okhttp3.Cookie

@Serializable private class EmailRequest(val email: String)
@Serializable private class LoginRequest(val email: String, val code: String)
@Serializable private class CodeRequest(val code: String)
@Serializable private class NameRequest(val name: String?)
@Serializable internal class ProfileResponse(val name: String?, val email: String)
@Serializable internal class SessionResponse(
    val userId: String,
    val name: String?,
    val email: String,
    val csrfToken: String,
)

internal class ApiFailure(val status: Int, val retryAfter: Int = 60, val conflict: String? = null) : IOException("HTTP $status")

internal class IdentityApi(origin: String, authorization: String? = null) {
    val http = ApiClient(origin, authorization)
    private val json = http.json

    fun requestCode(email: String) {
        http.call("POST", "auth/codes", json.encodeToString(EmailRequest(email))) {}
    }

    fun login(email: String, code: String): SessionCookie =
        http.call("POST", "auth/sessions", json.encodeToString(LoginRequest(email, code))) { response ->
            val cookie = Cookie.parseAll(response.request.url, response.headers)
                .singleOrNull { it.name == http.cookieName } ?: throw IOException()
            if (!cookie.secure || !cookie.httpOnly || !cookie.hostOnly || cookie.path != "/" ||
                cookie.value.isBlank() || !cookie.persistent || cookie.expiresAt <= System.currentTimeMillis()
            ) throw IOException()
            SessionCookie(cookie.value, cookie.expiresAt)
        }

    fun session(cookie: SessionCookie): SessionResponse =
        http.call("GET", "auth/session", cookie = cookie, expected = 200) { response ->
            val session = http.decode<SessionResponse>(response)
            if (!session.userId.matches(Regex("[1-9][0-9]*")) || session.email.isBlank() ||
                !session.csrfToken.matches(Regex("[A-Za-z0-9_-]{43}"))
            ) throw IOException()
            session
        }

    fun saveName(auth: Credentials, name: String?): ProfileResponse =
        http.call("PATCH", "profile", json.encodeToString(NameRequest(name)), auth = auth, expected = 200) {
            http.decode<ProfileResponse>(it)
        }

    fun logout(auth: Credentials) {
        http.call("DELETE", "auth/session", auth = auth) {}
    }

    fun requestDeletionCode(auth: Credentials) {
        http.call("POST", "account/deletion-codes", auth = auth) {}
    }

    fun deleteAccount(auth: Credentials, code: String) {
        http.call("POST", "account/deletion", json.encodeToString(CodeRequest(code)), auth = auth) {}
    }
}

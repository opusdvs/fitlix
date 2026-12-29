package ru.fitlix.app.identity

import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import ru.fitlix.app.serverClock

internal class ApiClient(private val origin: String, private val authorization: String? = null) {
    private val client = OkHttpClient.Builder()
        .callTimeout(15, TimeUnit.SECONDS)
        .followRedirects(false)
        .retryOnConnectionFailure(false)
        .build()
    val json = Json { ignoreUnknownKeys = true }
    val cookieName = "__Host-fitlix_session"

    inline fun <reified T> decode(response: Response): T = try {
        json.decodeFromString<T>(response.body?.string() ?: throw IOException())
    } catch (e: SerializationException) {
        throw IOException()
    }

    fun <T> call(
        method: String,
        path: String,
        body: String? = null,
        auth: Credentials? = null,
        cookie: SessionCookie? = auth?.cookie,
        expected: Int = 204,
        alternate: Int? = null,
        read: (Response) -> T,
    ): T {
        val request = Request.Builder().url("$origin/api/v1/$path").apply {
            if (authorization != null) header("Authorization", authorization)
            if (method != "GET") header("Origin", origin)
            if (cookie != null) header("Cookie", "$cookieName=${cookie.value}")
            if (auth != null && method != "GET") header("X-CSRF-Token", auth.csrfToken)
            val content = body?.toRequestBody("application/json".toMediaType())
            method(method, content ?: if (method == "POST") ByteArray(0).toRequestBody() else null)
        }.build()
        return client.newCall(request).execute().use { response ->
            if (response.code != expected && response.code != alternate) {
                val retryAfter = response.header("Retry-After")?.toIntOrNull()?.takeIf { it > 0 }
                throw ApiFailure(response.code, retryAfter ?: 60, if (response.code == 409) response.body?.string() else null)
            }
            response.headers.getDate("Date")?.let { serverClock.sync(it.time, response.receivedResponseAtMillis) }
            read(response)
        }
    }
}

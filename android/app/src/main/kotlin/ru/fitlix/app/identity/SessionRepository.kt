package ru.fitlix.app.identity

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

internal class SessionCookie(val value: String, val expiresAt: Long)

internal interface SessionStore {
    fun read(): SessionCookie?
    fun write(cookie: SessionCookie?)
}

internal data class Profile(val userId: String, val name: String?, val email: String)

internal class Credentials(val cookie: SessionCookie, val csrfToken: String, val userId: String)

internal interface Account {
    suspend fun restore(): Profile?
    suspend fun requestCode(email: String)
    suspend fun login(email: String, code: String)
    suspend fun saveName(name: String?): Profile
    suspend fun logout()
    suspend fun requestDeletionCode()
    suspend fun deleteAccount(code: String)
}

internal class SessionRepository(
    private val api: IdentityApi,
    private val store: SessionStore,
) : Account {
    // A previous Activity can still be finishing an HTTP call as a new one starts.
    private companion object {
        val mutex = Mutex()
    }
    private var verified: Credentials? = null

    private suspend fun <T> serialized(block: () -> T) =
        withContext(Dispatchers.IO) { mutex.withLock { block() } }

    override suspend fun requestCode(email: String) = serialized { api.requestCode(email) }

    override suspend fun login(email: String, code: String) = serialized {
        verified = null
        store.write(api.login(email, code))
    }

    override suspend fun restore(): Profile? = serialized {
        verified = null
        val cookie = store.read() ?: return@serialized null
        if (cookie.expiresAt <= System.currentTimeMillis()) {
            store.write(null)
            return@serialized null
        }
        val session = authorized { api.session(cookie) }
        verified = Credentials(cookie, session.csrfToken, session.userId)
        Profile(session.userId, session.name, session.email)
    }

    override suspend fun saveName(name: String?) = change { auth ->
        val profile = api.saveName(auth, name)
        Profile(auth.userId, profile.name, profile.email)
    }

    override suspend fun logout() = change { auth ->
        api.logout(auth)
        clear()
    }

    override suspend fun requestDeletionCode() = change(api::requestDeletionCode)

    override suspend fun deleteAccount(code: String) = change { auth ->
        api.deleteAccount(auth, code)
        clear()
    }

    suspend fun <T> request(owner: String, send: (ApiClient, Credentials) -> T): T = change { auth ->
        if (owner != auth.userId) throw kotlinx.coroutines.CancellationException("Account changed")
        send(api.http, auth)
    }

    private suspend fun <T> change(action: (Credentials) -> T) = serialized {
        val auth = verified ?: throw ApiFailure(401)
        if (store.read()?.value != auth.cookie.value) {
            verified = null
            throw ApiFailure(401)
        }
        authorized {
            if (auth.cookie.expiresAt <= System.currentTimeMillis()) throw ApiFailure(401)
            action(auth)
        }
    }

    private fun <T> authorized(action: () -> T): T = try {
        action()
    } catch (e: ApiFailure) {
        if (e.status == 401) clear()
        throw e
    }

    private fun clear() {
        verified = null
        store.write(null)
    }
}

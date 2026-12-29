package ru.fitlix.app

import okhttp3.Credentials
import ru.fitlix.app.identity.IdentityApi

internal fun connectStage(origin: String, password: String): IdentityApi {
    val api = IdentityApi(origin, Credentials.basic("staging", password))
    api.http.call("GET", "health", expected = 200) {}
    return api
}

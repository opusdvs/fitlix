package ru.fitlix.app

import kotlin.math.abs

internal class ServerClock {
    @Volatile private var offsetMillis = 0L

    fun sync(serverMillis: Long, localMillis: Long) {
        // HTTP dates have second precision. Ignore truncation and ordinary transit time.
        val difference = serverMillis - localMillis
        offsetMillis = if (abs(difference) > 2000) difference else 0
    }

    fun now(localMillis: Long = System.currentTimeMillis()) = localMillis + offsetMillis
}

internal val serverClock = ServerClock()

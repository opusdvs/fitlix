package ru.fitlix.app.workouts

import android.content.Context
import androidx.core.content.edit
import ru.fitlix.app.BuildConfig

internal fun deviceRestTimer(context: Context, owner: String): RestTimer {
    val preferences = context.getSharedPreferences("rest", Context.MODE_PRIVATE)
    val key = "${BuildConfig.ORIGIN}/$owner"
    val initial = RestSettings(
        seconds = preferences.getInt("$key/seconds", 60).takeIf { it in RestSettings.durations } ?: 60,
        enabled = preferences.getBoolean("$key/enabled", false),
    )
    return RestTimer(initial) { settings ->
        preferences.edit {
            putInt("$key/seconds", settings.seconds)
            putBoolean("$key/enabled", settings.enabled)
        }
    }
}

package ru.fitlix.app.ui.theme

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.core.content.edit
import ru.fitlix.app.R

internal enum class ThemeMode(val action: String, val icon: Int) {
    Light("Включить светлую тему", R.drawable.theme_light),
    Dark("Включить тёмную тему", R.drawable.theme_dark),
}

internal class ThemePreference(context: Context) {
    private val preferences = context.getSharedPreferences("appearance", Context.MODE_PRIVATE)
    private val saved = preferences.getString("theme", null)
    var mode by mutableStateOf(ThemeMode.entries.firstOrNull { it.name == saved })
        private set

    fun choose(next: ThemeMode) {
        mode = next
        preferences.edit { putString("theme", next.name) }
    }
}

internal val LocalThemePreference = staticCompositionLocalOf<ThemePreference> {
    error("Missing FitlixTheme")
}

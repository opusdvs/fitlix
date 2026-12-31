package ru.fitlix.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import ru.fitlix.app.ui.theme.DarkRhythm
import ru.fitlix.app.ui.theme.LocalThemePreference
import ru.fitlix.app.ui.theme.ThemeMode
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes

@Composable
internal fun ThemeToggle() {
    val preference = LocalThemePreference.current
    val next = if (Colors == DarkRhythm) ThemeMode.Light else ThemeMode.Dark
    IconButton(
        onClick = { preference.choose(next) },
        modifier = Modifier.size(44.dp).background(Colors.soft, Shapes.pill),
    ) {
        Icon(painterResource(next.icon), next.action, tint = Colors.action)
    }
}

package ru.fitlix.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp

// Semantic roles follow web/src/shared/ui/tokens.css (01 Ритм).
internal class RhythmPalette(
    val canvas: Color,
    val surface: Color,
    val soft: Color,
    val hero: Color,
    val track: Color,
    val primary: Color,
    val secondary: Color,
    val meta: Color,
    val action: Color,
    val onAction: Color,
    val onHighlight: Color,
    val tint: Color,
    val ink: Color,
    val subtle: Color,
    val input: Color,
    val editable: Color,
    val focus: Color,
    val selected: Color,
    val onSelected: Color,
    val success: Color,
    val onSuccess: Color,
    val successBackground: Color,
    val error: Color,
    val onError: Color,
    val errorBackground: Color,
) {
    val onHero = Color.White
    val highlight = Color(0xFFBCF974)
}

internal val LightRhythm = RhythmPalette(
    canvas = Color(0xFFF3F6F4), surface = Color.White, soft = Color(0xFFE8F0EC),
    hero = Color(0xFF143D35), track = Color(0xFF437063),
    primary = Color(0xFF162E29), secondary = Color(0xFF536D63), meta = Color(0xFFC0D9CF),
    action = Color(0xFF143D35), onAction = Color.White, onHighlight = Color(0xFF143D35),
    tint = Color(0xFFE4F8E9), ink = Color(0xFF116344),
    subtle = Color(0xFFD7E3DC), input = Color(0xFF80988D),
    editable = Color.White, focus = Color(0xFF116344),
    selected = Color(0xFF143D35), onSelected = Color.White,
    success = Color(0xFF13744C), onSuccess = Color.White, successBackground = Color(0xFFE4F8E9),
    error = Color(0xFFB43926), onError = Color.White, errorBackground = Color(0xFFFFEFEB),
)

internal val DarkRhythm = RhythmPalette(
    canvas = Color(0xFF0C1715), surface = Color(0xFF162824), soft = Color(0xFF233C35),
    hero = Color(0xFF134438), track = Color(0xFF3A6B59),
    primary = Color(0xFFF3FAF6), secondary = Color(0xFFB4CBC2), meta = Color(0xFFCCE4DA),
    action = Color(0xFF8CE5BC), onAction = Color(0xFF0B3127), onHighlight = Color(0xFF10372B),
    tint = Color(0xFF204A3D), ink = Color(0xFFA1F1CC),
    subtle = Color(0xFF38564D), input = Color(0xFF82A89A),
    editable = Color(0xFF10201D), focus = Color(0xFFBCF974),
    selected = Color(0xFF246B54), onSelected = Color.White,
    success = Color(0xFF66E1A5), onSuccess = Color(0xFF093627), successBackground = Color(0xFF20503F),
    error = Color(0xFFFFAA99), onError = Color(0xFF4A160D), errorBackground = Color(0xFF522B28),
)

private val LocalRhythm = staticCompositionLocalOf { LightRhythm }

internal val RhythmColors: RhythmPalette
    @Composable get() = LocalRhythm.current

object RhythmSpace {
    val s2 = 2.dp
    val s4 = 4.dp
    val s8 = 8.dp
    val s12 = 12.dp
    val s16 = 16.dp
    val s20 = 20.dp
    val s24 = 24.dp
    val s32 = 32.dp
    val s40 = 40.dp
    val s48 = 48.dp
    val s56 = 56.dp
    val s64 = 64.dp
    val screen = s16
}

object RhythmShapes {
    val control = RoundedCornerShape(14.dp)
    val field = RoundedCornerShape(10.dp)
    val card = RoundedCornerShape(20.dp)
    val check = RoundedCornerShape(24.dp)
    val pill = RoundedCornerShape(24.dp)
}

private fun RhythmPalette.materialColors(base: ColorScheme) =
    base.copy(
        primary = action, onPrimary = onAction,
        primaryContainer = tint, onPrimaryContainer = ink,
        secondary = ink, onSecondary = surface,
        secondaryContainer = tint, onSecondaryContainer = ink,
        tertiary = highlight, onTertiary = onHighlight,
        background = canvas, onBackground = primary,
        surface = surface, onSurface = primary,
        surfaceVariant = soft, onSurfaceVariant = secondary,
        surfaceContainer = surface, surfaceContainerHigh = surface, surfaceContainerHighest = soft,
        surfaceContainerLow = canvas, surfaceContainerLowest = editable,
        outline = input, outlineVariant = subtle,
        error = error, onError = onError,
        errorContainer = errorBackground, onErrorContainer = error,
    )

private val lightColors = LightRhythm.materialColors(lightColorScheme())
private val darkColors = DarkRhythm.materialColors(darkColorScheme())

private val typography = with(RhythmType) {
    Typography(
        headlineLarge = title, titleLarge = section, titleMedium = number,
        bodyLarge = body, bodyMedium = label, bodySmall = small,
        labelLarge = button, labelMedium = caption, labelSmall = meta,
    )
}

@Composable
fun FitlixTheme(content: @Composable () -> Unit) {
    val context = LocalContext.current
    val preference = remember(context) { ThemePreference(context) }
    val dark = when (preference.mode) {
        ThemeMode.Light -> false
        ThemeMode.Dark -> true
        null -> isSystemInDarkTheme()
    }
    val palette = if (dark) DarkRhythm else LightRhythm
    MaterialTheme(
        colorScheme = if (dark) darkColors else lightColors,
        typography = typography,
        shapes = Shapes(
            small = RhythmShapes.field,
            medium = RhythmShapes.control,
            large = RhythmShapes.card,
        ),
    ) {
        CompositionLocalProvider(
            LocalRhythm provides palette,
            LocalThemePreference provides preference,
            LocalContentColor provides palette.primary,
            content = content,
        )
    }
}

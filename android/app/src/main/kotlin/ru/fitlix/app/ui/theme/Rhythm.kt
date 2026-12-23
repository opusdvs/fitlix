package ru.fitlix.app.ui.theme

import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp

// Semantic roles follow web/src/shared/ui/tokens.css (01 Ритм).
object RhythmColors {
    val canvas = Color(0xFFF3F6F4)
    val surface = Color.White
    val soft = Color(0xFFE8F0EC)
    val hero = Color(0xFF143D35)
    val primary = Color(0xFF162E29)
    val secondary = Color(0xFF536D63)
    val onHero = Color.White
    val meta = Color(0xFFC0D9CF)
    val action = hero
    val onAction = Color.White
    val highlight = Color(0xFFBCF974)
    val onHighlight = action
    val tint = Color(0xFFE4F8E9)
    val ink = Color(0xFF116344)
    val subtle = Color(0xFFD7E3DC)
    val input = Color(0xFF80988D)
    val success = Color(0xFF13744C)
    val onSuccess = Color.White
    val successBackground = tint
    val error = Color(0xFFB43926)
    val errorBackground = Color(0xFFFFEFEB)
}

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

private val colors = with(RhythmColors) {
    lightColorScheme(
        primary = action, onPrimary = onAction,
        secondary = ink, onSecondary = surface,
        secondaryContainer = tint, onSecondaryContainer = ink,
        tertiary = highlight, onTertiary = onHighlight,
        background = canvas, onBackground = primary,
        surface = surface, onSurface = primary,
        surfaceVariant = soft, onSurfaceVariant = secondary,
        outline = input, outlineVariant = subtle,
        error = error, onError = surface,
        errorContainer = errorBackground, onErrorContainer = error,
    )
}

private val typography = with(RhythmType) {
    Typography(
        headlineLarge = title, titleLarge = section, titleMedium = number,
        bodyLarge = body, bodyMedium = label, bodySmall = small,
        labelLarge = button, labelMedium = caption, labelSmall = meta,
    )
}

@Composable
fun FitlixTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = colors,
        typography = typography,
        shapes = Shapes(
            small = RhythmShapes.field,
            medium = RhythmShapes.control,
            large = RhythmShapes.card,
        ),
    ) {
        CompositionLocalProvider(LocalContentColor provides RhythmColors.primary, content = content)
    }
}

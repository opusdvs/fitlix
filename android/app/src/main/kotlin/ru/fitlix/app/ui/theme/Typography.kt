package ru.fitlix.app.ui.theme

import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextMotion
import androidx.compose.ui.unit.sp
import ru.fitlix.app.R

object RhythmType {
    private val manrope = FontFamily(
        listOf(FontWeight.Medium, FontWeight.SemiBold, FontWeight.Bold, FontWeight.ExtraBold).map {
            Font(R.font.manrope, weight = it, variationSettings = FontVariation.Settings(FontVariation.weight(it.weight)))
        },
    )
    private val mono = FontFamily(Font(R.font.ibm_plex_mono_medium, FontWeight.Medium))

    val brand = style(22, 31, FontWeight.ExtraBold, -0.44)
    val title = style(28, 36, FontWeight.ExtraBold, -1.0)
    val section = style(19, 26, FontWeight.ExtraBold, -0.6)
    val number = style(18, 24, FontWeight.ExtraBold, -0.35).copy(fontFeatureSettings = "tnum")
    val body = style(16, 24, FontWeight.Medium, -0.3)
    val button = style(16, 24, FontWeight.ExtraBold, -0.38)
    val label = style(14, 20, FontWeight.Bold, -0.26)
    val small = style(13, 18, FontWeight.SemiBold, -0.13)
    val caption = style(12, 16, FontWeight.Bold, 0.0)
    val meta = style(12, 16, FontWeight.Medium, 0.3).copy(fontFamily = mono)

    private fun style(size: Int, line: Int, weight: FontWeight, tracking: Double) = TextStyle(
        fontFamily = manrope,
        fontWeight = weight,
        fontSize = size.sp,
        lineHeight = line.sp,
        letterSpacing = tracking.sp,
        // Keep fractional Manrope glyph advances, including on mdpi displays.
        textMotion = TextMotion.Animated,
    )
}

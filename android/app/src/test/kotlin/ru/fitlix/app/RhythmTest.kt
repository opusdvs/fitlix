package ru.fitlix.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.junit.Assert.assertEquals
import org.junit.Test
import ru.fitlix.app.ui.theme.DarkRhythm
import ru.fitlix.app.ui.theme.LightRhythm
import ru.fitlix.app.ui.theme.RhythmSpace
import ru.fitlix.app.ui.theme.RhythmType

class RhythmTest {
    @Test
    fun usesRhythmColorsAndMetricsForWorkoutEntry() {
        assertEquals(Color(0xFFF3F6F4), LightRhythm.canvas)
        assertEquals(Color(0xFF143D35), LightRhythm.action)
        assertEquals(Color(0xFFBCF974), LightRhythm.highlight)
        assertEquals(Color(0xFFB43926), LightRhythm.error)
        assertEquals(16.dp, RhythmSpace.screen)
        assertEquals(28.sp, RhythmType.title.fontSize)
        assertEquals(36.sp, RhythmType.title.lineHeight)
        assertEquals(FontWeight.ExtraBold, RhythmType.number.fontWeight)
        assertEquals(18.sp, RhythmType.number.fontSize)
        assertEquals((-0.35).sp, RhythmType.number.letterSpacing)
        assertEquals(12.sp, RhythmType.meta.fontSize)
        assertEquals(0.3.sp, RhythmType.meta.letterSpacing)
    }

    @Test
    fun darkWorkoutUsesDistinctFieldAndCompletionColors() {
        assertEquals(Color(0xFF0C1715), DarkRhythm.canvas)
        assertEquals(Color(0xFF10201D), DarkRhythm.editable)
        assertEquals(Color(0xFF20503F), DarkRhythm.successBackground)
        assertEquals(Color(0xFF66E1A5), DarkRhythm.success)
        assertEquals(Color(0xFF093627), DarkRhythm.onSuccess)
    }
}

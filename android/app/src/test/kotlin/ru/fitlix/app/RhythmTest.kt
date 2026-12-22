package ru.fitlix.app

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import org.junit.Assert.assertEquals
import org.junit.Test
import ru.fitlix.app.ui.theme.RhythmColors
import ru.fitlix.app.ui.theme.RhythmSpace
import ru.fitlix.app.ui.theme.RhythmType

class RhythmTest {
    @Test
    fun usesRhythmColorsAndMetricsForWorkoutEntry() {
        assertEquals(Color(0xFFF3F6F4), RhythmColors.canvas)
        assertEquals(Color(0xFF143D35), RhythmColors.action)
        assertEquals(Color(0xFFBCF974), RhythmColors.highlight)
        assertEquals(Color(0xFFB43926), RhythmColors.error)
        assertEquals(16.dp, RhythmSpace.screen)
        assertEquals(28.sp, RhythmType.title.fontSize)
        assertEquals(36.sp, RhythmType.title.lineHeight)
        assertEquals(FontWeight.ExtraBold, RhythmType.number.fontWeight)
        assertEquals(18.sp, RhythmType.number.fontSize)
        assertEquals((-0.35).sp, RhythmType.number.letterSpacing)
        assertEquals(12.sp, RhythmType.meta.fontSize)
        assertEquals(0.3.sp, RhythmType.meta.letterSpacing)
    }
}

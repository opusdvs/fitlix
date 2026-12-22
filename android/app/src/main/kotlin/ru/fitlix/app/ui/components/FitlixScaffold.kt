package ru.fitlix.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.layout.windowInsetsTopHeight
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import ru.fitlix.app.ui.theme.RhythmColors
import ru.fitlix.app.ui.theme.RhythmSpace

@Composable
fun FitlixScaffold(
    bottomAction: @Composable ColumnScope.() -> Unit,
    modifier: Modifier = Modifier,
    statusBarColor: Color = RhythmColors.canvas,
    fillViewport: Boolean = false,
    content: @Composable ColumnScope.() -> Unit,
) {
    // safeDrawing already includes the IME. Reserve its space once, outside both slots.
    val safe = WindowInsets.safeDrawing
    Column(modifier.fillMaxSize().background(RhythmColors.canvas)) {
        Spacer(Modifier.fillMaxWidth().windowInsetsTopHeight(safe).background(statusBarColor))
        Column(
            Modifier
                .fillMaxSize()
                .windowInsetsPadding(safe.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Bottom)),
        ) {
            val viewport = Modifier.weight(1f).fillMaxWidth()
            val scroll = rememberScrollState()
            if (fillViewport) {
                BoxWithConstraints(viewport) {
                    Column(
                        Modifier.fillMaxWidth().verticalScroll(scroll).heightIn(min = maxHeight),
                        content = content,
                    )
                }
            } else {
                Column(viewport.verticalScroll(scroll), content = content)
            }
            Column(
                Modifier.fillMaxWidth().padding(horizontal = RhythmSpace.screen, vertical = RhythmSpace.s12),
                content = bottomAction,
            )
        }
    }
}

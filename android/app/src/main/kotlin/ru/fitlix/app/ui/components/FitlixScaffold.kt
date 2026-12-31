package ru.fitlix.app.ui.components

import androidx.activity.compose.LocalActivity
import androidx.compose.foundation.ScrollState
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
import androidx.compose.material3.HorizontalDivider
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.core.view.WindowCompat
import ru.fitlix.app.ui.theme.RhythmColors
import ru.fitlix.app.ui.theme.RhythmSpace

@Composable
fun FitlixScaffold(
    modifier: Modifier = Modifier,
    bottomAction: (@Composable ColumnScope.() -> Unit)? = null,
    statusBarColor: Color = RhythmColors.canvas,
    fillViewport: Boolean = false,
    navigationBar: Boolean = false,
    navigationPadding: Dp = 20.dp,
    scroll: ScrollState = rememberScrollState(),
    content: @Composable ColumnScope.() -> Unit,
) {
    // The bottom slot reserves the IME and system bar space once, below the scrollable viewport.
    val safe = WindowInsets.safeDrawing
    val window = LocalActivity.current?.window
    val bottomColor = if (navigationBar) RhythmColors.surface else RhythmColors.canvas
    DisposableEffect(window, statusBarColor, bottomColor) {
        val bars = window?.let { WindowCompat.getInsetsController(it, it.decorView) }
        val status = bars?.isAppearanceLightStatusBars
        val navigation = bars?.isAppearanceLightNavigationBars
        bars?.isAppearanceLightStatusBars = statusBarColor.luminance() > 0.5f
        bars?.isAppearanceLightNavigationBars = bottomColor.luminance() > 0.5f
        onDispose {
            if (status != null) bars.isAppearanceLightStatusBars = status
            if (navigation != null) bars.isAppearanceLightNavigationBars = navigation
        }
    }
    Column(modifier.fillMaxSize().background(RhythmColors.canvas)) {
        Spacer(Modifier.fillMaxWidth().windowInsetsTopHeight(safe).background(statusBarColor))
        Column(
            Modifier
                .fillMaxSize()
                .windowInsetsPadding(safe.only(WindowInsetsSides.Horizontal)),
        ) {
            val viewport = Modifier.weight(1f).fillMaxWidth()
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
                Modifier.fillMaxWidth()
                    .background(bottomColor)
                    .windowInsetsPadding(safe.only(WindowInsetsSides.Bottom)),
            ) {
                if (navigationBar) HorizontalDivider(color = RhythmColors.subtle)
                if (bottomAction != null) Column(
                    Modifier.fillMaxWidth().padding(
                        start = RhythmSpace.screen, end = RhythmSpace.screen,
                        top = if (navigationBar) navigationPadding else RhythmSpace.s12,
                        bottom = if (navigationBar) navigationPadding else RhythmSpace.s16,
                    ),
                    content = bottomAction,
                )
            }
        }
    }
}

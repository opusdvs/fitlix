package ru.fitlix.app.workouts

import androidx.compose.foundation.ScrollState
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.scrollBy
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import androidx.compose.ui.zIndex
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.theme.RhythmColors as C

@Composable
internal fun rememberExerciseOrder(
    blocks: List<EditableBlock>, scroll: ScrollState, move: (String, Int) -> Unit,
): ExerciseOrder {
    val ids = blocks.map { it.id }
    val onMove by rememberUpdatedState(move)
    val order = remember(ids, scroll) { ExerciseOrder(ids, scroll) { id, delta -> onMove(id, delta) } }
    val edge = with(LocalDensity.current) { 48.dp.toPx() }
    LaunchedEffect(order, order.dragging) {
        if (order.dragging) {
            var last = withFrameNanos { it }
            while (order.dragging) {
                val now = withFrameNanos { it }
                val seconds = ((now - last) / 1_000_000_000f).coerceAtMost(.05f)
                last = now
                val speed = order.edgeSpeed(edge)
                if (speed != 0f) scroll.scrollBy(speed * seconds)
            }
        }
    }
    return order
}

internal class ExerciseOrder(
    private val ids: List<String>,
    private val scroll: ScrollState,
    private val onMove: (String, Int) -> Unit,
) {
    // Use handle centres instead of card centres: exercises have different numbers of sets.
    private val centres = FloatArray(ids.size)
    private var expanded by mutableIntStateOf(-1)
    private var from by mutableIntStateOf(-1)
    private var distance by mutableFloatStateOf(0f)
    private var initialScroll = 0
    var viewport = Rect.Zero
    val dragging get() = from >= 0
    private val shift get() = distance + (scroll.value - initialScroll)
    private val target by derivedStateOf {
        if (!dragging) -1 else centres.indices.count { it != from && centres[it] <= centres[from] + shift }
    }

    fun edgeSpeed(edge: Float): Float {
        if (!dragging || viewport.height <= edge * 2) return 0f
        val y = centres[from] - initialScroll + distance
        val delta = y - y.coerceIn(viewport.top + edge, viewport.bottom - edge)
        return delta.coerceIn(-edge, edge) * 9f
    }

    private fun move(index: Int, to: Int) {
        expanded = -1
        if (index != to && index in ids.indices && to in ids.indices) {
            onMove(ids[index], to - index)
        }
    }

    @Composable
    fun Item(index: Int, content: @Composable () -> Unit) {
        val active = index == from
        val marker = index == target && !active
        val modifier = when {
            active -> Modifier.zIndex(1f).graphicsLayer {
                translationY = shift
                alpha = .85f
            }
            marker -> Modifier.drawBehind {
                val y = if (index < from) -6.dp.toPx() else size.height + 6.dp.toPx()
                drawLine(C.ink, Offset(0f, y), Offset(size.width, y), 3.dp.toPx())
            }
            else -> Modifier
        }
        Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) { content() }
    }

    // A folded card has no drag handle, but remains a drop target.
    fun anchor(index: Int): (LayoutCoordinates) -> Unit = {
        if (!dragging) centres[index] = it.positionInRoot().y + scroll.value + it.size.height / 2f
    }

    @Composable
    fun Handle(index: Int, name: String, enabled: Boolean) {
        if (ids.size < 2) return
        IconButton(
            onClick = { expanded = if (expanded == index) -1 else index },
            enabled = enabled,
            modifier = Modifier.size(36.dp, 44.dp)
                .semantics { stateDescription = "Позиция ${index + 1} из ${ids.size}" }
                .onGloballyPositioned(anchor(index))
                .pointerInput(this@ExerciseOrder, enabled) {
                    if (!enabled) return@pointerInput
                    try {
                        detectVerticalDragGestures(
                            onDragStart = {
                                initialScroll = scroll.value
                                distance = 0f
                                from = index
                            },
                            onDragCancel = { from = -1 },
                            onDragEnd = {
                                move(index, target)
                                from = -1
                            },
                        ) { change, amount ->
                            change.consume()
                            distance += amount
                        }
                    } finally {
                        if (from == index) from = -1
                    }
                },
        ) {
            Icon(painterResource(R.drawable.grip), "Переместить упражнение «$name»", tint = C.secondary)
        }
    }

    @Composable
    fun Controls(index: Int, enabled: Boolean) {
        if (expanded != index) return
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FitlixButton("Вверх", { move(index, index - 1) }, Modifier.weight(1f),
                ButtonVariant.SecondaryCompact, enabled && index > 0)
            FitlixButton("Вниз", { move(index, index + 1) }, Modifier.weight(1f),
                ButtonVariant.SecondaryCompact, enabled && index < ids.lastIndex)
        }
    }
}

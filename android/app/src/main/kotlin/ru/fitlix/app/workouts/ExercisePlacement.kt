package ru.fitlix.app.workouts

import android.animation.ValueAnimator
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.offset
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.unit.IntOffset
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

// Stored under the block key so editing a set or scrolling never starts a reorder.
private class Placement(var index: Int, var count: Int) {
    var top = 0f
    val translation = Animatable(0f)
}

@Composable
internal fun Modifier.exercisePlacement(index: Int, count: Int, droppedAt: Float): Modifier {
    val placement = remember { Placement(index, count) }
    val scope = rememberCoroutineScope()
    return onPlaced { layout ->
        val top = layout.positionInParent().y
        val moved = index != placement.index && count == placement.count
        val delta = placement.top - top
        placement.index = index
        placement.count = count
        placement.top = top
        if (moved && ValueAnimator.areAnimatorsEnabled()) {
            val offset = placement.translation
            scope.launch(start = CoroutineStart.UNDISPATCHED) {
                offset.snapTo(offset.value + delta + droppedAt)
                offset.animateTo(0f, tween(240))
            }
        }
    }.offset { IntOffset(0, placement.translation.value.roundToInt()) }
}

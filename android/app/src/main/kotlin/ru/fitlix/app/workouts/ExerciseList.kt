package ru.fitlix.app.workouts

import android.animation.ValueAnimator
import androidx.compose.animation.*
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.rememberTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import ru.fitlix.app.home.Diary
import kotlin.math.roundToInt

private data class Rows(val blocks: List<EditableBlock>, val order: ExerciseOrder)

@Composable
internal fun ExerciseList(
    diary: Diary, blocks: List<EditableBlock>, order: ExerciseOrder,
    content: @Composable (EditableBlock, Int, ExerciseOrder, Boolean) -> Unit,
) {
    val animate = ValueAnimator.areAnimatorsEnabled()
    val distance = with(LocalDensity.current) { 8.dp.roundToPx() }
    val scope = rememberCoroutineScope()
    var firstAdded by remember { mutableStateOf(diary.addedExerciseIds.firstOrNull()) }
    LaunchedEffect(diary) { diary.exercisesShown() }
    val state = remember {
        val existing = if (animate) blocks.filterNot { it.id in diary.addedExerciseIds } else blocks
        MutableTransitionState(Rows(existing, order))
    }
    state.targetState = Rows(blocks, order)
    val transition = rememberTransition(state, label = "Exercises")
    val previous = transition.currentState
    // Keep a disabled card only until the gap closes. Edits always use the current draft.
    val visible = blocks.toMutableList()
    if (animate && previous.blocks.size > blocks.size) {
        previous.blocks.forEachIndexed { index, block ->
            if (block.id !in order.ids) visible.add(index.coerceAtMost(visible.size), block)
        }
    }
    if (visible.isEmpty()) return
    Column {
        for (block in visible) key(block.id) {
            val current = order.ids.indexOf(block.id)
            val present = current >= 0
            val owner = if (present) order else previous.order
            val index = if (present) current else owner.ids.indexOf(block.id)
            val reveal = if (block.id != firstAdded) Modifier else Modifier.onGloballyPositioned {
                firstAdded = null
                val top = it.positionInRoot().y
                if (top + it.size.height > order.viewport.bottom) {
                    val target = order.scroll.value + (top - order.viewport.top).roundToInt()
                    scope.launch { order.scroll.scrollTo(target) }
                }
            }
            transition.AnimatedVisibility(
                visible = { rows -> rows.blocks.any { it.id == block.id } },
                modifier = if (present) with(order) { reveal.exerciseItem(index) }
                    else Modifier.clearAndSetSemantics {},
                enter = if (animate) fadeIn(tween(180)) + slideInVertically(tween(180)) { distance }
                    else EnterTransition.None,
                exit = if (animate) fadeOut(tween(200)) + shrinkVertically(tween(200), Alignment.Top)
                    else ExitTransition.None,
            ) {
                // The gap shrinks with the outgoing card, down to the last pixel.
                val gap = if (block === visible.last()) 0.dp else 12.dp
                Column(Modifier.padding(bottom = gap), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    content(block, index, owner, present)
                }
            }
        }
    }
}

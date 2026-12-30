package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import ru.fitlix.app.home.count
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

internal class RemovedResult(private val block: EditableBlock, private val index: Int, lineId: String?) {
    private val position = block.lines.indexOfFirst { it.id == lineId }
    private val line = block.lines.getOrNull(position)
    val title = if (line == null) "Упражнение удалено" else "Подход ${position + 1} удалён"
    val detail = buildString {
        append(block.exercise.name)
        if (line != null) {
            val prefix = if (block.exercise.isBodyweight && line.first.isNotEmpty()) "+" else ""
            append(" · $prefix${line.first.ifEmpty { "—" }} кг × ${line.second.ifEmpty { "—" }}")
        } else if (!block.cardio) {
            append(" · " + count(block.lines.size, "подход", "подхода", "подходов"))
        }
    }

    fun removeFrom(draft: Draft): Draft = if (line == null) {
        draft.copy(blocks = draft.blocks.filterNot { it.id == block.id })
    } else draft.change(block.id) { current ->
        current.copy(lines = current.lines.filterNot { it.id == line.id })
    }

    // Merge into the latest draft so edits made since removal survive.
    fun restore(draft: Draft): Draft {
        if (line != null) return draft.change(block.id) { current ->
            if (current.lines.any { it.id == line.id }) current
            else current.copy(lines = current.lines.toMutableList().apply { add(position.coerceAtMost(size), line) })
        }
        if (draft.blocks.any { it.id == block.id }) return draft
        return draft.copy(blocks = draft.blocks.toMutableList().apply { add(index.coerceAtMost(size), block) })
    }
}

@Composable
internal fun UndoRemoval(result: RemovedResult, enabled: Boolean, undo: () -> Unit) {
    Row(Modifier.fillMaxWidth().background(C.hero, S.control)
        .padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
            verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(result.title, style = T.label, color = C.onHero)
            Text(result.detail, style = T.small, color = C.meta, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        FitlixButton("Отменить", undo, Modifier.width(108.dp), ButtonVariant.HighlightCompact, enabled)
    }
}

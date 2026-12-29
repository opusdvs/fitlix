package ru.fitlix.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

@Composable
internal fun Notice(title: String, message: String, warning: Boolean = false) {
    Column(
        Modifier.fillMaxWidth().background(if (warning) Colors.errorBackground else Colors.tint, Shapes.card)
            .padding(Space.s12),
        verticalArrangement = Arrangement.spacedBy(Space.s8),
    ) {
        Text(title, style = Type.button, color = if (warning) Colors.error else Colors.ink)
        Text(message, style = Type.label, color = Colors.primary)
    }
}

enum class BadgeTone { Neutral, Success, Error }

@Composable
fun FitlixBadge(label: String, modifier: Modifier = Modifier, tone: BadgeTone = BadgeTone.Neutral) {
    val (background, foreground) = when (tone) {
        BadgeTone.Neutral -> Colors.tint to Colors.ink
        BadgeTone.Success -> Colors.successBackground to Colors.success
        BadgeTone.Error -> Colors.errorBackground to Colors.error
    }
    Box(
        modifier
            .background(background, Shapes.pill)
            .heightIn(min = 28.dp)
            .padding(horizontal = Space.s12, vertical = Space.s4),
        contentAlignment = Alignment.Center,
    ) {
        Text(label, color = foreground, style = Type.caption)
    }
}

@Composable
fun FitlixDayCell(
    day: Int,
    dateLabel: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    today: Boolean = false,
    future: Boolean = false,
    selected: Boolean = false,
    marked: Boolean = false,
    planned: Boolean = false,
    enabled: Boolean = true,
    readOnly: Boolean = false,
) {
    val (background, foreground) = when {
        !enabled -> Colors.soft to Colors.secondary
        selected -> Colors.selected to Colors.onSelected
        marked -> Colors.tint to Colors.ink
        future -> Colors.surface to Colors.secondary
        else -> Colors.surface to Colors.primary
    }
    val description = listOfNotNull(
        dateLabel,
        if (today) stringResource(R.string.day_today) else null,
        if (future) stringResource(R.string.day_future) else null,
        if (marked) stringResource(R.string.day_marked) else null,
        if (planned) stringResource(R.string.day_planned) else null,
    ).joinToString()
    val source = remember { MutableInteractionSource() }
    val outline = when {
        today && selected -> Modifier.border(2.dp, Colors.highlight, Shapes.field)
        today -> Modifier.border(1.5.dp, Colors.focus, Shapes.field)
        else -> Modifier
    }
    Box(
        modifier
            .width(44.dp)
            .heightIn(min = 44.dp)
            .clip(Shapes.field)
            .background(background)
            .then(outline)
            .focusOutline(source, Shapes.field)
            .semantics { contentDescription = description }
            .then(if (readOnly) Modifier else Modifier.selectable(
                selected = selected,
                enabled = enabled,
                role = Role.Button,
                interactionSource = source,
                onClick = onClick,
            )),
        contentAlignment = Alignment.Center,
    ) {
        Text(day.toString(), Modifier.padding(vertical = Space.s12), color = foreground, style = Type.label)
        Row(
            Modifier.align(Alignment.BottomCenter).padding(bottom = Space.s4),
            horizontalArrangement = Arrangement.spacedBy(Space.s4),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (marked) Spacer(Modifier.size(Space.s4).background(foreground, CircleShape))
            if (planned) Spacer(Modifier.size(6.dp).border(1.5.dp, foreground, CircleShape))
        }
    }
}

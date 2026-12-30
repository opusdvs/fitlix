package ru.fitlix.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalMinimumInteractiveComponentSize
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

enum class ButtonVariant { Primary, PrimaryCompact, Secondary, SecondaryCompact, Highlight, HighlightCompact, Quiet, Warning, WarningLarge, Danger }

@Composable
fun FitlixButton(
    label: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    variant: ButtonVariant = ButtonVariant.Primary,
    enabled: Boolean = true,
    trailingIcon: (@Composable () -> Unit)? = null,
    icon: (@Composable () -> Unit)? = null,
) {
    val (background, foreground) = when (variant) {
        ButtonVariant.Primary, ButtonVariant.PrimaryCompact -> Colors.action to Colors.onAction
        ButtonVariant.Secondary, ButtonVariant.SecondaryCompact -> Colors.tint to Colors.ink
        ButtonVariant.Highlight, ButtonVariant.HighlightCompact -> Colors.highlight to Colors.onHighlight
        ButtonVariant.Quiet -> Colors.soft to Colors.action
        ButtonVariant.Warning, ButtonVariant.WarningLarge -> Colors.errorBackground to Colors.error
        ButtonVariant.Danger -> Colors.error to Colors.onError
    }
    val compact = variant == ButtonVariant.Quiet || variant == ButtonVariant.Warning ||
        variant == ButtonVariant.SecondaryCompact || variant == ButtonVariant.PrimaryCompact || variant == ButtonVariant.HighlightCompact
    val shape = if (compact && variant != ButtonVariant.PrimaryCompact) Shapes.field else Shapes.control
    val source = remember { MutableInteractionSource() }
    CompositionLocalProvider(LocalMinimumInteractiveComponentSize provides 44.dp) {
        Button(
            onClick = onClick,
            modifier = modifier.heightIn(min = if (compact) 44.dp else 52.dp).focusOutline(source, shape),
            enabled = enabled,
            shape = shape,
            colors = ButtonDefaults.buttonColors(
                containerColor = background,
                contentColor = foreground,
                disabledContainerColor = Colors.soft,
                disabledContentColor = Colors.secondary,
            ),
            interactionSource = source,
            contentPadding = PaddingValues(horizontal = if (variant == ButtonVariant.Quiet) Space.s16 else Space.s12, vertical = Space.s8),
        ) {
            if (icon != null) {
                icon()
                Spacer(Modifier.width(Space.s8))
            }
            Text(label, style = if (compact) Type.label else Type.button, textAlign = TextAlign.Center)
            if (trailingIcon != null) {
                Spacer(Modifier.width(Space.s8))
                trailingIcon()
            }
        }
    }
}

@Composable
internal fun RhythmIcon(resource: Int, modifier: Modifier = Modifier) {
    Box(modifier.size(18.dp), contentAlignment = Alignment.Center) {
        Icon(painterResource(resource), contentDescription = null)
    }
}

@Composable
fun FitlixCheckbox(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
) {
    val source = remember { MutableInteractionSource() }
    Box(
        modifier
            .size(44.dp)
            .alpha(if (enabled) 1f else 0.6f)
            .clip(Shapes.check)
            .focusOutline(source, Shapes.check)
            .semantics { contentDescription = label }
            .toggleable(
                value = checked,
                enabled = enabled,
                role = Role.Checkbox,
                interactionSource = source,
                onValueChange = onCheckedChange,
            ),
        contentAlignment = Alignment.Center,
    ) {
        CheckMark(checked)
    }
}

@Composable
internal fun CheckMark(checked: Boolean) {
    Box(
        Modifier.size(34.dp)
            .background(if (checked) Colors.success else Colors.editable, Shapes.check)
            .border(1.dp, if (checked) Color.Transparent else Colors.input, Shapes.check),
        contentAlignment = Alignment.Center,
    ) {
        if (checked) {
            Icon(painterResource(R.drawable.check), contentDescription = null, tint = Colors.onSuccess)
        }
    }
}

@Composable
internal fun Modifier.focusOutline(source: MutableInteractionSource, shape: Shape): Modifier {
    val focused by source.collectIsFocusedAsState()
    return if (focused) border(2.dp, Colors.success, shape) else this
}

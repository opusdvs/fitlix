package ru.fitlix.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.error
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.flow.collectLatest
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

enum class NumberFieldStatus { Default, Current, Done }

@Composable
fun FitlixTextField(
    label: String,
    state: TextFieldState,
    modifier: Modifier = Modifier,
    placeholder: String = "",
    error: String? = null,
    enabled: Boolean = true,
    keyboardType: KeyboardType = KeyboardType.Text,
) {
    Field(
        label, state, modifier, placeholder, error, enabled, keyboardType,
        numberStatus = null,
    )
}

@Composable
fun FitlixNumberField(
    label: String,
    state: TextFieldState,
    modifier: Modifier = Modifier,
    status: NumberFieldStatus = NumberFieldStatus.Default,
    decimal: Boolean = true,
    error: String? = null,
    enabled: Boolean = true,
) {
    Field(
        label, state, modifier, "", error, enabled,
        keyboardType = if (decimal) KeyboardType.Decimal else KeyboardType.Number,
        numberStatus = status,
    )
}

@Composable
private fun Field(
    label: String,
    state: TextFieldState,
    modifier: Modifier,
    placeholder: String,
    error: String?,
    enabled: Boolean,
    keyboardType: KeyboardType,
    numberStatus: NumberFieldStatus?,
) {
    var focused by remember { mutableStateOf(false) }
    val number = numberStatus != null
    val editing = focused && number
    val done = numberStatus == NumberFieldStatus.Done
    val outlined = focused || numberStatus == NumberFieldStatus.Current
    val background = when {
        !enabled -> Colors.soft
        error != null -> Colors.surface
        editing -> Colors.tint
        done -> Colors.successBackground
        else -> Colors.surface
    }
    val border = when {
        error != null -> Colors.error
        editing -> Colors.ink
        outlined -> Colors.action
        done -> Color.Transparent
        else -> Colors.input
    }
    val foreground = when {
        !enabled -> Colors.secondary
        error != null -> Colors.error
        else -> Colors.primary
    }
    val style = if (number) Type.number.copy(textAlign = TextAlign.Center) else Type.body
    Column(modifier, verticalArrangement = Arrangement.spacedBy(Space.s4)) {
        if (!number) {
            Text(label, Modifier.clearAndSetSemantics {}, color = Colors.secondary, style = Type.small)
        }
        BasicTextField(
            state = state,
            modifier = Modifier
                .fillMaxWidth()
                .keepVisible(focused)
                .onFocusChanged { focused = it.isFocused }
                .semantics {
                    contentDescription = label
                    if (error != null) error(error)
                }
                .background(background, Shapes.field)
                .border(if (outlined) 2.dp else 1.dp, border, Shapes.field),
            lineLimits = TextFieldLineLimits.SingleLine,
            enabled = enabled,
            textStyle = style.copy(color = foreground),
            cursorBrush = SolidColor(Colors.action),
            keyboardOptions = KeyboardOptions(keyboardType = keyboardType, imeAction = ImeAction.Done),
            decorator = { input ->
                Box(
                    Modifier
                        .heightIn(min = if (number) 44.dp else Space.s48)
                        .padding(horizontal = if (number) Space.s4 else Space.s12, vertical = Space.s8),
                    contentAlignment = if (number) Alignment.Center else Alignment.CenterStart,
                ) {
                    if (state.text.isEmpty() && placeholder.isNotEmpty()) {
                        Text(placeholder, color = Colors.secondary, style = style)
                    }
                    input()
                }
            },
        )
        if (error != null) Text(error, style = Type.small, color = Colors.error)
    }
}

// Request the full field, including its border, after the scroll viewport has resized.
@Composable
internal fun Modifier.keepVisible(focused: Boolean): Modifier {
    val requester = remember { BringIntoViewRequester() }
    val ime = WindowInsets.ime
    val density = LocalDensity.current
    LaunchedEffect(focused, density, ime) {
        if (focused) {
            snapshotFlow { ime.getBottom(density) }.collectLatest {
                withFrameNanos { }
                requester.bringIntoView()
            }
        }
    }
    return bringIntoViewRequester(requester)
}

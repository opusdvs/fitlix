package ru.fitlix.app.ui.components

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.input.TextFieldLineLimits
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.onFocusChanged
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

// Keep IME composition and cursor local. Only the exact input string belongs to the draft.
@Composable
internal fun DiaryInput(
    value: String, label: String, modifier: Modifier = Modifier,
    hint: String = "", numeric: Boolean = false, decimal: Boolean = false,
    done: Boolean = false, invalid: Boolean = false, multiline: Boolean = false,
    enabled: Boolean = true, focus: (Boolean) -> Unit = {}, change: (String) -> Unit,
) {
    val field = remember { TextFieldState(value) }
    val onChange by rememberUpdatedState(change)
    val external by rememberUpdatedState(value)
    LaunchedEffect(value) {
        if (value != field.text.toString()) field.setTextAndPlaceCursorAtEnd(value)
    }
    LaunchedEffect(field) {
        snapshotFlow { field.text.toString() }.collect { if (it != external) onChange(it) }
    }
    var focused by remember { mutableStateOf(false) }
    // A Back or Stop can remove a field before its last snapshotFlow emission.
    fun commitInput() {
        val text = field.text.toString()
        if (text != external) onChange(text)
    }
    DisposableEffect(field) {
        onDispose { if (focused) commitInput() }
    }
    val color = when {
        invalid -> C.error
        focused -> C.ink
        done -> C.tint
        else -> C.input
    }
    val style = if (numeric) T.number.copy(textAlign = TextAlign.Center) else T.body
    BasicTextField(
        state = field,
        modifier = modifier.keepVisible(focused).onFocusChanged {
            if (it.isFocused != focused) {
                if (!it.isFocused) commitInput()
                focused = it.isFocused
                focus(focused)
            }
        }.semantics {
            contentDescription = label
            if (invalid) error("Проверьте значение")
        }.background(if (done && !focused) C.tint else C.surface, S.field)
            .border(if (focused) 2.dp else 1.dp, color, S.field),
        textStyle = style.copy(color = C.primary),
        enabled = enabled, lineLimits = if (multiline) TextFieldLineLimits.MultiLine() else TextFieldLineLimits.SingleLine,
        cursorBrush = SolidColor(C.action),
        keyboardOptions = KeyboardOptions(keyboardType = when {
            decimal -> KeyboardType.Decimal
            numeric -> KeyboardType.Number
            else -> KeyboardType.Text
        }),
        decorator = { input ->
            Box(
                Modifier.heightIn(min = 48.dp).padding(horizontal = if (numeric) 4.dp else 12.dp, vertical = 8.dp),
                contentAlignment = if (numeric) Alignment.Center else Alignment.CenterStart,
            ) {
                if (field.text.isEmpty() && hint.isNotEmpty()) Text(hint, color = C.secondary, style = T.small)
                input()
            }
        },
    )
}

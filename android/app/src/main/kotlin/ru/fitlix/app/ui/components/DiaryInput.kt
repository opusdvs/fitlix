package ru.fitlix.app.ui.components

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardOptions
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

@Composable
internal fun FieldGroup(label: String, content: @Composable ColumnScope.() -> Unit) {
    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text(label, color = C.secondary, style = T.small)
        content()
    }
}

@Composable
internal fun DiaryInput(
    value: String, label: String, modifier: Modifier = Modifier,
    hint: String = "", numeric: Boolean = false, decimal: Boolean = false,
    done: Boolean = false, invalid: Boolean = false, multiline: Boolean = false,
    metric: Boolean = false, enabled: Boolean = true, focus: (Boolean) -> Unit = {},
    contentPadding: PaddingValues = PaddingValues(horizontal = if (numeric && !metric) 4.dp else 12.dp, vertical = 8.dp),
    change: (String) -> Unit,
) {
    var focused by remember { mutableStateOf(false) }
    val color = when {
        invalid -> C.error
        focused -> C.focus
        done -> C.successBackground
        else -> C.input
    }
    val compact = numeric && !metric
    val style = if (compact) T.number.copy(textAlign = TextAlign.Center) else T.body
    // Back or onStop can dispose the editor before snapshotFlow emits. Deliver edits synchronously.
    @Suppress("DEPRECATION")
    BasicTextField(
        value = value,
        onValueChange = change,
        modifier = modifier.keepVisible(focused).onFocusChanged {
            if (it.isFocused != focused) {
                focused = it.isFocused
                focus(focused)
            }
        }.semantics {
            contentDescription = label
            if (invalid) error("Проверьте значение")
        }.background(if (done && !focused) C.successBackground else C.editable, S.field)
            .border(if (focused) 2.dp else 1.dp, color, S.field),
        textStyle = style.copy(color = C.primary),
        enabled = enabled, singleLine = !multiline,
        cursorBrush = SolidColor(C.action),
        keyboardOptions = KeyboardOptions(keyboardType = when {
            decimal -> KeyboardType.Decimal
            numeric -> KeyboardType.Number
            else -> KeyboardType.Text
        }),
        decorationBox = { input ->
            Box(
                Modifier.heightIn(min = if (compact) 44.dp else 48.dp).padding(contentPadding),
                contentAlignment = if (compact) Alignment.Center else Alignment.CenterStart,
            ) {
                if (value.isEmpty() && hint.isNotEmpty()) Text(hint, color = C.secondary, style = style)
                input()
            }
        },
    )
}

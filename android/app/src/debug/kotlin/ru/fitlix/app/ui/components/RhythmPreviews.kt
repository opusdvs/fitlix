package ru.fitlix.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.tooling.preview.Preview
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.ui.theme.RhythmSpace as Space

@Preview(name = "Действия и статусы", widthDp = 390)
@Composable
private fun ActionsPreview() = FitlixTheme {
    Surface {
        Column(Modifier.padding(Space.screen), verticalArrangement = Arrangement.spacedBy(Space.s12)) {
            FitlixButton("Начать тренировку", {}, Modifier.fillMaxWidth())
            FitlixButton("Отменить", {}, variant = ButtonVariant.Secondary)
            FitlixButton("Повторить тренировку", {}, variant = ButtonVariant.Highlight)
            FitlixButton("Сохранить", {}, enabled = false)
            Row(horizontalArrangement = Arrangement.spacedBy(Space.s8)) {
                FitlixBadge("Сохраняем")
                FitlixBadge("Сохранено", tone = BadgeTone.Success)
                FitlixBadge("Ошибка", tone = BadgeTone.Error)
            }
        }
    }
}

@Preview(name = "Ввод результата", widthDp = 390)
@Composable
private fun InputsPreview() = FitlixTheme {
    val focus = remember { FocusRequester() }
    Surface {
        Column(Modifier.padding(Space.screen), verticalArrangement = Arrangement.spacedBy(Space.s12)) {
            FitlixTextField("Название", rememberTextFieldState(), placeholder = "Тренировка")
            FitlixTextField("Название", rememberTextFieldState("Грудь и кардио"))
            FitlixTextField("Код из письма", rememberTextFieldState("465 213"), error = "Неверный код")
            FitlixTextField("Название", rememberTextFieldState(), enabled = false)
            Row(horizontalArrangement = Arrangement.spacedBy(Space.s8)) {
                FitlixNumberField("Вес", rememberTextFieldState("60"), Modifier.weight(1f))
                FitlixNumberField("Вес", rememberTextFieldState("70"), Modifier.weight(1f).focusRequester(focus))
                FitlixNumberField("Вес", rememberTextFieldState("80"), Modifier.weight(1f), status = NumberFieldStatus.Done)
                FitlixCheckbox("Подход 1", false, {})
                FitlixCheckbox("Подход 2", true, {})
            }
            FitlixNumberField("Вес", rememberTextFieldState("-1"), error = "Проверьте вес")
        }
    }
    LaunchedEffect(Unit) { focus.requestFocus() }
}

@Preview(name = "Дни календаря", showBackground = true)
@Composable
private fun CalendarPreview() = FitlixTheme {
    Row(horizontalArrangement = Arrangement.spacedBy(Space.s4)) {
        FitlixDayCell(14, "14 декабря", {})
        FitlixDayCell(15, "15 декабря", {}, marked = true)
        FitlixDayCell(16, "16 декабря", {}, selected = true)
        FitlixDayCell(17, "17 декабря", {}, planned = true, marked = true)
        FitlixDayCell(18, "18 декабря", {}, today = true)
        FitlixDayCell(18, "18 декабря", {}, today = true, marked = true)
        FitlixDayCell(19, "19 декабря", {}, future = true, planned = true)
    }
}

package ru.fitlix.app

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOff
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import org.junit.Rule
import org.junit.Test
import ru.fitlix.app.ui.components.BadgeTone
import ru.fitlix.app.ui.components.FitlixBadge
import ru.fitlix.app.ui.components.FitlixDayCell
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixCheckbox
import ru.fitlix.app.ui.theme.FitlixTheme

class ControlsTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun completionCanBeToggledAndControlsAvailabilityOfSave() {
        compose.setContent {
            FitlixTheme {
                var done by remember { mutableStateOf(false) }
                Column {
                    FitlixCheckbox("Подход выполнен", done, { done = it })
                    FitlixButton("Сохранить", onClick = { done = false }, enabled = done)
                }
            }
        }

        val check = compose.onNodeWithContentDescription("Подход выполнен")
        val save = compose.onNodeWithText("Сохранить")
        check.assertIsOff()
        save.assertIsNotEnabled()
        check.performClick().assertIsOn()
        save.performClick()
        check.assertIsOff()
    }

    @Test
    fun selectingTodayKeepsBothWorkoutMarkersAccessible() {
        compose.setContent {
            FitlixTheme {
                var selected by remember { mutableStateOf(false) }
                Column {
                    FitlixDayCell(
                        day = 18, dateLabel = "18 декабря", today = true,
                        marked = true, planned = true, selected = selected,
                        onClick = { selected = true },
                    )
                    if (selected) FitlixBadge("Сохранено", tone = BadgeTone.Success)
                }
            }
        }

        compose.onNodeWithContentDescription("18 декабря, сегодня, есть тренировка, есть план")
            .performClick()
            .assertIsSelected()
        compose.onNodeWithText("Сохранено").assertIsDisplayed()
    }
}

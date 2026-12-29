package ru.fitlix.app

import android.content.res.Configuration
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toPixelMap
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import ru.fitlix.app.ui.components.FitlixCheckbox
import ru.fitlix.app.ui.components.FitlixDayCell
import ru.fitlix.app.ui.components.FitlixNumberField
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.components.NumberFieldStatus
import ru.fitlix.app.ui.theme.FitlixTheme

class FieldsTest {
    @get:Rule
    val compose = createComposeRule()

    @Test
    fun systemNightModeRecolorsTheSelectedDayAndKeepsWorkoutInput() {
        var night by mutableStateOf(Configuration.UI_MODE_NIGHT_NO)
        val date = "21 декабря, есть тренировка, есть план"
        compose.setContent {
            val config = Configuration(LocalConfiguration.current).apply {
                uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or night
            }
            CompositionLocalProvider(LocalConfiguration provides config) {
                FitlixTheme {
                    var done by remember { mutableStateOf(false) }
                    Column {
                        FitlixDayCell(21, "21 декабря", {}, selected = true, marked = true, planned = true)
                        FitlixCheckbox("Подход выполнен", done, { done = it })
                        FitlixNumberField("Вес, кг", rememberTextFieldState())
                    }
                }
            }
        }
        fun checkDay(expected: Color) {
            val day = compose.onNodeWithContentDescription(date).captureToImage().toPixelMap()
            assertEquals(expected, day[day.width / 2, day.height / 6])
        }
        checkDay(Color(0xFF143D35))
        val done = compose.onNodeWithContentDescription("Подход выполнен")
        val weight = compose.onNodeWithContentDescription("Вес, кг")
        done.performClick()
        weight.performClick().performTextReplacement("92,5")
        compose.runOnIdle { night = Configuration.UI_MODE_NIGHT_YES }
        checkDay(Color(0xFF246B54))
        weight.assertIsFocused().assertTextEquals("92,5")
        done.assertIsOn()
        compose.runOnIdle { night = Configuration.UI_MODE_NIGHT_NO }
        checkDay(Color(0xFF143D35))
        weight.assertIsFocused().assertTextEquals("92,5")
        done.assertIsOn()
    }

    @Test
    fun completedWeightRemainsEditableWithoutReformattingDecimals() {
        compose.setContent {
            FitlixTheme {
                FitlixNumberField("Вес, кг", rememberTextFieldState("60"), status = NumberFieldStatus.Done)
            }
        }
        val field = compose.onNodeWithContentDescription("Вес, кг")
        field.performClick().assertIsFocused()
        for (value in listOf("62,", "62,5", "62.5", "")) {
            field.performTextReplacement(value)
            field.assertTextEquals(value)
        }
    }

    @Test
    fun errorIsAssociatedWithFieldAndExplainedInText() {
        compose.setContent {
            FitlixTheme {
                Column {
                    FitlixTextField("Код из письма", rememberTextFieldState("123"), error = "Неверный код")
                    FitlixTextField("Название", rememberTextFieldState(), enabled = false)
                }
            }
        }
        compose.onNodeWithContentDescription("Код из письма")
            .assert(SemanticsMatcher.expectValue(SemanticsProperties.Error, "Неверный код"))
        compose.onNodeWithText("Неверный код").assertIsDisplayed()
        compose.onNodeWithContentDescription("Название").assertIsNotEnabled()
    }
}

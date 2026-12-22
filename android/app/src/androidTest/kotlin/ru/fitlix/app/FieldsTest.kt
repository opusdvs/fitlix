package ru.fitlix.app

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.test.SemanticsMatcher
import androidx.compose.ui.test.assert
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsFocused
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.assertTextEquals
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performTextReplacement
import org.junit.Rule
import org.junit.Test
import ru.fitlix.app.ui.components.FitlixNumberField
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.components.NumberFieldStatus
import ru.fitlix.app.ui.theme.FitlixTheme

class FieldsTest {
    @get:Rule
    val compose = createComposeRule()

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

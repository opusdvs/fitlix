package ru.fitlix.app.calendar

import android.animation.ValueAnimator
import androidx.compose.runtime.collectAsState
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import org.junit.*
import org.junit.Assert.*
import ru.fitlix.app.TestDiary
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.home.Diary
import ru.fitlix.app.home.Page
import ru.fitlix.app.ui.theme.FitlixTheme
import java.time.LocalDate

class ExerciseMotionTest {
    @get:Rule val compose = createComposeRule()
    private val scope = MainScope()
    @After fun close() { scope.cancel() }

    private val diary = Diary(TestDiary(), scope) { fail() }

    @Before fun openPlan() {
        val today = LocalDate.now()
        compose.runOnIdle {
            diary.openCalendar(today)
            diary.calendar.create()
            diary.calendar.add(listOf(
                Exercise("3", "Жим ногами", "strength", false, "legs"),
                Exercise("2", "Бег", "cardio", false),
            ))
        }
        compose.setContent {
            if (diary.state.collectAsState().value.page == Page.Calendar) {
                val state = diary.calendar.state.collectAsState().value
                FitlixTheme { PlanEditor(diary, state, state.form!!, today) }
            }
        }
        compose.waitForIdle()
    }

    private fun advanceToTransition() {
        compose.mainClock.advanceTimeByFrame()
        compose.waitForIdle()
        compose.mainClock.advanceTimeBy(80)
    }

    @Test fun changingOrderMovesTheSameExerciseToItsNewPosition() {
        val handle = compose.onNodeWithContentDescription("Переместить упражнение «Жим ногами»")
        fun top() = handle.fetchSemanticsNode().boundsInRoot.top
        val minutes = compose.onNodeWithContentDescription("Бег, Время, мин, 1")
        minutes.performTextInput("15")
        handle.performClick()
        val start = top()
        compose.mainClock.autoAdvance = false
        compose.onNodeWithText("Вниз").performClick()
        advanceToTransition()
        val during = top()
        compose.mainClock.advanceTimeBy(400)
        val end = top()
        handle.assertIsFocused()
        minutes.assertTextEquals("15")
        assertTrue("Start $start, end $end", end > start)
        if (ValueAnimator.areAnimatorsEnabled()) {
            assertTrue("Start $start, during $during, end $end", during > start && during < end)
        } else {
            assertEquals(end, during, 0f)
        }
    }

    @Test fun removingACardClosesTheGapAndImmediatelyHidesItsActions() {
        val next = compose.onNodeWithContentDescription("Убрать из плана «Бег»")
        fun top() = next.fetchSemanticsNode().boundsInRoot.top
        val start = top()
        val remove = compose.onNodeWithContentDescription("Убрать из плана «Жим ногами»")
        compose.mainClock.autoAdvance = false
        remove.performClick()
        advanceToTransition()
        remove.assertDoesNotExist()
        val during = top()
        compose.mainClock.advanceTimeBy(400)
        val end = top()
        assertTrue("Start $start, end $end", start > end)
        if (ValueAnimator.areAnimatorsEnabled()) {
            assertTrue("Start $start, during $during, end $end", during < start && during > end)
        } else {
            assertEquals(end, during, 0f)
        }
    }

    @Test fun returningFromCatalogAnimatesOnlyNewCards() {
        val first = compose.onNodeWithContentDescription("Убрать из плана «Жим ногами»")
        compose.runOnIdle { diary.openPlanCatalog() }
        first.assertDoesNotExist()
        compose.mainClock.autoAdvance = false
        compose.runOnIdle {
            diary.select(diary.state.value.catalog.data!!.exercises.single())
            diary.addSelected()
        }
        advanceToTransition()
        val added = compose.onNodeWithContentDescription("Убрать из плана «Приседания»")
        // The editor can scroll to reveal the added exercise on a small screen.
        fun distance() = added.fetchSemanticsNode().positionInRoot.y - first.fetchSemanticsNode().positionInRoot.y
        val during = distance()
        compose.mainClock.advanceTimeBy(400)
        val end = distance()
        added.assertIsDisplayed()
        if (ValueAnimator.areAnimatorsEnabled()) {
            assertTrue("During $during, end $end", during > end)
        } else {
            assertEquals(end, during, 0f)
        }
    }
}

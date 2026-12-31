package ru.fitlix.app.calendar

import android.animation.ValueAnimator
import androidx.activity.ComponentActivity
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import org.junit.*
import org.junit.Assert.*
import ru.fitlix.app.DiaryScreen
import ru.fitlix.app.TestDiary
import ru.fitlix.app.configureFormWindow
import ru.fitlix.app.enterWithKeyboard
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.workouts.Cardio
import ru.fitlix.app.workouts.Lift
import ru.fitlix.app.workouts.Plan
import ru.fitlix.app.workouts.Workout
import java.io.IOException
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.YearMonth

class CalendarDeviceTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val scope = MainScope()
    @After fun close() { scope.cancel() }

    private fun tap(text: String) {
        val node = compose.onNodeWithText(text)
        if (!node.isDisplayed()) node.performScrollTo()
        node.performClick()
    }

    private fun day(date: String) = compose.onNode(
        hasText(date.displayDate("d")) and hasContentDescription(date.displayDate("d MMMM yyyy"), substring = true)
    )

    private fun swipeFrom(date: String, columns: Int) {
        day(date).performScrollTo().performTouchInput {
            swipe(center, center + Offset(columns * width.toFloat(), 0f))
        }
    }

    @Test fun monthFollowsTheFingerAndSlidesIntoPlaceWhilePlansLoad() {
        val february = CompletableDeferred<Unit>()
        val service = object : TestDiary() {
            override suspend fun month(month: YearMonth): CalendarMonth {
                if (month == YearMonth.of(2027, 2)) february.await()
                return super.month(month)
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle { diary.openCalendar(LocalDate.of(2027, 1, 31)) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }

        val date = day("2027-01-16").performScrollTo()
        val start = date.fetchSemanticsNode().boundsInWindow
        val distance = start.width * 1.5f
        compose.mainClock.autoAdvance = false
        date.performTouchInput {
            down(center)
            moveBy(Offset(-distance, 0f))
        }
        compose.mainClock.advanceTimeByFrame()
        val dragged = date.fetchSemanticsNode().boundsInWindow.left
        assertEquals("Dates should track the finger", start.left - distance, dragged, 2f)
        day("2027-01-31").assertIsSelected()
        date.performTouchInput { up() }
        compose.mainClock.advanceTimeBy(64)
        if (ValueAnimator.areAnimatorsEnabled()) {
            val sliding = date.fetchSemanticsNode().boundsInWindow.left
            assertTrue("Dates should keep sliding after release", sliding > 0 && sliding < dragged)
        }
        compose.mainClock.autoAdvance = true
        day("2027-02-28").assertIsSelected().assertIsDisplayed()
        february.complete(Unit)
        compose.onNodeWithText("Нет тренировок").assertExists()
    }

    @Test fun shortAndCancelledDragsSlideBackAndLeaveTheNextTapAvailable() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.runOnIdle { diary.openCalendar(LocalDate.of(2027, 1, 24)) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }
        val date = day("2027-01-13").performScrollTo()
        fun left() = date.fetchSemanticsNode().boundsInWindow.left
        val start = left()
        for (cancelled in listOf(false, true)) {
            compose.mainClock.autoAdvance = false
            date.performTouchInput {
                down(center)
                moveBy(Offset(if (cancelled) width * 2f else width * .6f, 0f))
            }
            compose.mainClock.advanceTimeByFrame()
            val dragged = left()
            assertTrue(dragged > start)
            date.performTouchInput { if (cancelled) cancel() else up() }
            compose.mainClock.advanceTimeBy(64)
            if (ValueAnimator.areAnimatorsEnabled()) assertTrue(left() > start && left() < dragged)
            compose.mainClock.autoAdvance = true
            assertEquals(start, left(), 1f)
            day("2027-01-24").assertIsSelected()
        }
        date.performTouchInput { click() }
        date.assertIsSelected()
    }

    @Test fun verticalScrollCanStartWithASlightSidewaysMovementOnADate() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.runOnIdle { diary.openCalendar(LocalDate.of(2027, 1, 24)) }
        compose.setContent {
            FitlixTheme {
                Box(Modifier.height(540.dp)) { CalendarScreen(diary, {}, "А") }
            }
        }

        val date = day("2027-01-16").performScrollTo()
        val top = date.fetchSemanticsNode().boundsInWindow.top
        date.performTouchInput {
            down(center)
            moveBy(Offset(-width / 3f, 0f))
            repeat(8) { moveBy(Offset(0f, -height / 4f)) }
            advanceEventTime(150)
            up()
        }
        day("2027-01-24").assertIsSelected()
        assertTrue("The page should scroll", date.fetchSemanticsNode().boundsInWindow.top < top)
        date.performTouchInput { click() }
        date.assertIsSelected()
    }

    @Test fun swipingTheDateGridRemembersTheChosenDayAcrossFebruary() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.runOnIdle { diary.openCalendar(LocalDate.of(2027, 1, 24)) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }

        day("2027-01-31").performScrollTo().performTouchInput { click() }
        day("2027-01-31").assertIsSelected()
        swipeFrom("2027-01-16", -3)
        day("2027-02-28").assertIsSelected()
        swipeFrom("2027-02-13", -3)
        day("2027-03-31").assertIsSelected()
        swipeFrom("2027-03-09", 3)
        day("2027-02-28").assertIsSelected()

        day("2027-02-24").performScrollTo().performTouchInput { click() }
        day("2027-02-13").performScrollTo().performTouchInput {
            swipe(center, center + Offset(-1.5f * width, -3f * height))
        }
        day("2027-02-24").assertIsSelected()
        swipeFrom("2027-02-13", -3)
        day("2027-03-24").assertIsSelected()
        tap("Сегодня")
        val today = LocalDate.now()
        day(today.toString()).assertIsSelected()
        compose.onNodeWithContentDescription("Следующий месяц").performClick()
        day(today.plusMonths(1).toString()).assertIsSelected()
    }

    @Test fun arrowsAndSwipesKeepTheChosenDayAndReloadItsPlans() {
        val service = object : TestDiary() {
            val plans = mutableListOf(CalendarWorkout("1", "planned", 1, "Кардио"))
            override suspend fun month(month: YearMonth): CalendarMonth {
                if (month != YearMonth.of(2027, 2)) return super.month(month)
                val day = CalendarDay("2027-02-28", 0, plans.size, plans.toList())
                return CalendarMonth(month.toString(), 0, plans.size, listOf(day))
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle { diary.openCalendar(LocalDate.of(2027, 1, 31)) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }

        compose.onNodeWithContentDescription("Следующий месяц").performClick()
        day("2027-02-28").assertIsSelected().assert(hasContentDescription("1 план", substring = true))
        compose.onNodeWithText("1 план").assertExists()
        compose.onNodeWithText("Кардио").assertExists()

        swipeFrom("2027-02-13", -3)
        day("2027-03-31").assertIsSelected()
        compose.onNodeWithText("Нет тренировок").assertExists()
        compose.onNodeWithText("Кардио").assertDoesNotExist()

        compose.runOnIdle { service.plans.add(CalendarWorkout("2", "planned", 1, "Силовая")) }
        swipeFrom("2027-03-09", 3)
        day("2027-02-28").assertIsSelected().assert(hasContentDescription("2 плана", substring = true))
        compose.onNodeWithText("2 плана").assertExists()
        compose.onNodeWithText("Кардио").assertExists()
        compose.onNodeWithText("Силовая").assertExists()

        compose.onNodeWithContentDescription("Предыдущий месяц").performClick()
        day("2027-01-31").assertIsSelected()
        compose.onNodeWithText("Нет тренировок").assertExists()
        compose.onNodeWithText("Кардио").assertDoesNotExist()
        compose.onNodeWithText("Силовая").assertDoesNotExist()
    }

    @Test fun copyPlanChoosesAnotherMonthWithoutMovingTheOriginal() {
        val today = LocalDate.now()
        val target = today.plusMonths(1).withDayOfMonth(15)
        val entry = CalendarWorkout("1", "planned", 3, "Утро")
        val service = object : TestDiary() {
            var saved: PlanForm? = null
            override suspend fun month(month: YearMonth): CalendarMonth {
                val day = CalendarDay(today.toString(), 0, 1, listOf(entry))
                return if (month == YearMonth.from(today)) CalendarMonth(month.toString(), 0, 1, listOf(day))
                    else super.month(month)
            }
            override suspend fun planCopy(id: String) = PlanCopy(entry.name, entry.version, listOf(
                PlanExercise("block", "33", "Бег", false, cardio = Cardio(20, 3000))))
            override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan {
                saved = form
                return WorkoutPlan("2", 1, form.draft.name, form.draft.date, "", planCopy(entry.id).exercises)
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle { diary.openCalendar(today) }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Копировать на дату")
        val dialog = hasAnyAncestor(isDialog())
        compose.onNode(hasContentDescription("Предыдущий месяц") and dialog).assertIsNotEnabled()
        compose.onNode(hasContentDescription("Следующий месяц") and dialog).performClick()
        compose.onNode(hasText("15") and dialog).performScrollTo().performClick()
        tap("Редактировать копию")
        compose.runOnIdle {
            assertNull(service.saved)
            assertEquals(today, diary.calendar.selected)
            val draft = checkNotNull(diary.calendar.state.value.form).draft
            assertEquals(target.toString(), draft.date)
            assertEquals("Утро", draft.name)
            assertEquals("20", draft.blocks.single().lines.single().first)
        }
        tap("Сохранить план")
        compose.runOnIdle {
            assertNull(checkNotNull(service.saved).original)
            assertEquals(target, diary.calendar.selected)
        }
    }

    @Test fun savedCopyAppearsInTheWeekEvenIfReturningHomeCannotReloadIt() {
        val today = LocalDate.now()
        val sunday = today.with(DayOfWeek.SUNDAY)
        val source = CopyChoice("5", 1, "Пробежка", today.minusWeeks(1), planned = false, target = sunday)
        val service = object : TestDiary() {
            var reload: CompletableDeferred<Unit>? = null
            var saved: WorkoutPlan? = null
            override suspend fun planCopy(id: String) = PlanCopy(source.name, 1, listOf(
                PlanExercise("block", "33", "Бег", false, cardio = Cardio(null, null))))
            override suspend fun savePlan(form: PlanForm, offset: Int) =
                WorkoutPlan("6", 1, form.draft.name, form.draft.date, "", planCopy(source.id).exercises)
                    .also { saved = it }
            override suspend fun overview(date: LocalDate): Overview {
                reload?.await()
                val days = listOfNotNull(saved?.let { Day(it.date, 0, 1) })
                val plan = saved?.takeIf { it.date == date.toString() }
                val plans = listOfNotNull(plan?.let { Entry(it.id, 1, it.name, listOf(Preview("Бег", 0))) })
                val last = Entry(source.id, 1, source.name, listOf(Preview("Бег", 0, 20)), source.date.toString())
                return Overview(date.toString(), Week(0, days.size, days), plans, null, last)
            }
            override suspend fun month(month: YearMonth): CalendarMonth {
                val plan = saved?.takeIf { YearMonth.from(LocalDate.parse(it.date)) == month } ?: return super.month(month)
                val item = CalendarWorkout(plan.id, "planned", 1, plan.name, exercises = listOf("Бег"))
                return CalendarMonth(month.toString(), 0, 1, listOf(CalendarDay(plan.date, 0, 1, listOf(item))))
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle { diary.copyPlan(source) }
        tap("Сохранить план")
        compose.onNodeWithText("Запланировано").assertExists()
        val pending = CompletableDeferred<Unit>()
        compose.runOnIdle { service.reload = pending }
        tap("Главная")
        compose.onNodeWithText("1 план").assertExists()
        val copyDay = compose.onNode(hasContentDescription("есть план", substring = true))
        copyDay.assertIsNotEnabled()
        compose.onNodeWithText("Открыть календарь").assertIsNotEnabled()
        compose.runOnIdle {
            service.reload = null
            pending.completeExceptionally(IOException())
        }
        copyDay.assertIsEnabled().performScrollTo().performClick()
        day(sunday.toString()).assertIsSelected()
        compose.onNodeWithText("Пробежка").assertExists()
    }

    @Test fun unnamedWorkoutStaysSeparateFromTheSelectedPlan() {
        val today = LocalDate.now()
        val later = today.plusMonths(1)
        val service = object : TestDiary() {
            val workout = Entry("2", 1, "", listOf(Preview("Жим ногами", 4, completedSetCount = 1),
                Preview("Бег", 0)), today.toString(), "${today}T15:14:00+03:00")
            override suspend fun overview(date: LocalDate) = super.overview(date).copy(activeWorkout = workout)
            override suspend fun month(month: YearMonth): CalendarMonth {
                if (month != YearMonth.from(later)) return super.month(month)
                val plan = CalendarWorkout("3", "planned", 1, "Спина и плечи")
                return CalendarMonth(month.toString(), 0, 1, listOf(CalendarDay(later.toString(), 0, 1, listOf(plan))))
            }
            override suspend fun plan(id: String) = WorkoutPlan(id, 1, "Спина и плечи", later.toString(), "", emptyList())
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle { diary.openCalendar(today) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }
        compose.onNodeWithText("1 активная тренировка").assertExists()
        compose.onNodeWithText("Запланировать").assertHasClickAction()
        compose.onNodeWithText("Жим ногами, бег").assertExists()
        compose.onNodeWithText("${today.toString().displayDate()}, 15:14 · 1 из 4 подходов").assertExists()
        compose.onNodeWithContentDescription("Следующий месяц").performClick()
        compose.onNodeWithText("Спина и плечи").assertExists()
        compose.onNodeWithText("Жим ногами, бег").assertExists()
        compose.onNodeWithText("Продолжить").assertHasClickAction()
        tap("Открыть план")
        compose.onNodeWithText("Изменить план").assertHasClickAction()
        compose.onNodeWithText("Копировать на дату").assertHasClickAction()
        compose.onNodeWithText("Запланировать ещё").assertHasClickAction()
    }

    @Test fun todayOffersPlanningAlongsideStartingAndResuming() {
        val today = LocalDate.now()
        val service = object : TestDiary() {
            val plans = mutableListOf<CalendarWorkout>()
            val done = CalendarWorkout("8", "completed", 1, "Ходьба", result = DayResult(1, 0, 15, null))
            var startedPlanId: String? = null
            var running: Workout? = null
            override suspend fun active() = running
            override suspend fun overview(date: LocalDate): Overview {
                val week = Week(1, plans.size, listOf(Day(today.toString(), 1, plans.size)))
                val entries = plans.map { Entry(it.id, it.version, it.name, emptyList()) }
                val active = running?.let { Entry(it.id, it.version, it.name, emptyList(), it.date, it.startedAt) }
                val last = Entry(done.id, done.version, done.name,
                    listOf(Preview("Ходьба", 0, durationMinutes = 15, cardioCompleted = true)), today.toString())
                return Overview(today.toString(), week, entries, active, last)
            }
            override suspend fun start(planId: String?, version: Int?, offset: Int): Workout {
                val selected = plans.single { it.id == planId && it.version == version }
                plans.remove(selected)
                startedPlanId = selected.id
                return Workout("12", 1, "Ноги и кардио", today.toString(), "",
                    "${today}T12:00:00Z", emptyList(), Plan(selected.name, today.toString())).also { running = it }
            }
            override suspend fun month(month: YearMonth): CalendarMonth {
                val day = CalendarDay(today.toString(), 1, plans.size, plans + done)
                return CalendarMonth(month.toString(), 1, plans.size, listOf(day))
            }
            override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan {
                val id = (plans.size + 10).toString()
                plans.add(CalendarWorkout(id, "planned", 1, form.draft.name))
                return WorkoutPlan(id, 1, form.draft.name, form.draft.date, "", emptyList())
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Календарь")
        compose.onNodeWithText("Начать тренировку").assertHasClickAction()
        tap("Запланировать тренировку")
        compose.runOnIdle { assertEquals(today.toString(), diary.calendar.state.value.form?.draft?.date) }
        tap("Сохранить план")
        compose.onNodeWithText("Начать по плану").assertHasClickAction()
        tap("Главная")
        compose.onNodeWithText("1 занятие · 1 план").assertExists()
        compose.onNode(hasContentDescription("есть тренировка, есть план", substring = true))
            .performScrollTo().performClick()
        day(today.toString()).assertIsSelected()
        compose.onNodeWithText("Ходьба").assertExists()
        compose.onNodeWithText("Запланировано").assertExists()
        tap("Запланировать ещё")
        tap("Сохранить план")
        compose.onAllNodesWithText("Начать по плану").assertCountEquals(2)
        compose.onNodeWithText("Запланировать ещё").assertHasClickAction()
        compose.runOnIdle { assertNull(service.running) }
        tap("Главная")
        compose.onNodeWithText("1 занятие · 2 плана").assertExists()
        compose.onNodeWithText("План 1").assertHasClickAction()
        tap("План 2")
        compose.runOnIdle { assertNull(service.running) }
        tap("Начать по плану")
        compose.runOnIdle { assertEquals("11", service.startedPlanId) }
        tap("Свернуть")
        tap("Календарь")
        compose.onAllNodesWithText("Запланировано").assertCountEquals(1)
        compose.runOnIdle { assertEquals("10", service.plans.single().id) }
        compose.onNodeWithText("Запланировать ещё").assertHasClickAction()
        compose.onNodeWithText("Ноги и кардио").assertExists()
        compose.onNodeWithText("Продолжить тренировку").assertDoesNotExist()
        compose.onNodeWithContentDescription("Следующий месяц").performScrollTo().performClick()
        compose.onNodeWithText("Ноги и кардио").assertExists()
        compose.onNodeWithText("${today.toString().displayDate()}, 12:00", substring = true).assertExists()
        tap("Продолжить")
        compose.onNodeWithText("Отменить тренировку").assertExists()
        tap("Свернуть")
        day(today.plusMonths(1).toString()).assertIsSelected()
    }

    @Test fun newAndSavedPlansShowCatalogIconsAndAPersonalPlaceholder() {
        val date = LocalDate.now().plusDays(2)
        val items = listOf(
            PlanExercise("a", "1", "Приседания", true, sets = listOf(Lift("s", null, 12))),
            PlanExercise("b", "33", "Бег", false, cardio = Cardio(20, 3000)),
            PlanExercise("c", "50", "Приседания", false, isPersonal = true),
        )
        val service = object : TestDiary() {
            override suspend fun plan(id: String) = WorkoutPlan(id, 1, "Утро", date.toString(), "", items)
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle {
            diary.openCalendar(date)
            diary.calendar.create()
            diary.calendar.edit { copy(blocks = items.map { it.edit() }) }
        }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }
        fun checkIconsAndWatch(exercise: String, category: String, goal: String) {
            for (name in listOf("Приседания", "Бег")) {
                compose.onNodeWithContentDescription("Показать технику упражнения «$name»").assertHasClickAction()
            }
            compose.onNodeWithContentDescription("Личное упражнение").assertHasNoClickAction()
            compose.onNodeWithContentDescription("Показать технику упражнения «$exercise»")
                .performScrollTo().performClick()
            val viewer = isDialog() and hasAnyDescendant(hasText(goal))
            compose.onNode(hasText(category) and hasAnyAncestor(viewer)).assertExists()
            if (!android.animation.ValueAnimator.areAnimatorsEnabled()) tap("Воспроизвести")
            tap("Пауза")
            tap("Продолжить")
            compose.onNodeWithText("Не удалось воспроизвести видео.").assertDoesNotExist()
            compose.onNodeWithText("Пауза").assertExists()
            compose.onNode(hasText("Закрыть") and hasAnyAncestor(viewer)).performScrollTo().performClick()
            compose.onNodeWithText(goal).assertDoesNotExist()
        }
        checkIconsAndWatch("Приседания", "Свой вес", "Цель · 12 повторений")
        compose.onNodeWithContentDescription("Приседания, Повторения, 1").assertTextEquals("12")
        compose.runOnIdle {
            diary.openCalendar(date)
            diary.calendar.view(CalendarWorkout("5", "planned", 1, "Утро"))
        }
        checkIconsAndWatch("Бег", "Кардио", "Цель · 20 мин · 3 км")
        compose.onNodeWithText("Время 20 мин · Дистанция 3 км").assertExists()
        compose.onNodeWithText("Запланировано").assertExists()
    }

    @Test fun removingASetWhoseIdMatchesTheExercisePreservesTheOtherGoals() {
        val date = LocalDate.now().plusDays(2)
        val blockId = "f31f6761-4adf-4078-a782-a11699a64c65"
        val sets = listOf(Lift(blockId, null, null), Lift("f31f6761-4adf-4078-a782-a11699a64c66", 62500, 8))
        val service = object : TestDiary() {
            override suspend fun plan(id: String) = WorkoutPlan(id, 1, "Ноги", date.toString(), "",
                listOf(PlanExercise(blockId, "1", "Приседания", false, sets = sets)))
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle {
            diary.openCalendar(date)
            diary.calendar.view(CalendarWorkout("5", "planned", 1, "Ноги"), PlanAction.Edit)
        }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }
        val remove = compose.onNodeWithContentDescription("Удалить подход 1")
        remove.performScrollTo().performClick()
        compose.onNodeWithContentDescription("Приседания, Вес, кг, 1").assertTextEquals("62,5")
        compose.onNodeWithContentDescription("Приседания, Повторения, 1").assertTextEquals("8")
        compose.onNodeWithContentDescription("Удалить подход 2").assertDoesNotExist()
    }

    @Test fun savingFromThePickerReturnsToTheSelectedDayWithItsGoals() {
        val date = LocalDate.now().plusMonths(1).withDayOfMonth(15)
        val service = object : TestDiary() {
            var stored: WorkoutPlan? = null
            override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan {
                val block = form.draft.blocks.single()
                return WorkoutPlan("8", 1, form.draft.name, form.draft.date, form.draft.notes,
                    listOf(PlanExercise(block.id, block.exercise.id, block.exercise.name, false,
                        sets = block.result().sets))).also { stored = it }
            }
            override suspend fun plan(id: String) = checkNotNull(stored)
            override suspend fun month(month: YearMonth): CalendarMonth {
                val plan = stored?.takeIf { it.date.startsWith(month.toString()) } ?: return super.month(month)
                val entry = CalendarWorkout(plan.id, "planned", plan.version, plan.name, exercises = listOf("Приседания"),
                    goals = listOf(Goal(1, null)))
                return CalendarMonth(month.toString(), 0, 1, listOf(CalendarDay(plan.date, 0, 1, listOf(entry))))
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.configureFormWindow()
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Календарь")
        compose.onNodeWithContentDescription("Следующий месяц").performClick()
        val day = compose.onNodeWithContentDescription(date.toString().displayDate("d MMMM yyyy"), substring = true)
        day.performScrollTo().performClick()
        tap("Запланировать тренировку")
        compose.enterWithKeyboard("Название тренировки", "Ноги", "Сохранить план")
        compose.onNodeWithText("Добавить упражнение").performScrollTo().assertIsDisplayed().performClick()
        compose.onNodeWithContentDescription("Выбрать: Приседания").performScrollTo().performClick()
        tap("Добавить в план")
        tap("Добавить подход")
        val save = compose.enterWithKeyboard("Приседания, Вес, кг, 1", "62,5", "Сохранить план")
        compose.onNodeWithContentDescription("Готов, подход 1").assertDoesNotExist()
        save.assertIsEnabled().performClick()
        day.assertIsSelected().assert(hasContentDescription("1 план", substring = true))
        tap("Ноги")
        compose.onNodeWithText("62,5 кг × —", substring = true).assertExists()
        compose.runOnIdle {
            assertEquals(date.toString(), service.stored?.date)
            assertEquals(62500, service.stored?.exercises?.single()?.sets?.single()?.weightGrams)
        }
    }

    @Test fun previousDateWithPlansAndCompletedWorkoutsAnnouncesBothTotals() {
        val date = LocalDate.now().minusDays(1)
        val service = object : TestDiary() {
            override suspend fun month(month: YearMonth): CalendarMonth {
                val plan = CalendarWorkout("1", "planned", 3, "Бег")
                val workout = CalendarWorkout("3", "completed", 2, "Зал", result = DayResult(2, 4, 0, null))
                return CalendarMonth(month.toString(), 1, 2, listOf(CalendarDay(date.toString(), 1, 2,
                    listOf(plan, plan.copy(id = "2", name = "Ходьба"), workout))))
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.runOnIdle { diary.openCalendar(date) }
        compose.setContent { FitlixTheme { CalendarScreen(diary, {}, "А") } }
        compose.onNodeWithContentDescription("1 занятие · 2 плана", substring = true).assertIsSelected()
        compose.onAllNodesWithText("Пропущено").assertCountEquals(2)
        compose.onNodeWithText("Повторить тренировку").assertExists()
        compose.onNodeWithText("Запланировать тренировку").assertDoesNotExist()
    }
}

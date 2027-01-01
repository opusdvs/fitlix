package ru.fitlix.app

import android.media.MediaMetadataRetriever
import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.hapticfeedback.HapticFeedback
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.SemanticsProperties
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createAndroidComposeRule
import androidx.compose.runtime.mutableStateOf
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.*
import kotlinx.serialization.json.Json
import org.junit.*
import org.junit.Assert.*
import ru.fitlix.app.exercises.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.workouts.*
import ru.fitlix.app.calendar.*
import java.time.YearMonth
import java.time.LocalDate

internal open class TestDiary : DiaryService {
    private val today get() = LocalDate.now().toString()
    private var current: Workout? = null
    private var result: Summary? = null
    override suspend fun overview(date: LocalDate) = Overview(today, Week(0, 0, emptyList()), emptyList(),
        current?.let { Entry(it.id, it.version, it.name, emptyList(), it.date, it.startedAt) }, null)
    override suspend fun active() = current
    override suspend fun start(planId: String?, version: Int?, offset: Int) =
        Workout("1", 1, "Зал", today, "", today+"T12:00:00Z", emptyList()).also { current = it }
    override suspend fun startDate(date: LocalDate, offset: Int): Workout = error("unexpected")
    override suspend fun repeat(id: String, version: Int, offset: Int): Workout = error("unexpected")
    override suspend fun catalog() = ExerciseCatalog(listOf(Exercise("1", "Приседания", "strength", false, "legs")))
    override suspend fun update(workout: Workout, details: Boolean): Workout {
        check(workout.version == current?.version)
        return workout.copy(version = workout.version + 1).also { current = it }
    }
    override suspend fun complete(workout: Workout) {
        check(current == workout)
        val block = workout.exercises.single()
        val set = block.sets.single()
        check(set.completed)
        result = Summary("1", "Зал", today, "", listOf(ResultBlock(block.exercise.name, 1,
            sets = listOf(ResultSet(1, set.weightGrams, checkNotNull(set.reps))))), true,
            startedAt = workout.startedAt, durationSeconds = 2700)
        current = null
    }
    override suspend fun summary(id: String) = checkNotNull(result)
    override suspend fun cancel(workout: Workout) { current = null }
    override suspend fun month(month: YearMonth) = CalendarMonth(month.toString(), 0, 0, emptyList())
    override suspend fun plan(id: String): WorkoutPlan = error("unexpected")
    override suspend fun planCopy(id: String): PlanCopy = error("unexpected")
    override suspend fun savePlan(form: PlanForm, offset: Int): WorkoutPlan = error("unexpected")
    override suspend fun deletePlan(id: String, version: Int): Unit = error("unexpected")
    override suspend fun editSummary(summary: Summary, offset: Int): Summary = error("unexpected")
    override suspend fun deleteSummary(id: String, version: Int): Unit = error("unexpected")
    override suspend fun history(id: String, countOnly: Boolean): ExerciseHistory = error("unexpected")
    override suspend fun setFavorite(id: String, isFavorite: Boolean): Unit = error("unexpected")
    override suspend fun setExerciseNote(id: String, note: String?): Unit = error("unexpected")
    override suspend fun archive(id: String): Unit = error("unexpected")
    override suspend fun saveExercise(id: String?, name: String, group: String?): Exercise = error("unexpected")
}

class DiaryDeviceTest {
    @get:Rule val compose = createAndroidComposeRule<ComponentActivity>()
    private val scope = MainScope()
    @After fun close() { scope.cancel() }

    private fun tap(text: String) {
        val node = compose.onNodeWithText(text)
        if (!node.isDisplayed()) node.performScrollTo()
        node.performClick()
    }

    private fun openExerciseActions(name: String, position: Int = 1) {
        compose.onNodeWithContentDescription("Действия упражнения «$name», позиция $position")
            .performScrollTo().performClick()
    }

    @Test fun exerciseNoteCanBeEditedAndDeletedWithoutChangingTheWorkout() {
        val writes = mutableListOf<String?>()
        val service = object : TestDiary() {
            override suspend fun setExerciseNote(id: String, note: String?) {
                assertEquals("7", id)
                writes.add(note)
                if (writes.size == 1) throw java.io.IOException()
            }
        }
        val workout = runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(notes = "Общая заметка", exercises = listOf(
                Block("a", Exercise("7", "Жим ногами", "strength", false, "legs"),
                    listOf(Lift("1", 80000, 10, true))),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Продолжить тренировку")
        val addNote = compose.onNodeWithContentDescription("Добавить заметку к упражнению «Жим ногами»")
        addNote.performScrollTo().performClick()
        val field = compose.onNodeWithContentDescription("Текст заметки")
        val text = "Спинка тренажёра на 4"
        compose.onNodeWithText("Сохранить").assertIsNotEnabled()
        field.performTextReplacement(text)
        tap("Сохранить")
        compose.onNodeWithText("Не удалось сохранить заметку. Попробуйте ещё раз.").assertExists()
        field.assertTextEquals(text)
        tap("Сохранить")
        compose.onNodeWithText(text).assertExists()
        addNote.assertDoesNotExist()
        tap("Изменить")
        field.assertTextEquals(text).performTextReplacement("Спинка на 5")
        tap("Сохранить")
        compose.onNodeWithText("Спинка на 5").assertExists()
        tap("Изменить")
        tap("Удалить заметку")
        tap("Отмена")
        field.assertTextEquals("Спинка на 5")
        tap("Удалить заметку")
        tap("Удалить")
        addNote.assertHasClickAction()
        compose.runOnIdle {
            assertEquals(listOf(text, text, "Спинка на 5", null), writes)
            assertEquals(workout, diary.recorder!!.state.value.confirmed)
            assertFalse(diary.hasDraft)
        }
    }

    @Test fun replacingCardioWarnsAboutUnmarkedDistanceAndStartsWithAnEmptySet() {
        val service = object : TestDiary() {
            override suspend fun catalog() = ExerciseCatalog(super.catalog().exercises + Exercise("2", "Бег", "cardio", false, isFavorite = true))
        }
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("run", service.catalog().exercises.last(), emptyList(), Cardio(null, 3200)),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Продолжить тренировку")
        fun chooseSquat() {
            openExerciseActions("Бег")
            tap("Заменить")
            compose.onNodeWithContentDescription("Выбрать: Бег").assertDoesNotExist()
            tap("Фильтры")
            tap("Избранное")
            tap("Применить")
            compose.onNodeWithText("В избранном нет других упражнений").assertExists()
            tap("Показать все упражнения")
            compose.onNodeWithContentDescription("Выбрать: Приседания").performScrollTo().performClick()
            tap("Продолжить")
            compose.onNodeWithText("Заменить упражнение?").assertExists()
            compose.onNodeWithText("3,2 км", substring = true).assertExists()
        }
        chooseSquat()
        tap("Отмена")
        compose.onNodeWithContentDescription("Бег, Дистанция, км, 1").assertTextEquals("3,2")
        chooseSquat()
        tap("Заменить и удалить результат")
        val emptyField = SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString(""))
        compose.onNodeWithContentDescription("Приседания, Кг, 1").assert(emptyField)
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOff()
        openExerciseActions("Приседания")
        tap("Заменить")
        compose.onNodeWithContentDescription("Выбрать: Бег").performScrollTo().performClick()
        tap("Заменить")
        compose.onNodeWithContentDescription("Бег, Дистанция, км, 1").assert(emptyField)
    }

    @Test fun unmarkingCardioChangesExerciseProgressButNotStrengthSets() {
        val service = TestDiary()
        runBlocking {
            val first = service.start(null, null, 0)
            val squat = service.catalog().exercises.first()
            val run = Exercise("2", "Бег", "cardio", false)
            service.update(first.copy(exercises = listOf(
                Block("a", squat, listOf(Lift("1", null, 12, true), Lift("2", null, 10, true))),
                Block("b", run, emptyList(), Cardio(5, null, true)),
                Block("c", squat, listOf(Lift("3", null, 8, true), Lift("4", null, 8, false))),
                Block("d", squat, emptyList()),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        compose.onNodeWithText("2 из 4 · 50 %").assertExists()
        compose.onNodeWithText("3 / 4").assertExists()
        tap("Бег выполнен")
        compose.onNodeWithText("1 из 4 · 25 %").assertExists()
        compose.onNodeWithText("3 / 4").assertExists()
    }

    @Test fun finishingAnExerciseKeepsItsTechniquePreviewEvenWhenCollapsed() {
        val service = TestDiary()
        val press = Exercise("1", "Жим гантелей сидя", "strength", false, "shoulders")
        runBlocking {
            val workout = service.start(null, null, 0)
            service.update(workout.copy(exercises = listOf(
                Block("press", press, listOf(Lift("first", 47000, 12, true), Lift("last", 47000, 15))),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Продолжить тренировку")
        val preview = compose.onNodeWithContentDescription("Показать технику упражнения «${press.name}»")
        preview.performScrollTo().assertIsDisplayed()
        val last = compose.onNodeWithContentDescription("Готов, подход 2")
        last.performScrollTo().performClick()
        last.assertIsOn()
        preview.performScrollTo().assertIsDisplayed()
        compose.onNodeWithContentDescription("Свернуть упражнение «${press.name}», позиция 1").performClick()
        preview.performScrollTo().assertIsDisplayed().performClick()
        tap("Закрыть")
        compose.onNodeWithContentDescription("Раскрыть упражнение «${press.name}», позиция 1").performClick()
        last.assertIsOn().performScrollTo().performClick()
        last.assertIsOff()
        preview.performScrollTo().assertIsDisplayed()
    }

    @Test fun completedExercisesCollapseIndependentlyAndKeepTheMarks() {
        compose.configureFormWindow()
        val service = object : TestDiary() {
            override suspend fun catalog() = ExerciseCatalog(super.catalog().exercises + Exercise("2", "Бег", "cardio", false))
        }
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("a", service.catalog().exercises.first(), listOf(
                    Lift("1", 60000, 12, true), Lift("2", 80000, 10, true),
                )),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        val weight = compose.onNodeWithContentDescription("Приседания, Кг, 1")
        fun toggle(action: String) = compose.onNodeWithContentDescription(action).performScrollTo().performClick()
        toggle("Свернуть упражнение «Приседания», позиция 1")
        weight.assertDoesNotExist()
        compose.onNodeWithText("2 подхода · 60–80 кг · 22 повтора").assertExists()
        tap("Добавить упражнение")
        compose.onNodeWithContentDescription("Выбрать: Бег").performScrollTo().performClick()
        tap("Добавить в тренировку")
        weight.assertDoesNotExist()
        compose.enterWithKeyboard("Бег, Время, мин, 1", "20", "Отметить бег выполненным")
            .assertIsEnabled().performClick()
        toggle("Свернуть упражнение «Бег», позиция 2")
        toggle("Раскрыть упражнение «Приседания», позиция 1")
        weight.assertTextEquals("60").performScrollTo().performTextReplacement("65")
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOn()
        compose.onNodeWithContentDescription("Готов, подход 2").assertIsOn()
        toggle("Свернуть упражнение «Приседания», позиция 1")
        compose.onNodeWithText("2 подхода · 65–80 кг · 22 повтора").assertExists()
        toggle("Раскрыть упражнение «Бег», позиция 2")
        compose.onNodeWithContentDescription("Бег, Время, мин, 1").assertTextEquals("20")
        compose.onNodeWithText("Бег выполнен").assertExists()
    }

    @Test fun onlyMarkingAStrengthSetGivesFeedbackEvenWhenSavingNeedsARetry() {
        val service = object : TestDiary() {
            var offline = false
            override suspend fun update(workout: Workout, details: Boolean): Workout {
                if (offline) throw java.io.IOException()
                return super.update(workout, details)
            }
        }
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("a", service.catalog().exercises.first(), listOf(Lift("set", 90000, 6))),
                Block("b", Exercise("2", "Бег", "cardio", false), emptyList(), Cardio(5, null)),
            )), false)
        }
        val feedback = object : HapticFeedback {
            val signals = mutableListOf<HapticFeedbackType>()
            override fun performHapticFeedback(hapticFeedbackType: HapticFeedbackType) {
                signals.add(hapticFeedbackType)
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent {
            CompositionLocalProvider(LocalHapticFeedback provides feedback) {
                FitlixTheme { DiaryScreen(diary, {}, "A") }
            }
        }
        tap("Продолжить тренировку")
        val mark = compose.onNodeWithContentDescription("Готов, подход 1")
        compose.runOnIdle { service.offline = true }
        tap("Отметить подход 1")
        mark.assertIsOn()
        val confirm = HapticFeedbackType.Confirm
        compose.runOnIdle {
            assertEquals(listOf(confirm), feedback.signals)
            service.offline = false
        }
        tap("Повторить отправку")
        compose.onNodeWithText("Изменения сохранены").assertExists()
        tap("Отметить бег выполненным")
        mark.performClick().assertIsOff()
        compose.runOnIdle { assertEquals(listOf(confirm), feedback.signals) }
        mark.performClick().assertIsOn()
        compose.runOnIdle { assertEquals(listOf(confirm, confirm), feedback.signals) }
    }

    @Test fun restStartsFromBothSetControlsOnlyWhenEnabled() {
        val service = TestDiary()
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("block", service.catalog().exercises.first(), listOf(Lift("set", null, 10))),
            )), false)
        }
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        val owner = java.util.UUID.randomUUID().toString()
        val diary = Diary(service, scope, rest = deviceRestTimer(context, owner)) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        val mark = compose.onNodeWithContentDescription("Готов, подход 1")
        val timer = compose.onNodeWithText("После подхода 1")
        mark.performClick()
        timer.assertDoesNotExist()
        mark.performClick()
        compose.onNodeWithContentDescription("Таймер отдыха").performClick()
        compose.onNodeWithText("01:00").assertIsSelected()
        tap("01:30")
        tap("Автозапуск после подхода")
        tap("Сохранить")
        tap("Отметить подход 1")
        timer.assertIsDisplayed()
        assertEquals(RestSettings(90, true), deviceRestTimer(context, owner).settings)
        assertEquals(RestSettings(), deviceRestTimer(context, "other-$owner").settings)
        mark.performClick()
        timer.assertDoesNotExist()
        mark.performClick()
        timer.assertIsDisplayed()
        tap("Пропустить")
        timer.assertDoesNotExist()
        mark.assertIsOn()
    }

    @Test fun endOfRestLeadsToTheNextSetWithoutMarkingIt() {
        val service = TestDiary()
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("block", service.catalog().exercises.first(), listOf(Lift("a", null, 10), Lift("b", 80000, 8))),
            )), false)
        }
        val diary = Diary(service, scope, rest = RestTimer(RestSettings(enabled = true))) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        compose.runOnIdle {
            diary.recorder!!.mark("block", "a", true, android.os.SystemClock.elapsedRealtime() - 60_000)
        }
        val signal = compose.onNodeWithText("Отдых окончен")
        signal.assertIsDisplayed()
        compose.onNodeWithText("00:00").assertIsDisplayed()
        compose.onNodeWithText("80 кг × 8").assertIsDisplayed()
        tap("К подходу 2")
        signal.assertDoesNotExist()
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOn()
        compose.onNodeWithContentDescription("Готов, подход 2").assertIsOff()
    }

    @Test fun systemBackAndReopeningKeepIncompleteWeightAndSetIdentity() {
        val service = TestDiary()
        val base = runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("block", service.catalog().exercises.first(), listOf(Lift("set", null, 10))),
            )), false)
        }
        val disk = object : WorkoutDraftStore {
            var saved: DraftSnapshot? = null
            override suspend fun read() = saved
            override suspend fun write(snapshot: DraftSnapshot?) { saved = snapshot }
        }
        fun fresh() = Diary(service, scope, disk) { fail() }
        val diary = mutableStateOf(fresh())
        compose.setContent { FitlixTheme { DiaryScreen(diary.value, {}, "A") } }
        tap("Продолжить тренировку")
        val field = compose.onNodeWithContentDescription("Приседания, Кг, 1")
        field.performScrollTo().performTextReplacement("62,")
        InstrumentationRegistry.getInstrumentation().sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
        compose.waitForIdle()
        compose.runOnIdle {
            assertEquals("62,", disk.saved?.draft?.blocks?.single()?.lines?.single()?.first)
            diary.value.close()
            diary.value = fresh()
        }
        tap("Продолжить тренировку")
        compose.onNodeWithText("Тренировка восстановлена").assertExists()
        field.assertTextEquals("62,")
        compose.runOnIdle {
            assertEquals("set", diary.value.recorder!!.state.value.draft.blocks.single().lines.single().id)
            assertEquals(base.version, diary.value.recorder!!.state.value.confirmed.version)
        }
    }

    @Test fun copyingASetInsertsAnIndependentUnmarkedRowBelowIt() {
        val service = TestDiary()
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("block", service.catalog().exercises.first(), listOf(Lift("set", 80000, 10, true))),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        val copy = compose.onNodeWithContentDescription("Копировать подход 1 «Приседания»")
        copy.performScrollTo().performClick()
        compose.onNodeWithContentDescription("Приседания, Кг, 2").assertTextEquals("80")
        val reps = compose.onNodeWithContentDescription("Приседания, Повт., 2")
        reps.assertTextEquals("10").performTextReplacement("8")
        compose.onNodeWithContentDescription("Приседания, Повт., 1").assertTextEquals("10")
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOn()
        compose.onNodeWithContentDescription("Готов, подход 2").assertIsOff()
        compose.onNodeWithText("1 / 2").assertExists()

        copy.performScrollTo().performClick()
        reps.assertTextEquals("10")
        compose.onNodeWithContentDescription("Приседания, Повт., 3").assertTextEquals("8")
        compose.onNodeWithText("1 / 3").assertExists()
    }

    @Test fun conflictCanBeDismissedAndResolvedWithoutOverwritingServer() {
        val service = TestDiary()
        val base = runBlocking { service.start(null, null, 0) }
        runBlocking { service.update(base.copy(notes = "Из браузера"), true) }
        val disk = object : WorkoutDraftStore {
            var saved: DraftSnapshot? = DraftSnapshot(base, base.draft().copy(notes = "Из зала"), null, false, false)
            override suspend fun read() = saved
            override suspend fun write(snapshot: DraftSnapshot?) { saved = snapshot }
        }
        val diary = Diary(service, scope, disk) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Продолжить тренировку")
        tap("Сверить изменения")
        compose.onNode(hasText("Из браузера") and hasAnyAncestor(isDialog())).assertExists()
        tap("Вернуться к тренировке")
        tap("Сверить изменения")
        tap("Загрузить из аккаунта")
        compose.waitForIdle()
        assertNull(disk.saved)
        assertEquals("Из браузера", diary.recorder!!.state.value.draft.notes)
        assertEquals(2, runBlocking { service.active() }!!.version)
    }

    @Test fun todayPlansAndLastWorkoutAreBothAccessible() {
        val today = LocalDate.now().toString()
        val diary = Diary(object : TestDiary() {
            override suspend fun overview(date: LocalDate) = Overview(
                today, Week(1, 2, listOf(Day(today, 1, 2))),
                listOf(Entry("6", 1, "Утро", listOf(Preview("Бег", 0, 20))),
                    Entry("7", 1, "Вечер", listOf(Preview("Жим лёжа", 3)))),
                null, Entry("5", 3, "Прогулка", listOf(Preview("Ходьба", 0, 30, 2000)), today),
            )
        }, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.onNodeWithText("1 занятие · 2 плана").assertExists()
        tap("Вечер")
        compose.onNodeWithText("Жим лёжа").assertExists()
        compose.onNodeWithText("Начать по плану").assertHasClickAction()
        compose.onNodeWithText("Прогулка").assertExists()
        compose.onNodeWithText("Подробнее о тренировке").assertHasClickAction()
        tap("Повторить тренировку")
        compose.onNodeWithText("Начать сегодня").assertExists()
    }

    @Test fun homeRepeatConfirmsSourceShowsDatedHintsAndRetriesOnlySummaryAfterFinish() {
        val today = LocalDate.now().toString()
        val source = "2026-12-15"
        val service = object : TestDiary() {
            var started = false
            var finished = false
            var reads = 0
            override suspend fun overview(date: LocalDate): Overview {
                if (finished) {
                    val last = Entry("8", 1, "Приседания и бег", listOf(Preview("Приседания", 1)), today)
                    return Overview(today, Week(1, 0, listOf(Day(today, 1, 0))), emptyList(), null, last)
                }
                val last = Entry("5", 3, "Приседания и бег",
                    listOf(Preview("Приседания", 1), Preview("Бег", 0, 20, 3200)), source)
                return Overview(today, Week(0, 0, emptyList()), emptyList(), null, last)
            }

            override suspend fun repeat(id: String, version: Int, offset: Int): Workout {
                check(!started && id == "5" && version == 3)
                started = true
                return Workout("8", 1, "Приседания и бег", today, "", today + "T11:00:00Z",
                    listOf(
                        Block("a", Exercise("1", "Приседания", "strength", false, "legs"),
                            listOf(Lift("set", null, null), Lift("extra", null, null))),
                        Block("b", Exercise("2", "Бег", "cardio", false), emptyList(), Cardio(null, null)),
                    ),
                    previousResults = listOf(
                        Hint(blockId = "a", date = source, sets = listOf(Lift("set", 62500, 8))),
                        Hint(blockId = "b", date = source, cardio = Cardio(20, 3200)),
                    ),
                    sourceWorkout = SourceWorkout("5", 3, source),
                )
            }

            override suspend fun update(workout: Workout, details: Boolean) = workout.copy(version = workout.version + 1)

            override suspend fun complete(workout: Workout) {
                val set = workout.exercises.first().sets.first()
                check(!finished && set.completed && set.weightGrams == 62500 && set.reps == 10)
                finished = true
            }

            override suspend fun summary(id: String): Summary {
                check(finished && id == "8")
                if (++reads == 1) throw java.io.IOException()
                val comparison = ResultComparison(source, listOf(SetChange(ResultSet(1, 62500, 8), 0, 2)))
                return Summary(id, "Приседания и бег", today, "",
                    listOf(ResultBlock("Приседания", 1, sets = listOf(ResultSet(1, 62500, 10)),
                        exerciseId = "1", comparison = comparison)), false)
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.onNodeWithText("Главная").assertIsSelected()
        compose.onNodeWithText("Календарь").assertHasClickAction()
        compose.onNodeWithText("Открыть календарь").assertHasClickAction()
        compose.onNodeWithText("На этой неделе нет тренировок").assertExists()
        tap("Повторить тренировку")
        tap("Отмена")
        compose.runOnIdle { assertFalse(service.started) }
        tap("Повторить тренировку")
        tap("Начать сегодня")
        compose.onNodeWithText("По записи от 15 декабря").assertExists()
        compose.onNodeWithText("62,5 × 8").assertExists()
        compose.onNodeWithText("15 декабря · 20 мин · 3,2 км").assertExists()
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOff()
        compose.runOnIdle {
            val state = diary.recorder!!.state.value
            assertFalse(state.draft.canFinish)
            assertFalse(state.draft.blocks.any { it.hasInput })
        }
        tap("15 декабря · 20 мин · 3,2 км")
        compose.onNodeWithText("Отметить бег выполненным").assertExists()
        compose.onNodeWithContentDescription("Бег, Время, мин, 1").assertTextEquals("20")
        compose.onNodeWithContentDescription("Бег, Дистанция, км, 1").assertTextEquals("3,2")
        tap("62,5 × 8")
        compose.onNodeWithContentDescription("Приседания, Кг, 1").assertTextEquals("62,5")
        compose.onNodeWithContentDescription("Приседания, Повт., 1").assertTextEquals("8")
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOff()
        compose.onNodeWithContentDescription("Готов, подход 2").assertIsOff()
        compose.onNodeWithContentDescription("Приседания, Повт., 1").performScrollTo().performTextReplacement("10")
        compose.onNodeWithText("62,5 × 8").assertExists()
        tap("Отметить подход 1")
        val finish = compose.onNodeWithText("Завершить тренировку")
        compose.waitUntil("Кнопка завершения видна после закрытия клавиатуры", timeoutMillis = 10_000) {
            finish.isDisplayed()
        }
        finish.assertIsEnabled().performClick()
        compose.onNode(hasText("Завершить тренировку") and hasAnyAncestor(isDialog())).performClick()
        compose.onNodeWithText("Сохранено").assertExists()
        tap("Повторить")
        compose.onNodeWithText("+2 повтора").assertExists()
        compose.runOnIdle { assertEquals(2, service.reads) }
        tap("Открыть календарь")
        tap("Главная")
        compose.onNodeWithText("1 занятие").assertExists()
        compose.onNode(hasContentDescription("сегодня, есть тренировка", substring = true)).assertHasClickAction()
    }

    private fun diaryWithCatalog(recent: List<RecentExercise> = emptyList()): Diary {
        val service = object : TestDiary() {
            override suspend fun catalog() = ExerciseCatalog(super.catalog().exercises + listOf(
                Exercise("2", "Жим штанги лёжа", "strength", false, "chest"),
                Exercise("3", "Бег", "cardio", false),
                Exercise("4", "Жим ногами", "strength", false, "legs"),
            ), recent)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        return diary
    }

    @Test fun recentExercisesShareTheSelectionAndCanBeAddedTogether() {
        val diary = diaryWithCatalog(listOf(RecentExercise("3", "2024-12-16"), RecentExercise("1", "2024-12-14")))
        compose.runOnIdle { diary.openCalendar(LocalDate.now().plusDays(2)) }
        tap("Запланировать тренировку")
        tap("Добавить упражнение")
        compose.onNodeWithText("Недавние").performScrollTo().assertIsDisplayed()
        fun titleLeft(name: String, action: String) = compose.onNode(
            hasText(name) and hasAnyAncestor(hasContentDescription("$action: $name")), useUnmergedTree = true,
        ).performScrollTo().fetchSemanticsNode().boundsInRoot.left
        val withPreview = titleLeft("Бег", "Выбрать из недавних")
        for (name in listOf("Приседания", "Жим штанги лёжа", "Бег", "Жим ногами")) {
            assertEquals("Preview before $name", withPreview, titleLeft(name, "Выбрать"), 1f)
        }
        compose.onNodeWithContentDescription("Выбрать из недавних: Бег").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Снять выбор: Бег").assertIsSelected()
        compose.onNodeWithContentDescription("Выбрать из недавних: Приседания").performScrollTo().performClick()
        compose.onNodeWithText("Выбрано 2").assertIsDisplayed()
        tap("Добавить в план")
        compose.runOnIdle {
            val blocks = diary.calendar.state.value.form!!.draft.blocks
            assertEquals(listOf("Бег", "Приседания"), blocks.map { it.exercise.name })
        }
    }

    private fun selectAcrossFiltersAndConfirm(action: String) {
        val add = compose.onNodeWithText(action)
        add.assertIsNotEnabled()
        fun select(name: String) {
            compose.onNodeWithContentDescription("Выбрать: $name").performScrollTo().performClick()
        }
        val search = compose.onNodeWithContentDescription("Поиск по названию")
        search.performTextReplacement("жим")
        val filter = SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton)
        tap("Фильтры")
        compose.onNode(hasText("Ноги") and filter).performScrollTo().performClick()
        tap("Применить")
        select("Жим ногами")
        compose.onNodeWithContentDescription("Снять фильтр «Ноги»").performScrollTo().performClick()
        compose.onNodeWithContentDescription("Снять фильтр «Силовые»").assertExists()
        select("Жим штанги лёжа")
        compose.onNode(hasText("Кардио") and filter).performScrollTo().performClick()
        search.assertTextEquals("жим")
        compose.onNodeWithText("Ничего не найдено").assertExists()
        tap("Сбросить фильтры")
        search.assert(SemanticsMatcher.expectValue(SemanticsProperties.EditableText, AnnotatedString("")))
        compose.onNodeWithContentDescription("Снять выбор: Жим ногами").assertIsSelected()
        select("Бег")
        compose.onNodeWithText("Выбрано 3").assertIsDisplayed()
        compose.onNodeWithContentDescription("Убрать «Жим штанги лёжа» из выбора").performClick()
        compose.onNodeWithText("Выбрано 2").assertIsDisplayed()
        add.assertIsDisplayed().performClick()
        add.assertDoesNotExist()
    }

    @Test fun addSeveralExercisesWithOneConfirmation() {
        val diary = diaryWithCatalog()
        tap("Начать тренировку")
        tap("Открыть каталог")
        selectAcrossFiltersAndConfirm("Добавить в тренировку")
        compose.onNodeWithText("Добавить упражнение").assertExists()
        compose.runOnIdle {
            val blocks = diary.recorder!!.state.value.draft.blocks
            assertEquals(listOf("Жим ногами", "Бег"), blocks.map { it.exercise.name })
        }
    }

    @Test fun addSeveralExercisesToPlanWithOneConfirmation() {
        val diary = diaryWithCatalog()
        compose.runOnIdle { diary.openCalendar(LocalDate.now().plusDays(2)) }
        tap("Запланировать тренировку")
        tap("Добавить упражнение")
        selectAcrossFiltersAndConfirm("Добавить в план")
        compose.onNodeWithText("Добавить ещё").assertExists()
        compose.runOnIdle {
            val blocks = diary.calendar.state.value.form!!.draft.blocks
            assertEquals(listOf("Жим ногами", "Бег"), blocks.map { it.exercise.name })
        }
    }

    @Test fun backdatedWorkoutDoesNotShowTimeSpentEnteringResults() {
        val past = LocalDate.now().minusDays(2).toString()
        val service = object : TestDiary() {
            override suspend fun summary(id: String) = super.summary(id).copy(
                date = past, startedAt = null, durationSeconds = null,
            )
        }
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(date = past, exercises = listOf(
                Block("block", service.catalog().exercises.first(), listOf(Lift("set", 62500, 8, completed = true))),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        val pastLabel = compose.onNodeWithText("Запись задним числом")
        val clock = compose.onNodeWithText("включая отдых", substring = true)
        pastLabel.assertExists()
        clock.assertDoesNotExist()
        tap("Продолжить тренировку")
        pastLabel.assertExists()
        clock.assertDoesNotExist()
        tap("Завершить тренировку")
        compose.onNode(hasText("Не указана") and hasAnyAncestor(isDialog())).assertExists()
        compose.onNode(hasText("Время заполнения дневника не учитывается.") and hasAnyAncestor(isDialog())).assertExists()
        compose.onNode(hasText("Завершить тренировку") and hasAnyAncestor(isDialog())).performClick()
        compose.onNodeWithText("Сохранено").assertExists()
        compose.onNodeWithText("Не указана").assertExists()
        clock.assertDoesNotExist()
        compose.onNodeWithContentDescription("Подход 1, 62,5 кг × 8").assertExists()
    }

    @Test fun startRecordResumeAndFinish() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Начать тренировку")
        val clock = compose.onNodeWithText("С 12:00, включая отдых")
        clock.assertIsDisplayed()
        compose.onNodeWithText("Отменить тренировку").assertHasClickAction()
        tap("Открыть каталог")
        compose.onNodeWithContentDescription("Выбрать: Приседания").performScrollTo().performClick()
        tap("Добавить в тренировку")
        tap("Добавить подход")
        compose.onNodeWithContentDescription("Приседания, Кг, 1").performScrollTo().performTextReplacement("62,5")
        compose.onNodeWithContentDescription("Приседания, Повт., 1").performScrollTo().performTextReplacement("8")
        tap("Отметить подход 1")
        tap("Свернуть")
        clock.assertExists()
        tap("Продолжить тренировку")
        clock.assertExists()
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOn()
        tap("Завершить тренировку")
        compose.onNodeWithText("Длительность").assertExists()
        compose.onNode(hasText("Завершить тренировку") and hasAnyAncestor(isDialog())).performClick()
        compose.onNodeWithText("45 мин").assertExists()
        compose.onNodeWithText("12:00–12:45 · включая отдых").assertExists()
        compose.onNodeWithContentDescription("Подход 1, 62,5 кг × 8").performScrollTo().assertIsDisplayed()
    }

    @Test fun undoRestoresSetAndExerciseInTheirOriginalPositions() {
        val service = TestDiary()
        val blocks = listOf(
            Block("squat", Exercise("1", "Приседания", "strength", false, "legs"), emptyList()),
            Block("press", Exercise("2", "Жим ногами", "strength", false, "legs"),
                listOf(Lift("a", 80000, 10), Lift("b", 85000, 8, true), Lift("c", 90000, 6))),
            Block("run", Exercise("3", "Бег", "cardio", false), emptyList(), Cardio(null, null)),
        )
        runBlocking { service.update(service.start(null, null, 0).copy(exercises = blocks), false) }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Продолжить тренировку")
        fun undoDeletion() {
            tap("Удалить")
            compose.onNodeWithText("Отменить").assertIsDisplayed().performClick()
            compose.onNodeWithText("Отменить").assertDoesNotExist()
            compose.onNodeWithContentDescription("Жим ногами, Кг, 2").assertTextEquals("85")
            compose.onNodeWithContentDescription("Готов, подход 2").assertIsOn()
        }
        compose.onNodeWithContentDescription("Удалить подход 2 «Жим ногами»").performScrollTo().performClick()
        undoDeletion()
        openExerciseActions("Жим ногами", 2)
        tap("Убрать из тренировки")
        undoDeletion()
        tap("Свернуть")
        tap("Продолжить тренировку")
        compose.onNodeWithText("1 / 3").assertExists()
        assertEquals(blocks, runBlocking { service.active() }?.exercises)
    }

    @Test fun activeWorkoutExposesTechniqueAndRowActionsWithoutLeavingTheWorkout() {
        val service = TestDiary()
        val exercise = Exercise("1", "Болгарские выпады", "strength", false, "legs", true)
        runBlocking {
            val first = service.start(null, null, 0)
            service.update(first.copy(exercises = listOf(
                Block("legs", exercise, listOf(Lift("first", 3000, 3, true), Lift("second", null, null))),
                Block("run", Exercise("2", "Бег", "cardio", false), emptyList(), Cardio(null, null)),
            )), false)
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Продолжить тренировку")
        fun action(label: String) = compose.onNodeWithContentDescription(label).performScrollTo().performClick()

        compose.onNodeWithText("Заменить").assertDoesNotExist()
        compose.onNodeWithContentDescription("Убрать из тренировки «Бег»").assertDoesNotExist()
        val controls = listOf(
            "Переместить упражнение «Болгарские выпады»",
            "Показать технику упражнения «Болгарские выпады»",
            "Добавить заметку к упражнению «Болгарские выпады»",
            "Действия упражнения «Болгарские выпады», позиция 1",
        ).map { compose.onNodeWithContentDescription(it).assertIsDisplayed().fetchSemanticsNode().boundsInRoot }
        controls.zipWithNext { left, right ->
            assertTrue("Overlapping exercise controls: $left and $right", left.right <= right.left)
            assertEquals(left.center.y, right.center.y, 1f)
        }
        assertEquals(controls[1].height, controls[1].width, 1f)
        action("Показать технику упражнения «Болгарские выпады»")
        tap("Закрыть")
        compose.onNodeWithText("1 / 2").assertExists()
        compose.onNodeWithText("Завершить тренировку").assertIsDisplayed()
        action("Удалить подход 1 «Болгарские выпады»")
        tap("Назад")
        compose.onNodeWithText("1 / 2").assertExists()
        action("Удалить подход 2 «Болгарские выпады»")
        compose.onNodeWithText("1 / 1").assertExists()
        action("Переместить упражнение «Болгарские выпады»")
        tap("Вниз")
        action("Переместить упражнение «Болгарские выпады»")
        compose.onNodeWithText("Вниз").assertIsNotEnabled()
        openExerciseActions("Бег")
        tap("Убрать из тренировки")
        compose.onNodeWithContentDescription("Действия упражнения «Бег», позиция 1").assertDoesNotExist()
        compose.onNodeWithText("Упражнение удалено").assertIsDisplayed()
        compose.mainClock.advanceTimeBy(5_100)
        compose.onNodeWithText("Отменить").assertDoesNotExist()
        compose.onNodeWithText("Бег").assertDoesNotExist()
        action("Название, дата и заметки")
        compose.onNodeWithText("Название тренировки").assertExists()
        compose.onNodeWithContentDescription("Болгарские выпады, + кг, 1").assertTextEquals("3")
    }

    @Test fun favoritesFilterSharesChangesBetweenCatalogAndPicker() {
        val service = object : TestDiary() {
            private var items = listOf(Exercise("1", "Приседания", "strength", false, "legs"),
                Exercise("2", "Мой бег", "cardio", true))
            override suspend fun catalog() = ExerciseCatalog(items)
            override suspend fun setFavorite(id: String, isFavorite: Boolean) {
                items = items.map { if (it.id == id) it.copy(isFavorite = isFavorite) else it }
            }
        }
        val diary = Diary(service, scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Упражнения")
        fun star(name: String) = compose.onNodeWithContentDescription("Избранное: $name")
        star("Приседания").assertIsOff().performScrollTo().performClick()
        star("Мой бег").assertIsOff().performScrollTo().performClick()
        tap("Начать тренировку")
        tap("Открыть каталог")
        tap("Фильтры")
        tap("Избранное")
        tap("Применить")
        star("Приседания").assertIsOn()
        star("Мой бег").assertIsOn().performScrollTo().performClick()
        star("Мой бег").assertDoesNotExist()
        star("Приседания").performScrollTo().performClick()
        compose.onNodeWithText("В избранном пока пусто").assertExists()
        compose.onNodeWithText("Выбрано 0").assertExists()
        tap("Показать все упражнения")
        star("Приседания").assertIsOff()
        star("Мой бег").assertIsOff()
    }

    @Test fun catalogFiltersAndPersonalExerciseDialogKeepTheSearch() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        tap("Упражнения")
        val search = compose.onNodeWithContentDescription("Поиск по названию")
        val filters = compose.onNodeWithText("Фильтры")
        val title = compose.onNodeWithText("Упражнения").fetchSemanticsNode().boundsInRoot
        val create = compose.onNodeWithText("Создать упражнение").fetchSemanticsNode().boundsInRoot
        assertTrue(create.left > title.right && create.center.y in title.top..title.bottom)
        filters.assertIsDisplayed().assert(hasText("0"))
        compose.onNodeWithText("Все").assertIsSelected()
        search.performTextReplacement("Приседания")
        filters.assert(hasText("0"))
        tap("Фильтры")
        compose.onNodeWithText("Все группы").assertIsSelected()
        val legs = compose.onNode(hasText("Ноги") and SemanticsMatcher.expectValue(SemanticsProperties.Role, Role.RadioButton))
        legs.performScrollTo().performClick().assertIsSelected()
        tap("Только мои")
        tap("Избранное")
        tap("Применить")
        filters.assert(hasText("4"))
        compose.onNodeWithContentDescription("Снять фильтр «Только мои»").assertExists()
        compose.onNodeWithContentDescription("Снять фильтр «Избранное»").assertExists()
        compose.onNodeWithText("Силовые").assertIsSelected()
        tap("Фильтры")
        tap("Только мои")
        tap("Отмена")
        filters.assert(hasText("4"))
        tap("Кардио")
        filters.assert(hasText("3"))
        tap("Фильтры")
        compose.onNodeWithText("Все группы").assertDoesNotExist()
        compose.onNodeWithText("Только мои").assertIsOn()
        tap("Отмена")
        search.assertTextEquals("Приседания")
        compose.onNodeWithText("Ничего не найдено").assertExists()
        tap("Сбросить фильтры")
        filters.assert(hasText("0"))
        compose.onNodeWithContentDescription("Показать технику упражнения «Приседания»").assertHasClickAction()
        search.performTextReplacement("Жим с паузой")
        tap("Создать упражнение")
        compose.onNode(hasText("Личное упражнение") and hasAnyAncestor(isDialog())).assertExists()
        compose.onNodeWithContentDescription("Название").assertTextEquals("Жим с паузой")
        tap("Отмена")
        search.assertTextEquals("Жим с паузой")
        tap("Фильтры")
        tap("Только мои")
        compose.onNodeWithText("Только мои").assertIsOn()
        tap("Применить")
        filters.assert(hasText("1"))
    }

    @Test fun catalogTechniqueCanBePausedAndResumed() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Упражнения")
        tap("Приседания")
        if (!android.animation.ValueAnimator.areAnimatorsEnabled()) tap("Воспроизвести")
        tap("Пауза")
        tap("Продолжить")
        compose.onNodeWithText("Пауза").assertExists()
        compose.onNodeWithText("Не удалось воспроизвести видео.").assertDoesNotExist()
        compose.onNode(hasText("Закрыть") and hasAnyAncestor(isDialog())).performScrollTo().performClick()
        compose.onNodeWithText("Приседания").assertExists()
    }

    @Test fun allVideosHaveDecodableFrames() {
        val assets = InstrumentationRegistry.getInstrumentation().targetContext.assets
        val demos = assets.open("technique/index.json").bufferedReader().use {
            Json.decodeFromString<Map<String, Demo>>(it.readText())
        }
        assertEquals(73, demos.size)
        demos.values.forEach { demo ->
            val reader = MediaMetadataRetriever()
            try {
                assets.openFd("technique/${demo.file}.mp4").use {
                    reader.setDataSource(it.fileDescriptor, it.startOffset, it.length)
                }
                checkNotNull(reader.getFrameAtTime(0)).recycle()
            } finally { reader.release() }
        }
    }
}

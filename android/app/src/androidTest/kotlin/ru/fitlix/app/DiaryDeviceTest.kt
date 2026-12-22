package ru.fitlix.app

import android.media.MediaMetadataRetriever
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import kotlinx.coroutines.*
import kotlinx.serialization.json.Json
import org.junit.*
import org.junit.Assert.*
import ru.fitlix.app.exercises.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.workouts.*
import java.time.LocalDate

internal class TestDiary : DiaryService {
    private val today get() = LocalDate.now().toString()
    private var current: Workout? = null
    private var result: Summary? = null
    override suspend fun overview(date: LocalDate) = Overview(today, Week(0, 0, emptyList()), emptyList(),
        current?.let { Entry(it.id, it.version, it.name, emptyList(), today) }, null)
    override suspend fun active() = current
    override suspend fun start(planId: String?, version: Int?, offset: Int) =
        Workout("1", 1, "Зал", today, "", today+"T12:00:00Z", emptyList()).also { current = it }
    override suspend fun catalog() = listOf(Exercise("1", "Приседания", "strength", false, "legs"))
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
            sets = listOf(ResultSet(1, set.weightGrams, checkNotNull(set.reps))))), true)
        current = null
    }
    override suspend fun summary(id: String) = checkNotNull(result)
    override suspend fun cancel(workout: Workout) { current = null }
    override suspend fun archive(id: String): Unit = error("unexpected")
    override suspend fun saveExercise(id: String?, name: String, group: String?): Exercise = error("unexpected")
}

class DiaryDeviceTest {
    @get:Rule val compose = createComposeRule()
    private val scope = MainScope()
    @After fun close() { scope.cancel() }

    private fun tap(text: String) {
        val node = compose.onNodeWithText(text)
        if (!node.isDisplayed()) node.performScrollTo()
        node.performClick()
    }

    @Test fun startRecordResumeAndFinish() {
        val diary = Diary(TestDiary(), scope) { fail() }
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "A") } }
        tap("Начать тренировку")
        tap("Открыть каталог")
        compose.onNodeWithContentDescription("Выбрать: Приседания").performScrollTo().performClick()
        tap("Добавить в тренировку")
        tap("Добавить подход")
        compose.onNodeWithContentDescription("Приседания, Кг, 1").performScrollTo().performTextReplacement("62,5")
        compose.onNodeWithContentDescription("Приседания, Повт., 1").performScrollTo().performTextReplacement("8")
        tap("Отметить подход 1")
        tap("Свернуть")
        tap("Продолжить тренировку")
        compose.onNodeWithContentDescription("Готов, подход 1").assertIsOn()
        tap("Завершить тренировку")
        compose.onNode(hasText("Завершить тренировку") and hasAnyAncestor(isDialog())).performClick()
        compose.onNodeWithText("62,5 кг × 8").performScrollTo().assertIsDisplayed()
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
        assertEquals(42, demos.size)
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

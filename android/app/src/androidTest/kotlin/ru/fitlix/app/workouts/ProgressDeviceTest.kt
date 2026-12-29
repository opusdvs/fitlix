package ru.fitlix.app.workouts

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.v2.createComposeRule
import kotlinx.coroutines.*
import org.junit.*
import org.junit.Assert.*
import ru.fitlix.app.DiaryScreen
import ru.fitlix.app.TestDiary
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.home.Diary
import ru.fitlix.app.ui.theme.FitlixTheme
import java.io.IOException

class ProgressDeviceTest {
    @get:Rule val compose = createComposeRule()
    private val scope = MainScope()
    @After fun close() { scope.cancel() }

    private val service = object : TestDiary() {
        var current = Summary("7", "Грудь", "2024-12-18", "После работы", listOf(
            ResultBlock("Жим", 2, sets = listOf(ResultSet(3, 60000, 12)), exerciseId = "1",
                comparison = ResultComparison("2024-12-15", listOf(SetChange(ResultSet(3, 60000, 10), 0, 2)))),
        ), false, version = 4)
        var reads = 0
        var offline = false
        override suspend fun summary(id: String): Summary {
            reads++
            if (offline) throw IOException()
            return current
        }
        override suspend fun history(id: String, countOnly: Boolean) = ExerciseHistory(
            Exercise("1", "Жим", "strength", false, "chest"), 1,
            listOf(HistoryWorkout(current.id, current.date, current.name, current.exercises.map { it.result() })),
        )
        override suspend fun editSummary(summary: Summary, offset: Int): Summary {
            current = summary.copy(version = summary.version + 1)
            return current
        }
    }
    private val diary = Diary(service, scope) { fail() }

    private fun tap(text: String) {
        val node = compose.onNodeWithText(text)
        if (!node.isDisplayed()) node.performScrollTo()
        node.performClick()
    }

    @Test fun historyOpensRecordWithResultsAndReturnsThroughExerciseTitle() {
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle { diary.openHistory("1") }
        compose.onNodeWithText("История упражнения").assertExists()
        tap("Открыть тренировку")
        compose.onNodeWithText("Завершена").assertExists()
        compose.onNodeWithText("После работы").assertExists()
        compose.onNodeWithText("+2 повт.").assertDoesNotExist()
        tap("Изменить")
        compose.onNodeWithContentDescription("Название").performScrollTo().performTextReplacement("Верх")
        tap("Сохранить изменения")
        compose.onNodeWithText("Верх").assertExists()
        tap("Удалить")
        tap("Оставить запись")
        tap("Жим")
        compose.onNodeWithText("История упражнения").assertExists()
        compose.onNodeWithText("Верх").assertExists()
    }

    @Test fun summaryShowsVolumeAndExplainsOnlyTheAddedLoadForPullUps() {
        service.current = service.current.copy(
            exercises = listOf(
                ResultBlock("Жим", 1, sets = listOf(ResultSet(1, 100250, 10)), volumeGramsBySet = mapOf(1 to "1002500")),
                ResultBlock("Подтягивания", 2, isBodyweight = true, sets = listOf(ResultSet(1, 2500, 8)),
                    volumeGramsBySet = mapOf(1 to "20000")),
            ),
            volume = WorkoutVolume("1022500", 2, 2, 1, VolumeComparison("2024-12-15", "1000000", 2, 2, "22500")),
        )
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle { diary.showSummary("7") }
        compose.onNodeWithText("Тренировочный объём").assertExists()
        compose.onNodeWithText("1\u00a0022,5 кг").assertExists()
        compose.onNodeWithText("+22,5 кг").assertExists()
        compose.onNodeWithText("1\u00a0000 кг").assertExists()
        compose.onNodeWithText("Учтено 2 из 3 подходов").assertExists()
        tap("Как считали")
        compose.onNodeWithText("2,5 кг × 8").assertExists()
        compose.onNodeWithText("20 кг").assertExists()
        compose.onAllNodesWithText("+22,5 кг").assertCountEquals(2)
        tap("Скрыть расчёт")
        compose.onNodeWithText("Расчёт объёма").assertDoesNotExist()
        compose.runOnIdle { assertEquals(1, service.reads) }
    }

    @Test fun previousSessionWithoutWeightsIsNotTreatedAsZero() {
        service.current = service.current.copy(
            volume = WorkoutVolume("720000", 1, 1, 0, VolumeComparison("2024-12-15", null, 0, 1, null)),
        )
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle { diary.showSummary("7") }
        compose.onNodeWithText("720 кг").assertExists()
        compose.onNodeWithText("15 декабря вы записали только повторы.").assertExists()
        compose.onNodeWithText("+720 кг").assertDoesNotExist()
    }

    @Test fun personalRecordsRemainSeparateFromTheLastSession() {
        service.current = service.current.copy(
            exercises = listOf(ResultBlock("Жим", 2, exerciseId = "1",
                sets = listOf(ResultSet(1, 82500, 6), ResultSet(3, null, 12)),
                comparison = ResultComparison("2024-12-15", listOf(SetChange(ResultSet(1, 77500, 6), 5000, 0))))),
            personalRecords = mapOf("1" to ExerciseRecords(
                weightGrams = PersonalRecord(80000, "2024-12-11", RecordSet(2, 1, 82500)),
                reps = PersonalRecord(10, "2024-12-15", RecordSet(2, 3, 12)),
            )),
        )
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle { diary.showSummary("7") }
        compose.onNodeWithText("+5 кг").assertExists()
        compose.onNodeWithText("Рекорд по весу").assertExists()
        compose.onNodeWithText("80 → 82,5 кг").assertExists()
        compose.onNodeWithText("Рекорд по повторениям").assertExists()
        compose.onNodeWithText("10 → 12").assertExists()
        tap("Личные рекорды")
        compose.onNodeWithText("11 декабря").assertExists()
        compose.onNodeWithText("Подход № 3").assertExists()
        compose.runOnIdle { assertEquals(1, service.reads) }
    }

    @Test fun failedSummaryKeepsSavedStatusAndRetriesOnlySummaryGet() {
        compose.setContent { FitlixTheme { DiaryScreen(diary, {}, "А") } }
        compose.runOnIdle {
            service.offline = true
            diary.showSummary("7")
        }
        compose.onNodeWithText("Сохранено").assertIsDisplayed()
        compose.onNodeWithText("Открыть календарь").assertExists()
        compose.runOnIdle { service.offline = false }
        tap("Повторить")
        compose.onNodeWithText("Сохранено").assertIsDisplayed()
        compose.onNodeWithText("60 × 10").assertExists()
        compose.onNodeWithText("60 × 12").assertExists()
        compose.onNodeWithText("+2 повт.").assertExists()
        compose.onNodeWithText("Что изменилось").assertExists()
        compose.onNodeWithText("Открыть календарь").assertHasClickAction()
        compose.runOnIdle { assertEquals(2, service.reads) }
    }
}

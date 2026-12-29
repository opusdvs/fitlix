package ru.fitlix.app.workouts

import java.io.IOException
import kotlinx.coroutines.test.runTest
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.ExerciseCatalog
import ru.fitlix.app.exercises.Filter
import ru.fitlix.app.exercises.RecentExercise
import ru.fitlix.app.home.Diary

@OptIn(kotlinx.coroutines.ExperimentalCoroutinesApi::class)
class FavoritesTest {
    private val shared = Exercise("1", "Жим лёжа", "strength", false, "chest", isFavorite = true)
    private val personal = Exercise("2", "Мой жим", "strength", true, "chest")

    @Test fun favoritesCombineWithAllOtherFilters() {
        val filter = Filter("жим", "strength", "chest", personal = true, favoritesOnly = true)
        val match = personal.copy(isFavorite = true)
        val catalog = listOf(shared, personal, match, match.copy(name = "Разводка"),
            match.copy(muscleGroup = "arms"), match.copy(type = "cardio", muscleGroup = null))
        assertEquals(listOf(match), catalog.filter(filter::matches))
    }

    @Test fun retryConfirmsTheSameChoiceWithoutChangingSelectionOrWorkout() = runTest {
        var attempts = 0
        val server = RecoveryService()
        val recent = listOf(RecentExercise(personal.id, "2024-12-16"))
        val service = object : DiaryService by server {
            override suspend fun catalog() = ExerciseCatalog(listOf(shared, personal), recent)
            override suspend fun setFavorite(id: String, isFavorite: Boolean) {
                assertEquals(personal.id, id)
                assertTrue(isFavorite)
                if (++attempts == 1) throw IOException()
            }
        }
        val diary = Diary(service, backgroundScope) { fail() }
        diary.resume()
        testScheduler.runCurrent()
        diary.openCatalog(true)
        testScheduler.runCurrent()
        diary.select(personal)
        diary.setFavorite(personal.id, true)
        testScheduler.runCurrent()
        assertTrue(diary.state.value.canRetry)
        assertEquals(listOf(shared, personal), diary.state.value.catalog.items)
        diary.retry()
        testScheduler.runCurrent()
        val catalog = diary.state.value.catalog
        assertEquals(2, attempts)
        assertEquals(recent, catalog.recent)
        assertEquals(listOf(shared, personal.copy(isFavorite = true)), catalog.items)
        assertEquals(listOf(personal.id), catalog.selected.map { it.id })
        assertEquals(server.first, server.remote)
        diary.addSelected()
        assertEquals(personal, diary.recorder!!.state.value.draft.blocks.last().exercise)
    }
}

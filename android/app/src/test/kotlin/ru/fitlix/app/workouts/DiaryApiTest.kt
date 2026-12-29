package ru.fitlix.app.workouts

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Test
import java.time.LocalDate
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.identity.*

class DiaryApiTest {
    private val token = "x".repeat(43)
    private val active = """{"id":"7","version":4,"status":"active","date":"2026-12-22","name":"Зал","notes":"","startedAt":"2026-12-22T12:00:00+03:00","exercises":[]}"""

    private fun withDiary(test: suspend (MockWebServer, DiaryApi) -> Unit) {
        MockWebServer().use { server ->
            val origin = server.url("/").toString().trimEnd('/')
            val store = object : SessionStore {
                var value: SessionCookie? = SessionCookie("abc", Long.MAX_VALUE)
                override fun read() = value
                override fun write(cookie: SessionCookie?) { value = cookie }
            }
            val session = SessionRepository(IdentityApi(origin), store)
            val api = DiaryApi(session, "1")
            server.enqueue(MockResponse().setBody("""{"userId":"1","email":"a@example.com","name":null,"csrfToken":"$token"}"""))
            runBlocking {
                session.restore()
                server.takeRequest()
                test(server, api)
            }
        }
    }

    @Test fun recentExercisesKeepTheOrderAndDatesReturnedWithTheCatalog() = withDiary { server, api ->
        server.enqueue(MockResponse().setBody("""{"exercises":[
            {"id":"33","name":"Бег","type":"cardio","isPersonal":false},
            {"id":"1","name":"Приседания","type":"strength","muscleGroup":"legs","isPersonal":false}
        ],"recent":[{"exerciseId":"1","date":"2024-12-16"},{"exerciseId":"33","date":"2024-12-14"}]}"""))
        val catalog = api.catalog()
        assertEquals(listOf("1" to "2024-12-16", "33" to "2024-12-14"), catalog.recent.map { it.exerciseId to it.date })
    }

    @Test fun favoritesBelongToTheSessionAndMissingFlagsDefaultToFalse() = withDiary { server, api ->
        server.enqueue(MockResponse().setBody("""{"exercises":[
            {"id":"3","name":"Бег","type":"cardio","isPersonal":false,"isFavorite":true},
            {"id":"4","name":"Гребля","type":"cardio","isPersonal":true}
        ]}"""))
        val catalog = api.catalog()
        assertTrue(catalog.recent.isEmpty())
        assertEquals(listOf(true, false), catalog.exercises.map { it.isFavorite })
        server.takeRequest()
        for (favorite in listOf(false, true)) {
            server.enqueue(MockResponse().setResponseCode(204))
            api.setFavorite("3", favorite)
            val sent = server.takeRequest()
            assertEquals("PUT /api/v1/exercises/3/favorite HTTP/1.1", sent.requestLine)
            assertEquals("__Host-fitlix_session=abc", sent.getHeader("Cookie"))
            assertEquals(token, sent.getHeader("X-CSRF-Token"))
            assertEquals("""{"isFavorite":$favorite}""", sent.body.readUtf8())
        }
    }

    @Test fun exerciseNotesUseTheCurrentSessionAndReappearInTheActiveWorkout() = withDiary { server, api ->
        server.enqueue(MockResponse().setResponseCode(204))
        api.setExerciseNote("7", "Спинка на 4")
        val saved = server.takeRequest()
        assertEquals("PUT /api/v1/exercises/7/note HTTP/1.1", saved.requestLine)
        assertEquals(token, saved.getHeader("X-CSRF-Token"))
        assertEquals("""{"note":"Спинка на 4"}""", saved.body.readUtf8())

        server.enqueue(MockResponse().setBody(active.dropLast(3) + """[{
            "id":"a","exercise":{"id":"7","name":"Жим ногами","type":"strength",
            "isPersonal":false,"muscleGroup":"legs","note":"Спинка на 4"},"sets":[]}]}"""))
        assertEquals("Спинка на 4", api.active()!!.exercises.single().exercise.note)
        server.takeRequest()

        server.enqueue(MockResponse().setResponseCode(204))
        api.setExerciseNote("7", null)
        val deleted = server.takeRequest()
        assertEquals("DELETE /api/v1/exercises/7/note HTTP/1.1", deleted.requestLine)
        assertEquals(token, deleted.getHeader("X-CSRF-Token"))
        assertEquals(0L, deleted.bodySize)
    }

    @Test fun startFromPlanUsesCurrentSessionAndOpensExistingWorkout() = withDiary { server, api ->
        val origin = server.url("/").toString().trimEnd('/')
        server.enqueue(MockResponse().setBody(active))
        assertEquals(4, api.start("7", 3, 180).version)
        val sent = server.takeRequest()
        assertEquals("POST /api/v1/workouts/7/plan/start HTTP/1.1", sent.requestLine)
        assertEquals(origin, sent.getHeader("Origin"))
        assertEquals("__Host-fitlix_session=abc", sent.getHeader("Cookie"))
        assertEquals(token, sent.getHeader("X-CSRF-Token"))
        assertEquals("""{"version":3,"utcOffsetMinutes":180}""", sent.body.readUtf8())
    }

    @Test fun backdatedStartSendsLocalDateAndAcceptsAnAlreadyActiveWorkoutUnchanged() = withDiary { server, api ->
        server.enqueue(MockResponse().setBody(active))
        val workout = api.startDate(LocalDate.of(2026, 12, 15), 180)
        assertEquals("2026-12-22", workout.date)
        val sent = server.takeRequest()
        assertEquals("POST /api/v1/workouts HTTP/1.1", sent.requestLine)
        assertEquals(token, sent.getHeader("X-CSRF-Token"))
        assertEquals("""{"date":"2026-12-15","utcOffsetMinutes":180}""", sent.body.readUtf8())
    }

    @Test fun repeatUsesSourceVersionAndReceivesSourceAndDatedHints() = withDiary { server, api ->
        val repeated = active.dropLast(3) + """[{
            "id":"fad709ff-7ad1-4adb-aa6a-be77e8e31755",
            "exercise":{"id":"1","name":"Бег","type":"cardio","isPersonal":false},
            "sets":[],"cardio":{"durationMinutes":null,"distanceMeters":null,"completed":false}}],
            "sourceWorkout":{"id":"4","version":2,"date":"2026-12-15"},
            "previousResults":[{"blockId":"fad709ff-7ad1-4adb-aa6a-be77e8e31755","date":"2026-12-15",
                "cardio":{"durationMinutes":20,"distanceMeters":3200}}]}"""
        for (code in listOf(201, 200)) {
            server.enqueue(MockResponse().setResponseCode(code).setBody(repeated))
            val workout = api.repeat("4", 2, -120)
            val sent = server.takeRequest()
            assertEquals("POST /api/v1/workouts/4/repeat HTTP/1.1", sent.requestLine)
            assertEquals(token, sent.getHeader("X-CSRF-Token"))
            assertEquals("""{"version":2,"utcOffsetMinutes":-120}""", sent.body.readUtf8())
            assertEquals("2026-12-15", workout.sourceWorkout?.date)
            val previous = workout.previousResults.single()
            assertEquals("2026-12-15", previous.date)
            assertEquals(3200, previous.cardio?.distanceMeters)
        }
    }

    @Test fun saveMixedWorkoutSendsClearedFieldsAndUncheckedResults() = withDiary { server, api ->
        server.enqueue(MockResponse().setBody(active))
        val workout = checkNotNull(api.active())
        val read = server.takeRequest()
        assertEquals("GET /api/v1/workouts/active HTTP/1.1", read.requestLine)
        assertEquals("__Host-fitlix_session=abc", read.getHeader("Cookie"))
        assertNull(read.getHeader("X-CSRF-Token"))
        val blocks = listOf(
            Block("a", Exercise("1", "Приседания", "strength", false), listOf(Lift("s", null, 8))),
            Block("b", Exercise("2", "Бег", "cardio", false), emptyList(), Cardio(20, null, true)),
        )
        server.enqueue(MockResponse().setBody(active))
        api.update(workout.copy(exercises = blocks), details = false)
        val sent = server.takeRequest()
        assertEquals("PUT /api/v1/workouts/7/exercises HTTP/1.1", sent.requestLine)
        assertEquals(token, sent.getHeader("X-CSRF-Token"))
        val expected = """{"version":4,"exercises":[
            {"id":"a","exerciseId":"1","sets":[{"id":"s","weightGrams":null,"reps":8,"completed":false}]},
            {"id":"b","exerciseId":"2","cardio":{"durationMinutes":20,"distanceMeters":null,"completed":true}}
        ]}"""
        assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(sent.body.readUtf8()))
    }
}

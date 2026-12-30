package ru.fitlix.app.workouts

import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import ru.fitlix.app.identity.*

class ProgressApiTest {
    private val token = "x".repeat(43)
    private val server = MockWebServer()
    private lateinit var api: ProgressApi
    private val summary = """{
        "id":"7","version":4,"status":"completed","date":"2026-12-18","name":"Зал","notes":"","isFirstWorkout":false,
        "volume":{"grams":null,"countedSets":0,"completedSets":1,"skippedSets":2,
            "comparison":{"date":"2026-12-15","grams":"600000","countedSets":1,"completedSets":1,"deltaGrams":null}},
        "exercises":[
            {"position":2,"exerciseId":"1","name":"Жим","isBodyweight":false,
             "sets":[{"number":3,"weightGrams":null,"reps":12}],
             "comparison":{"date":"2026-12-15","sets":[
                 {"previous":{"number":3,"weightGrams":60000,"reps":10},"weightGramsDelta":null,"repsDelta":2}]}},
            {"position":4,"exerciseId":"2","name":"Бег","cardio":{"durationMinutes":20,"distanceMeters":null},
             "comparison":{"date":"2026-12-15","cardio":{
                 "previous":{"durationMinutes":15,"distanceMeters":3000},"durationMinutesDelta":5,"distanceMetersDelta":null}}}
        ]}"""

    @Before fun authenticate() {
        val store = object : SessionStore {
            var value: SessionCookie? = SessionCookie("abc", Long.MAX_VALUE)
            override fun read() = value
            override fun write(cookie: SessionCookie?) { value = cookie }
        }
        val session = SessionRepository(IdentityApi(server.url("/").toString().trimEnd('/')), store)
        api = ProgressApi(session, "1")
        server.enqueue(MockResponse().setBody("""{"userId":"1","email":"a@example.com","name":null,"csrfToken":"$token"}"""))
        runBlocking { session.restore() }
        server.takeRequest()
    }

    @After fun close() = server.shutdown()

    @Test fun summaryReadsVersionExerciseIdsAndServerComparisons() = runBlocking {
        server.enqueue(MockResponse().setBody(summary))
        val record = api.summary("7")
        val request = server.takeRequest()
        assertEquals("GET /api/v1/workouts/7/summary HTTP/1.1", request.requestLine)
        assertEquals("__Host-fitlix_session=abc", request.getHeader("Cookie"))
        assertEquals(4, record.version)
        assertNull(record.volume?.grams)
        assertEquals("600000", record.volume?.comparison?.grams)
        assertNull(record.volume?.comparison?.deltaGrams)
        assertEquals(listOf("1", "2"), record.exercises.map { it.exerciseId })
        assertEquals(2, record.exercises.first().comparison!!.sets.single().repsDelta)
        assertEquals(5, record.exercises.last().comparison!!.cardio!!.durationMinutesDelta)
    }

    @Test fun summaryKeepsVolumeByOriginalSetNumber() = runBlocking {
        val result = """{
            "id":"7","version":4,"status":"completed","date":"2026-12-18","name":"Зал","notes":"","isFirstWorkout":true,
            "volume":{"grams":"20000","countedSets":1,"completedSets":1,"skippedSets":1,
                "comparison":{"date":"2026-12-14","grams":"20250","countedSets":1,"completedSets":1,"deltaGrams":"-250"}},
            "exercises":[{"position":1,"exerciseId":"11","name":"Подтягивания","isBodyweight":true,
                "sets":[{"number":2,"weightGrams":2500,"reps":8}],"volumeGramsBySet":{"2":"20000"}}]
        }"""
        server.enqueue(MockResponse().setBody(result))
        val record = api.summary("7")
        assertEquals("20000", record.volume?.grams)
        val comparison = requireNotNull(record.volume?.comparison)
        assertEquals(MetricChange("−0,25 кг", ChangeDirection.Decrease), comparison.volumeChange())
        assertEquals(MetricChange("+0,25 кг", ChangeDirection.Increase), comparison.copy(deltaGrams = "250").volumeChange())
        assertEquals(MetricChange("Без изменений"), comparison.copy(deltaGrams = "0").volumeChange())
        assertNull(comparison.copy(deltaGrams = null).volumeChange())
        assertEquals(mapOf(2 to "20000"), record.exercises.single().volumeGramsBySet)
    }

    @Test fun personalRecordsKeepTheOriginalBlockAndSetAndStayOutOfEdits() = runBlocking {
        val result = summary.replace(""""exercises":""", """
            "personalRecords":{"1":{
                "weightGrams":{"previousValue":80000,"previousDate":"2026-12-11"},
                "reps":{"previousValue":10,"previousDate":"2026-12-15",
                    "improvement":{"position":2,"number":3,"value":12}}}},
            "exercises":""")
        server.enqueue(MockResponse().setBody(result))
        val current = api.summary("7")
        val records = current.personalRecords.getValue("1")
        assertNull(records.weightGrams?.improvement)
        assertEquals(RecordSet(2, 3, 12), records.reps.improvement)
        assertEquals("2026-12-15", records.reps.previousDate)
        server.takeRequest()
        server.enqueue(MockResponse().setBody(summary))
        assertTrue(api.editSummary(current, 0).personalRecords.isEmpty())
        assertFalse(server.takeRequest().body.readUtf8().contains("personalRecords"))
    }

    @Test fun editSendsOnlyVersionDetailsAndCompletedResultsWithOriginalNumbers() = runBlocking {
        server.enqueue(MockResponse().setBody(summary))
        val record = api.summary("7")
        server.takeRequest()
        server.enqueue(MockResponse().setBody(summary.replace("\"version\":4", "\"version\":5")))
        assertEquals(5, api.editSummary(record, 180).version)
        val edit = server.takeRequest()
        assertEquals("PUT /api/v1/workouts/7/summary HTTP/1.1", edit.requestLine)
        assertEquals(token, edit.getHeader("X-CSRF-Token"))
        val expected = """{"version":4,"utcOffsetMinutes":180,"date":"2026-12-18","name":"Зал","notes":"",
            "exercises":[{"position":2,"sets":[{"number":3,"weightGrams":null,"reps":12}]},
                         {"position":4,"cardio":{"durationMinutes":20,"distanceMeters":null}}]}"""
        assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(edit.body.readUtf8()))
    }

    @Test fun deleteChecksVersionAndSession() = runBlocking {
        server.enqueue(MockResponse().setResponseCode(204))
        api.deleteSummary("7", 5)
        val sent = server.takeRequest()
        assertEquals("DELETE /api/v1/workouts/7/summary?version=5 HTTP/1.1", sent.requestLine)
        assertEquals(token, sent.getHeader("X-CSRF-Token"))
        assertEquals(server.url("/").toString().trimEnd('/'), sent.getHeader("Origin"))
    }

    @Test fun historyCountAndRepeatedBlocksUseSameExerciseEvenAfterTypeChange() = runBlocking {
        val fields = """"exercise":{"id":"3","isPersonal":true,"type":"cardio","name":"Тяга"},"workoutCount":1"""
        server.enqueue(MockResponse().setBody("{$fields}"))
        assertEquals(1, api.history("3", countOnly = true).workoutCount)
        assertEquals("GET /api/v1/exercises/3/history?countOnly=true HTTP/1.1", server.takeRequest().requestLine)
        server.enqueue(MockResponse().setBody("""{$fields,"workouts":[{
            "id":"7","date":"2026-12-18","name":"","results":[
              {"position":1,"sets":[{"number":3,"weightGrams":20000,"reps":10}]},
              {"position":5,"sets":[{"number":2,"weightGrams":null,"reps":5}]}]}]}"""))
        val workout = api.history("3").workouts.single()
        assertEquals("GET /api/v1/exercises/3/history HTTP/1.1", server.takeRequest().requestLine)
        assertEquals(listOf(1, 5), workout.results.map { it.position })
        assertEquals(listOf(3, 2), workout.results.map { it.sets.single().number })
    }
}

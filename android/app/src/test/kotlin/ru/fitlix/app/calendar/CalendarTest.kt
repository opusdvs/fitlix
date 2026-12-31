package ru.fitlix.app.calendar

import kotlinx.coroutines.*
import kotlinx.coroutines.flow.first
import kotlinx.serialization.json.*
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.junit.Assert.*
import org.junit.Test
import ru.fitlix.app.home.Diary
import ru.fitlix.app.home.Page
import ru.fitlix.app.home.Entry
import ru.fitlix.app.home.Preview
import ru.fitlix.app.workouts.workoutTitle
import ru.fitlix.app.home.cardioText
import ru.fitlix.app.workouts.DiaryService
import ru.fitlix.app.identity.*
import ru.fitlix.app.workouts.DiaryApi
import java.time.LocalDate
import java.time.YearMonth

class CalendarTest {
    @Test fun activeWorkoutKeepsItsOwnDateAndProgressWhenUnnamedOrBackdated() {
        val today = LocalDate.of(2026, 12, 30)
        val exercises = listOf(Preview("Жим ногами", 2, completedSetCount = 1),
            Preview("Бег", 0, cardioCompleted = true), Preview("Тяга", 2), Preview("Планка", 0))
        val active = Entry("2", 1, "", exercises, today.toString(), "2026-12-30T15:14:00+03:00")
        assertEquals("Жим ногами, бег и ещё 2", workoutTitle(active.name, exercises.map { it.name }))
        assertEquals("30 декабря, 15:14 · 1 из 4 подходов", active.calendarDetail(today))
        assertEquals("29 февраля 2024 · 1 из 4 подходов", active.copy(date = "2024-02-29").calendarDetail(today))
        assertEquals("30 декабря, 15:14", active.copy(exercises = emptyList()).calendarDetail(today))
        assertEquals("Активная тренировка", workoutTitle("", emptyList()))
    }

    private val token = "x".repeat(43)
    private fun withCalendar(test: suspend CoroutineScope.(MockWebServer, DiaryService) -> Unit) {
        MockWebServer().use { server ->
            val store = object : SessionStore {
                var value: SessionCookie? = SessionCookie("abc", Long.MAX_VALUE)
                override fun read() = value
                override fun write(cookie: SessionCookie?) { value = cookie }
            }
            val session = SessionRepository(IdentityApi(server.url("/").toString().trimEnd('/')), store)
            server.enqueue(MockResponse().setBody("""{"userId":"1","email":"a@example.com","name":null,"csrfToken":"$token"}"""))
            runBlocking {
                session.restore()
                server.takeRequest()
                withTimeout(5000) { test(server, DiaryApi(session, "1")) }
            }
        }
    }

    private val month = """{"month":"2026-12","plannedCount":1,"completedCount":1,"days":[
        {"date":"2026-12-15","plannedCount":1,"completedCount":1,"workouts":[
            {"id":"5","version":3,"status":"planned","name":"План","notes":"","exercises":["Бег"],
             "goals":[{"setCount":0,"durationMinutes":20}]},
            {"id":"6","version":1,"status":"completed","name":"Зал",
             "result":{"exerciseCount":2,"setCount":3,"durationMinutes":11,"distanceMeters":null}}
        ]}]}"""

    @Test fun calendarLoadsBothKindsOnTheSameDay() = withCalendar { server, api ->
        server.enqueue(MockResponse().setBody(month))
        val data = api.month(YearMonth.of(2026, 12))
        val read = server.takeRequest()
        assertEquals("GET /api/v1/workouts/calendar?month=2026-12 HTTP/1.1", read.requestLine)
        assertEquals("__Host-fitlix_session=abc", read.getHeader("Cookie"))
        val entries = data.days.single().workouts
        assertEquals(listOf("5", "6"), entries.map { it.id })
        assertEquals(20, entries.first().goals.single().durationMinutes)
        assertEquals(3, entries.last().result?.setCount)
    }

    @Test fun calendarDisplaysCardioTotalsLargerThanASingleResult() = withCalendar { server, api ->
        server.enqueue(MockResponse().setBody(month.replace(
            """"setCount":3,"durationMinutes":11,"distanceMeters":null""",
            """"setCount":0,"durationMinutes":3000000000,"distanceMeters":4000000123""",
        )))
        val data = api.month(YearMonth.of(2026, 12))
        val result = data.days.single().workouts.last().result!!
        assertEquals("3000000000 мин · 4000000,123 км", cardioText(result.durationMinutes, result.distanceMeters))
    }

    private val runId = "f31f6761-4adf-4078-a782-a11699a64c64"
    private val liftId = "f31f6761-4adf-4078-a782-a11699a64c65"
    private val setId = "f31f6761-4adf-4078-a782-a11699a64c66"
    private val run = """{"id":"$runId","exerciseId":"12","name":"Бег","isPersonal":false,"isBodyweight":false,
        "cardio":{"durationMinutes":null,"distanceMeters":1234}}"""
    private val lift = """{"id":"$liftId","exerciseId":"13","name":"Брусья","isPersonal":false,"isBodyweight":true,
        "sets":[{"id":"$setId","weightGrams":500,"reps":null}]}"""
    private fun plan(
        version: Int = 1, date: String = "2026-12-15", blocks: String = "$run,$lift", id: String = "5", name: String = "План",
    ) =
        """{"id":"$id","version":$version,"status":"planned","name":"$name","notes":"","date":"$date","exercises":[$blocks]}"""

    @Test fun personalAndCatalogExercisesCanShareANameInASavedPlan() = withCalendar { server, api ->
        val personal = run.replace(runId, liftId).replace("\"12\"", "\"50\"").replace("\"isPersonal\":false", "\"isPersonal\":true")
        server.enqueue(MockResponse().setBody(plan(blocks = "$run,$personal")))
        val blocks = api.plan("5").edit().draft.blocks
        assertEquals(listOf(false, true), blocks.map { it.exercise.isPersonal })
    }

    @Test fun copyKeepsThePreferredDayAcrossShortMonths() {
        val today = LocalDate.of(2027, 1, 21)
        val choice = CopyChoice("5", 3, "Бег", today, planned = true, target = today.withDayOfMonth(31))
        val february = choice.stepMonth(1, today)
        assertEquals("2027-02-28", february.target.toString())
        assertEquals("2027-03-31", february.stepMonth(1, today).target.toString())
        assertEquals(today, february.select(LocalDate.of(2027, 2, 1)).stepMonth(-1, today).target)
    }

    @Test fun copyOpensAnIndependentDraftThenPostsEditedNameAndOrderedGoals() = withCalendar { server, api ->
        val diary = Diary(api, this) { fail() }
        val today = LocalDate.now()
        // Keep this request sequence independent of the current week's background refresh.
        val target = today.plusWeeks(1)
        val source = today.minusDays(1)
        try {
            diary.copyPlan(CopyChoice("5", 3, "План", source, true, source))
            assertFalse(diary.state.value.loading)
            assertEquals(1, server.requestCount) // Only the session was loaded.
            server.enqueue(MockResponse().setBody("""{"version":3,"name":"План","exercises":[$run,$lift]}"""))
            diary.copyPlan(CopyChoice("5", 3, "План", source, true, target))
            val state = diary.state.first { !it.loading }
            assertEquals(Page.Calendar, state.page)
            assertEquals("GET /api/v1/workouts/5/plan-copy HTTP/1.1", server.takeRequest().requestLine)
            val calendar = diary.calendar
            val form = checkNotNull(calendar.state.value.form)
            assertNull(form.original)
            assertTrue(form.draft.blocks.flatMap { it.lines }.none { it.done })
            assertEquals("План", form.draft.name)
            assertEquals(target.toString(), form.draft.date)
            calendar.edit { copy(name = "Отдельный план") }
            server.enqueue(MockResponse().setResponseCode(201).setBody(
                plan(date = target.toString(), id = "6", name = "Отдельный план")))
            server.enqueue(MockResponse().setBody("""{"month":"${YearMonth.from(target)}",
                "plannedCount":1,"completedCount":0,"days":[]}"""))
            calendar.save()
            calendar.state.first { it.form == null && it.month != null }
            assertEquals(target, calendar.selected)
            val saved = server.takeRequest()
            assertEquals("POST /api/v1/workouts/plans HTTP/1.1", saved.requestLine)
            val sent = Json.parseToJsonElement(saved.body.readUtf8()).jsonObject
            val expected = """{"copyFrom":"5","requestId":"${form.requestId}","date":"$target","utcOffsetMinutes":${sent["utcOffsetMinutes"]},
                "name":"Отдельный план","notes":"","exercises":[
                {"id":"$runId","exerciseId":"12","cardio":{"durationMinutes":null,"distanceMeters":1234}},
                {"id":"$liftId","exerciseId":"13","sets":[{"id":"$setId","weightGrams":500,"reps":null}]}
            ]}"""
            assertEquals(Json.parseToJsonElement(expected), sent)
        } finally {
            diary.close()
        }
    }

    @Test fun copyRequiresTheDisplayedVersionAndRejectsChangedExerciseTypes() = withCalendar { server, api ->
        val diary = Diary(api, this) { fail() }
        val today = LocalDate.now()
        try {
            server.enqueue(MockResponse().setBody("""{"version":4,"name":"План","exercises":[]}"""))
            diary.copyPlan(CopyChoice("5", 3, "План", today, true))
            assertNotNull(diary.state.first { !it.loading }.error)
            assertFalse(diary.calendar.editing)
            server.enqueue(MockResponse().setResponseCode(409).setBody("""{"code":"workout_exercise_changed"}"""))
            diary.copyPlan(CopyChoice("5", 4, "План", today, true))
            val state = diary.state.first { !it.loading }
            assertTrue(state.error.orEmpty().contains("Тип упражнения"))
            assertFalse(state.canRetry)
            assertFalse(diary.calendar.editing)
        } finally {
            diary.close()
        }
    }

    @Test fun movePreservesOptionalGoalsIdsAndOrderWithoutSendingResults() = withCalendar { server, api ->
        server.enqueue(MockResponse().setBody(plan()))
        val existing = api.plan("5")
        assertEquals("GET /api/v1/workouts/5/plan HTTP/1.1", server.takeRequest().requestLine)
        val edited = existing.edit().let { it.copy(draft = it.draft.move(runId, 1).copy(date = "2028-01-03")) }
        server.enqueue(MockResponse().setBody(plan(2, "2028-01-03", "$lift,$run")))
        assertEquals(2, api.savePlan(edited, 180).version)
        val saved = server.takeRequest()
        assertEquals("PUT /api/v1/workouts/5/plan HTTP/1.1", saved.requestLine)
        assertEquals(token, saved.getHeader("X-CSRF-Token"))
        val expected = """{"version":1,"date":"2028-01-03","utcOffsetMinutes":180,"name":"План","notes":"","exercises":[
            {"id":"$liftId","exerciseId":"13","sets":[{"id":"$setId","weightGrams":500,"reps":null}]},
            {"id":"$runId","exerciseId":"12","cardio":{"durationMinutes":null,"distanceMeters":1234}}
        ]}"""
        assertEquals(Json.parseToJsonElement(expected), Json.parseToJsonElement(saved.body.readUtf8()))
        server.enqueue(MockResponse().setResponseCode(204))
        api.deletePlan("5", 2)
        val deleted = server.takeRequest()
        assertEquals("DELETE /api/v1/workouts/5/plan?version=2 HTTP/1.1", deleted.requestLine)
        assertEquals(token, deleted.getHeader("X-CSRF-Token"))
    }

    @Test fun changingMonthRemembersPreferredDayRejectsStaleDataAndKeepsSelectionOnRetry() = withCalendar { server, api ->
        val calendar = CalendarController(api, this) { fail() }
        server.enqueue(MockResponse().setBody(month))
        calendar.open(LocalDate.of(2026, 12, 31))
        calendar.state.first { it.month != null }
        calendar.stepMonth(1)
        assertEquals("2027-01-31", calendar.selected.toString())
        calendar.stepMonth(1)
        assertEquals("2027-02-28", calendar.selected.toString())
        server.enqueue(MockResponse().setResponseCode(503))
        calendar.stepMonth(1)
        assertEquals("2027-03-31", calendar.selected.toString())
        assertNull(calendar.state.first { it.error != null }.month)
        server.enqueue(MockResponse().setBody("""{"month":"2027-03","plannedCount":0,"completedCount":0,"days":[]}"""))
        calendar.select(LocalDate.of(2027, 3, 5))
        calendar.refresh()
        assertEquals("2027-03", calendar.state.first { it.month != null }.month?.month)
        assertEquals("2027-03-05", calendar.selected.toString())
    }

    @Test fun newPlanCanReturnToTodayButCannotBeBackdated() = withCalendar { server, api ->
        val today = LocalDate.now()
        val calendar = CalendarController(api, this) { fail() }
        server.enqueue(MockResponse().setBody("""{"month":"${YearMonth.from(today)}","plannedCount":0,"completedCount":0,"days":[]}"""))
        calendar.open(today)
        calendar.state.first { it.month != null }
        calendar.create()
        assertEquals(today.toString(), calendar.state.value.form?.draft?.date)
        calendar.movePlan(today.plusDays(1))
        calendar.confirmMove()
        assertEquals(today.plusDays(1).toString(), calendar.state.value.form?.draft?.date)
        calendar.movePlan(today.minusDays(1))
        calendar.confirmMove()
        assertEquals(today.plusDays(1).toString(), calendar.state.value.form?.draft?.date)
        calendar.movePlan(today)
        calendar.confirmMove()
        assertEquals(today.toString(), calendar.state.value.form?.draft?.date)
    }

    @Test fun theCalendarFollowsTodayAtMidnightUnlessAnotherDayIsSelected() = withCalendar { _, api ->
        val calendar = CalendarController(api, this) { fail() }
        val previous = LocalDate.now().withDayOfMonth(10)
        calendar.select(previous)
        calendar.dayChanged(previous, previous.plusDays(1))
        assertEquals(previous.plusDays(1), calendar.selected)
        calendar.select(previous.minusDays(1))
        calendar.dayChanged(previous.plusDays(1), previous.plusDays(2))
        assertEquals(previous.minusDays(1), calendar.selected)
    }

    @Test fun newPlanWhoseDateHasPassedKeepsInputUntilAnotherDateIsSelected() = withCalendar { server, api ->
        val today = LocalDate.now()
        val calendar = CalendarController(api, this) { fail() }
        server.enqueue(MockResponse().setBody("""{"month":"${YearMonth.from(today)}","plannedCount":0,"completedCount":0,"days":[]}"""))
        calendar.open(today)
        calendar.state.first { it.month != null }
        calendar.create()
        calendar.edit { copy(date = today.minusDays(1).toString(), name = "Пробежка") }
        calendar.dayChanged(today, today.plusDays(1))
        assertEquals(today, calendar.selected)
        assertTrue(calendar.state.value.needsNewDate(today))
        calendar.save()
        assertFalse(calendar.state.value.saving)
        calendar.movePlan()
        assertEquals(today, calendar.state.value.moveTarget)
        calendar.confirmMove()
        assertFalse(calendar.state.value.needsNewDate(today))
        assertEquals("Пробежка", calendar.state.value.form?.draft?.name)
        assertEquals(today.toString(), calendar.state.value.form?.draft?.date)
    }

    @Test fun failedCreationKeepsInputAndRetriesSameRequestOnlyOnce() = withCalendar { server, api ->
        val calendar = CalendarController(api, this) { fail() }
        val date = LocalDate.now().plusDays(2)
        val empty = """{"month":"${YearMonth.from(date)}","plannedCount":0,"completedCount":0,"days":[]}"""
        server.enqueue(MockResponse().setBody(empty))
        calendar.open(date)
        calendar.state.first { it.month != null }
        server.takeRequest()
        calendar.create()
        calendar.edit { copy(name = "План") }
        server.enqueue(MockResponse().setResponseCode(503))
        calendar.save()
        calendar.save()
        val failed = calendar.state.first { it.error != null }
        assertFalse(failed.needsNewDate(date.plusDays(1)))
        assertEquals("План", failed.form?.draft?.name)
        val first = server.takeRequest()
        assertEquals("POST /api/v1/workouts/plans HTTP/1.1", first.requestLine)
        assertEquals(token, first.getHeader("X-CSRF-Token"))
        val sent = Json.parseToJsonElement(first.body.readUtf8()).jsonObject
        assertEquals(date.toString(), sent["date"]?.jsonPrimitive?.content)
        assertEquals(36, sent["requestId"]?.jsonPrimitive?.content?.length)
        assertFalse("version" in sent)
        server.enqueue(MockResponse().setBody(plan(date = date.toString(), blocks = "")))
        server.enqueue(MockResponse().setBody("""{"month":"${YearMonth.from(date)}","plannedCount":1,"completedCount":0,
            "days":[{"date":"$date","plannedCount":1,"completedCount":0,"workouts":[
            {"id":"5","version":1,"status":"planned","name":"План","notes":"","exercises":[],"goals":[]}]}]}"""))
        calendar.save()
        calendar.state.first { it.form == null && it.month != null }
        assertEquals(sent, Json.parseToJsonElement(server.takeRequest().body.readUtf8()))
        assertEquals(date, calendar.selected)
        calendar.create()
        assertNotEquals(failed.form?.requestId, calendar.state.value.form?.requestId)
    }

    @Test fun lostUpdateIsConfirmedOnlyByTheNextMatchingVersion() = withCalendar { server, api ->
        server.enqueue(MockResponse().setBody(plan()))
        val original = api.plan("5").edit()
        val date = "2030-01-03"
        val moved = original.copy(draft = original.draft.copy(date = date))
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"code":"plan_conflict","plan":${plan(2, date)}}"""))
        assertEquals(2, api.savePlan(moved, 0).version)
        // The network dropped after an update. Reading the plan back must preserve other clients' edits.
        server.enqueue(MockResponse().setBody("{"))
        server.enqueue(MockResponse().setBody(plan(2, date, "$lift,$run")))
        try {
            api.savePlan(moved, 0)
            fail("Порядок упражнений изменился")
        } catch (e: ApiFailure) {
            assertEquals(409, e.status)
        }
    }

    @Test fun changingAPlanElsewhereRequiresExplicitReloadBeforeDelete() = withCalendar { server, api ->
        val calendar = CalendarController(api, this) { fail() }
        val date = LocalDate.of(2026, 12, 15)
        server.enqueue(MockResponse().setBody(month))
        calendar.open(date)
        val day = calendar.state.first { it.month != null }.month!!.days.single()
        server.enqueue(MockResponse().setBody(plan(3)))
        calendar.view(day.workouts.first())
        calendar.state.first { it.details != null }
        calendar.editPlan()
        calendar.edit { copy(notes = "Правка с телефона") }
        server.enqueue(MockResponse().setResponseCode(409).setBody("""{"code":"plan_conflict","plan":${plan(4)}}"""))
        calendar.save()
        val conflict = calendar.state.first { it.conflict }
        assertEquals("Правка с телефона", conflict.form?.draft?.notes)
        calendar.delete()
        assertFalse(calendar.state.value.saving)

        server.enqueue(MockResponse().setBody(plan(4)))
        calendar.reloadPlan()
        calendar.state.first { it.form?.original?.version == 4 }
        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(MockResponse().setBody("""{"month":"2026-12","plannedCount":0,"completedCount":1,"days":[
            {"date":"2026-12-15","plannedCount":0,"completedCount":1,"workouts":[
            {"id":"6","version":1,"status":"completed","name":"Зал",
             "result":{"exerciseCount":2,"setCount":3,"durationMinutes":11,"distanceMeters":null}}]}]}"""))
        calendar.delete()
        val after = calendar.state.first { it.form == null && it.month?.plannedCount == 0 }
        assertEquals(date, after.selected)
        assertEquals(1, after.month?.completedCount)
        repeat(4) { server.takeRequest() }
        assertEquals("DELETE /api/v1/workouts/5/plan?version=4 HTTP/1.1", server.takeRequest().requestLine)
    }

    @Test fun ambiguousPlanChangesAreReadBackBeforeAnyRetry() = withCalendar { server, api ->
        server.enqueue(MockResponse().setBody(plan()))
        val form = api.plan("5").edit()
        server.enqueue(MockResponse().setResponseCode(503))
        server.enqueue(MockResponse().setBody(plan(2)))
        assertEquals(2, api.savePlan(form, 0).version)
        server.enqueue(MockResponse().setResponseCode(502))
        server.enqueue(MockResponse().setResponseCode(404).setBody("""{"code":"workout_not_found"}"""))
        api.deletePlan("5", 2)
        assertEquals(listOf("GET", "PUT", "GET", "DELETE", "GET"), List(5) { server.takeRequest().method })
    }
}

package ru.fitlix.app.identity

import androidx.compose.foundation.text.input.setTextAndPlaceCursorAtEnd
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.StandardTestDispatcher
import kotlinx.coroutines.test.resetMain
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.coroutines.test.setMain
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import ru.fitlix.app.workouts.MemoryDrafts
import ru.fitlix.app.workouts.RecoveryService

@OptIn(ExperimentalCoroutinesApi::class)
class AccountViewModelTest {
    private val fake = TestAccount()
    private var now = 100L
    private lateinit var model: AccountViewModel
    private val state get() = model.state.value

    @Before fun setup() {
        Dispatchers.setMain(StandardTestDispatcher())
        model = AccountViewModel(fake) { now }
    }

    @After fun reset() = Dispatchers.resetMain()

    @Test fun stoppingBeforeDebounceSurvivesProcessRestartUntilOwnersExplicitLogout() = runTest {
        val service = RecoveryService()
        val stores = mapOf("1" to MemoryDrafts(), "2" to MemoryDrafts())
        fun fresh() = AccountViewModel(fake, service = { service }, drafts = stores::getValue)
        val alice = Profile("1", null, "alice@example.com")
        fake.user = alice
        model = fresh()
        model.start()
        runCurrent()
        model.diary!!.resume()
        runCurrent()
        model.diary!!.recorder!!.edit { copy(notes = "Зал") }
        model.stop()
        assertEquals(Check.Loading, state.check)
        model.diary!!.close()
        fake.user = Profile("2", null, "bob@example.com")
        model = fresh()
        model.start()
        runCurrent()
        model.diary!!.home()
        runCurrent()
        assertFalse(model.diary!!.hasDraft)
        model.stop()
        fake.user = alice
        model.start()
        runCurrent()
        model.diary!!.home()
        runCurrent()
        assertTrue(model.diary!!.hasDraft)
        assertEquals("Зал", stores.getValue("1").read()?.draft?.notes)
        model.openProfile()
        model.openLogout()
        fake.logoutError = IOException()
        model.logout()
        runCurrent()
        assertNotNull(stores.getValue("1").read())
        fake.logoutError = null
        model.logout()
        runCurrent()
        assertNull(stores.getValue("1").read())
        assertEquals(Screen.Email, state.screen)
        assertEquals(listOf("GET"), service.requests)
    }

    @Test fun limitedUserCanEnterExistingCodeAndRetryProfileWithoutRepeatingLogin() = runTest {
        model.start()
        runCurrent()
        assertEquals(Screen.Welcome, state.screen)
        model.openEmail()
        state.email.setTextAndPlaceCursorAtEnd("alex@example.com")
        fake.sendError = ApiFailure(429, 37)
        model.sendCode()
        model.sendCode()
        runCurrent()
        assertEquals(1, fake.sent)
        assertEquals(Screen.LoginCode, state.screen)
        assertEquals(37, model.secondsLeft())
        now += 36500
        assertEquals(1, model.secondsLeft())
        model.sendCode()
        runCurrent()
        assertEquals(1, fake.sent)
        state.code.setTextAndPlaceCursorAtEnd("000008")
        model.confirmCode()
        runCurrent()
        assertEquals(Screen.LoginCode, state.screen)
        assertEquals(Problem.InvalidCode, state.problem)
        state.code.setTextAndPlaceCursorAtEnd("012345")
        fake.offline = true
        model.confirmCode()
        runCurrent()
        assertEquals(Check.Failed, state.check)
        fake.offline = false
        model.retry()
        runCurrent()
        assertEquals("Alex", state.profile!!.name)
        assertEquals(Screen.Diary, state.screen)
        model.openProfile()
        assertEquals(Screen.Profile, state.screen)
        model.back()
        assertEquals(Screen.Diary, state.screen)
        assertEquals(2, fake.attempts)
    }

    private class TestAccount : Account {
        var user: Profile? = null
        var sendError: IOException? = null
        var offline = false
        var sent = 0
        var attempts = 0
        var saves = 0
        var saveError: IOException? = null
        override suspend fun restore(): Profile? {
            if (offline) throw IOException()
            return user
        }
        override suspend fun requestCode(email: String) {
            sent++
            sendError?.let { throw it }
        }
        override suspend fun login(email: String, code: String) {
            attempts++
            if (code != "012345") throw ApiFailure(401)
            user = Profile("1", "Alex", email)
        }
        override suspend fun saveName(name: String?): Profile {
            saves++
            saveError?.let { throw it }
            return user!!.copy(name = name).also { user = it }
        }
        var logoutError: IOException? = ApiFailure(401)
        override suspend fun logout() {
            logoutError?.let { throw it }
            user = null
        }
        override suspend fun requestDeletionCode() = Unit
        override suspend fun deleteAccount(code: String) {
            if (code != "654321") throw ApiFailure(422)
            user = null
        }
    }

    @Test fun failedSaveRechecksSessionWithoutReplayingOrLeakingEditsAcrossAccounts() = runTest {
        fake.user = Profile("1", "Alex", "alex@example.com")
        model.start()
        runCurrent()
        state.name.setTextAndPlaceCursorAtEnd("😀".repeat(81))
        model.saveName()
        runCurrent()
        assertEquals(0, fake.saves)
        state.name.setTextAndPlaceCursorAtEnd("😀".repeat(80))
        fake.saveError = ApiFailure(403)
        model.saveName()
        runCurrent()
        assertEquals(1, fake.saves)
        assertEquals(Problem.Forbidden, state.problem)
        model.stop()
        fake.offline = true
        model.start()
        runCurrent()
        assertEquals(Check.Failed, state.check)
        fake.offline = false
        model.retry()
        runCurrent()
        assertEquals("😀".repeat(80), state.name.text.toString())
        model.stop()
        fake.user = Profile("2", null, "other@example.com")
        model.start()
        runCurrent()
        assertTrue(state.name.text.isEmpty())
        assertEquals("2", state.profile!!.userId)
        assertNull(state.problem)
    }

    @Test fun cancelDeletionKeepsAccountAndRetryDeadlineButForgetsTheCode() = runTest {
        fake.user = Profile("1", "Alex", "alex@example.com")
        model.start()
        runCurrent()
        model.openDeletion()
        model.sendCode()
        runCurrent()
        assertEquals(Screen.DeleteCode, state.screen)
        assertEquals(60, model.secondsLeft())
        state.code.setTextAndPlaceCursorAtEnd("000000")
        model.confirmCode()
        runCurrent()
        assertEquals(Problem.InvalidCode, state.problem)
        model.back()
        assertNotNull(state.profile)
        assertTrue(state.code.text.isEmpty())
        model.openDeletion()
        assertEquals(Screen.DeleteCode, state.screen)
        state.code.setTextAndPlaceCursorAtEnd("654321")
        model.confirmCode()
        runCurrent()
        assertTrue(state.deleted)
        assertNull(state.profile)
        assertTrue(state.name.text.isEmpty())
        assertEquals(Screen.Email, state.screen)
    }

    @Test fun expiryOnLogoutClearsTheFormWithoutShowingDeletionSuccess() = runTest {
        fake.user = Profile("1", "Alex", "alex@example.com")
        model.start()
        runCurrent()
        model.openLogout()
        model.logout()
        runCurrent()
        assertNull(state.profile)
        assertFalse(state.deleted)
        assertEquals(Screen.Email, state.screen)
    }

    @Test fun loginCompletedInBackgroundRequiresFreshVerificationOnReturn() = runTest {
        model.start()
        runCurrent()
        model.openEmail()
        state.email.setTextAndPlaceCursorAtEnd("alex@example.com")
        model.sendCode()
        runCurrent()
        state.code.setTextAndPlaceCursorAtEnd("012345")
        model.confirmCode()
        model.stop()
        runCurrent()
        fake.user = null
        model.start()
        runCurrent()
        assertNull(state.profile)
    }
}

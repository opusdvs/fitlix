package ru.fitlix.app.identity

import android.os.SystemClock
import ru.fitlix.app.home.Diary
import ru.fitlix.app.workouts.DiaryService
import ru.fitlix.app.workouts.RestTimer
import ru.fitlix.app.workouts.WorkoutDraftStore
import androidx.compose.foundation.text.input.TextFieldState
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import java.io.IOException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal enum class Screen { Welcome, Email, LoginCode, Diary, Profile, Logout, Deletion, DeleteCode }
internal enum class Check { Loading, Ready, Failed }
internal enum class Action { Send, Confirm, Save, Logout }
internal enum class Problem { Email, InvalidCode, Limited, Send, Unavailable, Name, Forbidden }

internal data class AccountState(
    val screen: Screen = Screen.Welcome,
    val check: Check = Check.Ready,
    val action: Action? = null,
    val problem: Problem? = null,
    val email: TextFieldState = TextFieldState(),
    val code: TextFieldState = TextFieldState(),
    val name: TextFieldState = TextFieldState(),
    val profile: Profile? = null,
    val diary: Diary? = null,
    val retryAt: Long = 0,
    val recipient: String = "",
    val saved: Boolean = false,
    val deleted: Boolean = false,
)

internal class AccountViewModel(
    private val account: Account,
    private val service: ((String) -> DiaryService)? = null,
    private val drafts: ((String) -> WorkoutDraftStore)? = null,
    private val restTimer: (String) -> RestTimer = { RestTimer() },
    private val clock: () -> Long = SystemClock::elapsedRealtime,
) : ViewModel() {
    val diary get() = current.diary
    private val mutable = MutableStateFlow(AccountState(check = Check.Loading))
    val state = mutable.asStateFlow()
    private var current: AccountState
        get() = mutable.value
        set(value) {
            if (value.profile?.userId != mutable.value.profile?.userId) {
                diary?.close()
                val next = value.profile?.let { profile ->
                    service?.invoke(profile.userId)?.let {
                        Diary(it, viewModelScope, drafts?.invoke(profile.userId), restTimer(profile.userId), ::sessionError)
                    }
                }
                mutable.value = value.copy(diary = next)
            } else mutable.value = value
        }

    private fun sessionError(status: Int) {
        if (busy) {
            needsCheck = true
        } else if (status == 401) {
            current = AccountState(screen = Screen.Email)
        } else if (foreground) retry() else needsCheck = true
    }

    private var foreground = false
    private var busy = false
    private var needsCheck = true

    fun start() {
        foreground = true
        if (needsCheck) retry()
    }

    fun stop() {
        foreground = false
        diary?.recorder?.leave()
        if (current.profile != null || current.check != Check.Ready) {
            needsCheck = true
            current = current.copy(check = Check.Loading)
        }
    }

    fun retry() {
        if (busy) return
        busy = true
        current = current.copy(check = Check.Loading)
        viewModelScope.launch {
            try {
                verify()
            } finally {
                finish()
            }
        }
    }

    private fun finish() {
        busy = false
        current = current.copy(action = null)
        if (current.profile == null && current.check == Check.Ready) needsCheck = false
        if (needsCheck) {
            current = current.copy(check = Check.Loading)
            if (foreground) retry()
        }
    }

    private suspend fun verify() {
        needsCheck = false
        try {
            val user = account.restore()
            val previous = current.profile
            current = when {
                user == null -> AccountState()
                previous?.userId == user.userId -> {
                    val edited = current.name.text.toString() != previous.name.orEmpty()
                    current.copy(
                        check = Check.Ready, profile = user,
                        name = if (edited) current.name else TextFieldState(user.name.orEmpty()),
                    )
                }
                else -> AccountState(
                    screen = Screen.Diary, profile = user, name = TextFieldState(user.name.orEmpty()),
                )
            }
        } catch (e: IOException) {
            current = if ((e as? ApiFailure)?.status == 401) {
                AccountState(screen = Screen.Email)
            } else {
                current.copy(check = Check.Failed)
            }
        }
    }

    fun saveName() {
        val name = current.name.text.toString()
        if (name.codePointCount(0, name.length) > 80 || name.any(Char::isISOControl)) {
            current = current.copy(problem = Problem.Name, saved = false)
            return
        }
        perform(Action.Save) {
            val profile = account.saveName(name.trim().ifEmpty { null })
            current = current.copy(profile = profile, name = TextFieldState(profile.name.orEmpty()), saved = true)
        }
    }

    fun openEmail() {
        navigate(Screen.Email)
    }

    fun openProfile() = navigate(Screen.Profile)

    fun openLogout() = navigate(Screen.Logout)

    fun openDeletion() = navigate(if (secondsLeft() > 0) Screen.DeleteCode else Screen.Deletion)

    fun back() {
        when (current.screen) {
            Screen.Profile -> navigate(Screen.Diary)
            Screen.Email -> navigate(Screen.Welcome)
            Screen.LoginCode -> openEmail()
            Screen.Logout, Screen.Deletion, Screen.DeleteCode -> navigate(Screen.Profile)
            else -> Unit
        }
    }

    private fun navigate(screen: Screen) {
        if (!busy && current.check == Check.Ready) current = current.copy(
            screen = screen, code = TextFieldState(), problem = null, saved = false, deleted = false,
        )
    }

    fun logout() {
        if (current.screen != Screen.Logout) return
        perform(Action.Logout) {
            account.logout()
            diary?.close()
            diary?.clearDraft()
            current = AccountState(screen = Screen.Email)
        }
    }

    fun secondsLeft(): Int = ((current.retryAt - clock() + 999).coerceAtLeast(0) / 1000).toInt()

    fun sendCode() {
        if (busy) return
        val deleting = current.screen == Screen.Deletion || current.screen == Screen.DeleteCode
        val email = if (deleting) current.profile!!.email else current.email.text.toString().trim()
        if (email.isBlank()) return
        if (current.recipient.equals(email, ignoreCase = true) && secondsLeft() > 0) {
            if (!deleting) navigate(Screen.LoginCode)
            return
        }
        perform(Action.Send) {
            if (deleting) account.requestDeletionCode() else account.requestCode(email)
            current = current.copy(
                screen = if (deleting) Screen.DeleteCode else Screen.LoginCode,
                code = TextFieldState(), recipient = email, retryAt = clock() + 60_000,
            )
        }
    }

    fun confirmCode() {
        val code = current.code.text.toString()
        if (!code.matches(Regex("[0-9]{6}"))) return
        perform(Action.Confirm) {
            if (current.screen == Screen.DeleteCode) {
                account.deleteAccount(code)
                diary?.close()
                diary?.clearDraft()
                current = AccountState(screen = Screen.Email, deleted = true)
            } else {
                account.login(current.recipient, code)
                current = AccountState(check = Check.Loading)
                needsCheck = true
            }
        }
    }

    private fun perform(action: Action, request: suspend () -> Unit) {
        if (busy || current.check != Check.Ready) return
        busy = true
        current = current.copy(action = action, problem = null, saved = false, deleted = false)
        viewModelScope.launch {
            try {
                request()
            } catch (e: IOException) {
                val failure = e as? ApiFailure
                current = when (failure?.status) {
                    429 -> current.copy(
                        screen = if (current.profile != null) Screen.DeleteCode else Screen.LoginCode,
                        recipient = current.profile?.email ?: current.email.text.toString().trim(),
                        retryAt = clock() + failure.retryAfter * 1000L, problem = Problem.Limited,
                    )
                    400 -> current.copy(problem = when {
                        action == Action.Save -> Problem.Name
                        current.profile == null -> Problem.Email
                        else -> Problem.Unavailable
                    })
                    422 -> current.copy(problem = Problem.InvalidCode)
                    401 -> if (current.profile == null) {
                        current.copy(problem = Problem.InvalidCode)
                    } else {
                        AccountState(screen = Screen.Email)
                    }
                    403 -> {
                        needsCheck = current.profile != null
                        current.copy(problem = Problem.Forbidden)
                    }
                    else -> current.copy(problem = if (action == Action.Send) Problem.Send else Problem.Unavailable)
                }
            } finally {
                finish()
            }
        }
    }
}

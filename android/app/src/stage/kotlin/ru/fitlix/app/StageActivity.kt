package ru.fitlix.app

import androidx.activity.compose.setContent
import androidx.activity.viewModels
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.input.TextFieldState
import androidx.compose.material3.OutlinedSecureTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.ViewModel
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import ru.fitlix.app.identity.ApiFailure
import ru.fitlix.app.identity.IdentityApi
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixScaffold
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

// Keep access across rotation, without writing the password to saved state or disk.
internal class StageAccess : ViewModel() {
    var api: IdentityApi? = null
}

class StageActivity : MainActivity() {
    private val access by viewModels<StageAccess>()

    internal override fun connect() {
        access.api?.let { return showDiary(it) }
        setContent {
            FitlixTheme {
                StageLogin { api ->
                    access.api = api
                    showDiary(api)
                }
            }
        }
    }
}

@Composable
private fun StageLogin(onConnected: (IdentityApi) -> Unit) {
    val password = remember { TextFieldState() }
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    fun submit() {
        if (busy || password.text.isEmpty()) return
        val value = password.text.toString()
        busy = true
        error = null
        scope.launch {
            try {
                onConnected(withContext(Dispatchers.IO) { connectStage(BuildConfig.ORIGIN, value) })
            } catch (e: IOException) {
                error = if ((e as? ApiFailure)?.status == 401) "Неверный пароль стенда"
                    else "Не удалось подключиться к стенду. Попробуйте ещё раз."
                busy = false
            }
        }
    }

    FitlixScaffold {
        Column(Modifier.fillMaxWidth().padding(Space.s24), verticalArrangement = Arrangement.spacedBy(Space.s16)) {
            Brand()
            Text("Тестовый стенд", style = Type.title)
            Text(BuildConfig.ORIGIN, style = Type.body, color = Colors.secondary)
            OutlinedSecureTextField(
                state = password, label = { Text("Пароль стенда") }, modifier = Modifier.fillMaxWidth(),
                enabled = !busy, isError = error != null, onKeyboardAction = { submit() },
            )
            error?.let { Text(it, color = Colors.error, style = Type.label) }
            FitlixButton(if (busy) "Подключаемся…" else "Подключиться", ::submit,
                Modifier.fillMaxWidth(), enabled = !busy && password.text.isNotEmpty())
        }
    }
}

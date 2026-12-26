package ru.fitlix.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.IdentityApi
import ru.fitlix.app.identity.KeystoreSessionStore
import ru.fitlix.app.identity.SessionRepository
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.workouts.DiaryApi
import ru.fitlix.app.workouts.KeystoreDraftStore
import ru.fitlix.app.workouts.deviceRestTimer

class MainActivity : ComponentActivity() {
    private val model by viewModels<AccountViewModel> {
        viewModelFactory {
            initializer {
                val session = SessionRepository(IdentityApi(BuildConfig.ORIGIN), KeystoreSessionStore(applicationContext))
                val context = applicationContext
                AccountViewModel(session, service = { DiaryApi(session, it) },
                    drafts = { KeystoreDraftStore(context, it) }, restTimer = { deviceRestTimer(context, it) })
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val light = SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(
            statusBarStyle = light,
            navigationBarStyle = light,
        )
        setContent {
            FitlixTheme { FitlixApp(model) }
        }
    }

    override fun onStart() {
        super.onStart()
        model.start()
    }

    override fun onStop() {
        if (!isChangingConfigurations) model.stop()
        super.onStop()
    }
}

package ru.fitlix.app

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.lifecycle.Lifecycle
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

open class MainActivity : ComponentActivity() {
    private var model: AccountViewModel? = null

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT)
        enableEdgeToEdge(
            statusBarStyle = bars,
            navigationBarStyle = bars,
        )
        connect()
    }

    internal open fun connect() = showDiary(IdentityApi(BuildConfig.ORIGIN))

    internal fun showDiary(api: IdentityApi) {
        val account by viewModels<AccountViewModel> {
            viewModelFactory {
                initializer {
                    val context = applicationContext
                    val session = SessionRepository(api, KeystoreSessionStore(context))
                    AccountViewModel(session, service = { DiaryApi(session, it) },
                        drafts = { KeystoreDraftStore(context, it) }, restTimer = { deviceRestTimer(context, it) })
                }
            }
        }
        model = account
        if (lifecycle.currentState.isAtLeast(Lifecycle.State.STARTED)) account.start()
        setContent {
            FitlixTheme { FitlixApp(account) }
        }
    }

    override fun onStart() {
        super.onStart()
        model?.start()
    }

    override fun onStop() {
        if (!isChangingConfigurations) model?.stop()
        super.onStop()
    }
}

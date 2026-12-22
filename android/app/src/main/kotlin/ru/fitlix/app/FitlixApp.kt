package ru.fitlix.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.identity.AccountViewModel
import ru.fitlix.app.identity.Check
import ru.fitlix.app.identity.Screen
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixScaffold
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

@Composable
internal fun FitlixApp(model: AccountViewModel) {
    val state by model.state.collectAsStateWithLifecycle()
    BackHandler(enabled = state.screen != Screen.Welcome && state.screen != Screen.Diary) {
        model.back()
    }
    when (state.check) {
        Check.Loading, Check.Failed -> ProfileCheck(state.check, model::retry)
        Check.Ready -> when (state.screen) {
            Screen.Diary -> state.diary?.let {
                val user = requireNotNull(state.profile)
                val label = user.name.orEmpty().ifBlank { user.email }
                DiaryScreen(it, model::openProfile, label.substring(0, label.offsetByCodePoints(0, 1)).uppercase())
            }
            Screen.Welcome -> Welcome(model::openEmail)
            Screen.Email, Screen.LoginCode, Screen.DeleteCode -> key(state.screen) { CodeForm(state, model) }
            Screen.Profile, Screen.Logout, Screen.Deletion -> ProfileScreen(state, model)
        }
    }
}

@Composable
internal fun Brand() {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(Space.s8)) {
        Image(painterResource(R.drawable.fitlix_mark), contentDescription = null)
        Text("Fitlix", style = Type.section, color = Colors.primary)
    }
}

@Composable
internal fun LinkButton(text: String, onClick: () -> Unit, enabled: Boolean) {
    TextButton(onClick = onClick, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
        Text(text, style = Type.label)
    }
}

@Composable
private fun Welcome(login: () -> Unit) {
    FitlixScaffold(fillViewport = true, bottomAction = {
        FitlixButton("Войти по почте", login, Modifier.fillMaxWidth().padding(horizontal = Space.s8))
        Text(
            "Один аккаунт для приложения и веб-версии", color = Colors.secondary, style = Type.small,
            textAlign = TextAlign.Center, modifier = Modifier.fillMaxWidth().padding(top = Space.s20, bottom = Space.s16),
        )
    }) {
        Column(Modifier.fillMaxWidth().padding(horizontal = Space.s24, vertical = Space.s32)) {
            Brand()
        }
        Spacer(Modifier.weight(1f))
        Column(Modifier.padding(horizontal = Space.s24)) {
            Text("Дневник тренировок", Modifier.padding(top = Space.s32), color = Colors.primary, style = Type.title)
            Text(
                "Планируйте занятия и записывайте подходы в зале. Следите за прогрессом на любом устройстве.",
                Modifier.padding(vertical = Space.s16), color = Colors.secondary, style = Type.body,
            )
            Column(
                Modifier.fillMaxWidth().background(Colors.hero, Shapes.card).padding(Space.s20),
                verticalArrangement = Arrangement.spacedBy(Space.s12),
            ) {
                Row {
                    Text("ЖИМ ШТАНГИ ЛЁЖА", Modifier.weight(1f), color = Colors.highlight, style = Type.meta)
                    Text("18 ДЕК", color = Colors.meta, style = Type.meta)
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("70 кг × 12", Modifier.weight(1f), color = Colors.onHero, style = Type.title)
                    Text(
                        "+2 повтора", Modifier.background(Colors.tint, Shapes.pill)
                            .padding(horizontal = Space.s12, vertical = Space.s4),
                        color = Colors.ink, style = Type.caption,
                    )
                }
                Spacer(Modifier.fillMaxWidth().height(1.dp).background(Colors.subtle))
                Row {
                    Text("15 декабря", Modifier.weight(1f), color = Colors.meta, style = Type.label)
                    Text("70 кг × 10", color = Colors.onHero, style = Type.label)
                }
            }
        }
        Spacer(Modifier.weight(1f))
    }
}

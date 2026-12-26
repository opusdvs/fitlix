package ru.fitlix.app.workouts

import android.os.Build
import android.os.SystemClock
import android.view.HapticFeedbackConstants
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

private fun clock(seconds: Int) = (seconds / 60).toString().padStart(2, '0') + ":" +
    (seconds % 60).toString().padStart(2, '0')

@Composable
internal fun RestDialog(rest: RestTimer, close: () -> Unit) {
    var draft by remember(rest) { mutableStateOf(rest.settings) }
    DiaryDialog("Таймер отдыха", close) {
        Column(Modifier.selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Длительность отдыха", style = T.label, color = C.secondary)
            RestSettings.durations.chunked(3).forEach { row ->
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    row.forEach { seconds ->
                        val current = draft.seconds == seconds
                        Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(S.field)
                            .background(if (current) C.action else C.tint)
                            .selectable(current, role = Role.RadioButton) { draft = draft.copy(seconds = seconds) },
                            contentAlignment = Alignment.Center) {
                            Text(clock(seconds), style = T.button, color = if (current) C.onAction else C.ink)
                        }
                    }
                }
            }
        }
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp)
            .toggleable(draft.enabled, role = Role.Checkbox) { draft = draft.copy(enabled = it) },
            horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
            CheckMark(draft.enabled)
            Text("Автозапуск после подхода", style = T.label)
        }
        FitlixButton("Сохранить", { rest.configure(draft); close() }, Modifier.fillMaxWidth())
        FitlixButton("Отмена", close, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

@Composable
internal fun RestPanel(rest: RestTimer, timer: Rest, number: Int) {
    val view = LocalView.current
    var seconds by remember(timer) { mutableIntStateOf(timer.remainingSeconds(SystemClock.elapsedRealtime())) }
    LaunchedEffect(timer) {
        while (timer.pausedAt == null && rest.timer.value == timer) {
            val now = SystemClock.elapsedRealtime()
            seconds = timer.remainingSeconds(now)
            if (seconds == 0) {
                if (rest.finish(timer, now) && view.hasWindowFocus()) {
                    val feedback = if (Build.VERSION.SDK_INT >= 30) HapticFeedbackConstants.CONFIRM
                        else HapticFeedbackConstants.LONG_PRESS
                    view.performHapticFeedback(feedback)
                }
                break
            }
            delay(timer.endsAt - now - (seconds - 1) * 1000L)
        }
    }
    val paused = timer.pausedAt != null
    val ink = if (paused) C.primary else C.onHero
    val accent = if (paused) C.action else C.highlight
    Column(Modifier.fillMaxWidth().background(if (paused) C.surface else C.hero, S.control)
        .then(if (paused) Modifier.border(1.dp, C.input, S.control) else Modifier)
        .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(clock(seconds), style = T.meta.copy(fontSize = 32.sp, lineHeight = 38.sp, letterSpacing = (-1.4).sp),
                color = accent)
            Column(Modifier.weight(1f)) {
                Text(if (paused) "На паузе" else "Отдых", style = T.label, color = ink)
                Text("После подхода $number", style = T.caption, color = if (paused) C.secondary else C.meta)
            }
            Text("Пропустить", Modifier.clickable(role = Role.Button, onClick = rest::stop).padding(vertical = 12.dp),
                style = T.label, color = ink)
        }
        Box(Modifier.fillMaxWidth().height(4.dp).clip(S.pill).background(if (paused) C.soft else C.onHero.copy(alpha = .2f))) {
            Spacer(Modifier.fillMaxHeight().fillMaxWidth(seconds.toFloat() / timer.duration)
                .background(if (paused) C.secondary else C.highlight))
        }
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            RestAction(if (paused) "Продолжить" else "Пауза", true, paused) { rest.togglePause(SystemClock.elapsedRealtime()) }
            RestAction("+30 секунд", false, paused) { rest.extend(SystemClock.elapsedRealtime()) }
        }
    }
}

@Composable
internal fun FinishedRest(exercise: String, detail: String, action: String, onContinue: () -> Unit) {
    Column(Modifier.fillMaxWidth().background(C.highlight, S.control)
        .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.size(28.dp).background(C.action, S.pill), contentAlignment = Alignment.Center) {
                Icon(painterResource(R.drawable.check), contentDescription = null, tint = C.highlight)
            }
            Text("Отдых окончен", Modifier.weight(1f).semantics { liveRegion = LiveRegionMode.Polite },
                style = T.section, color = C.onHighlight)
            Text("00:00", style = T.button, color = C.onHighlight)
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Column(Modifier.weight(.46f)) {
                Text(exercise, style = T.small, color = C.onHighlight, maxLines = 1, overflow = TextOverflow.Ellipsis)
                Text(detail, style = T.label, color = C.onHighlight, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            FitlixButton(action, onContinue, Modifier.weight(.54f), ButtonVariant.PrimaryCompact)
        }
    }
}

@Composable
private fun RowScope.RestAction(text: String, primary: Boolean, paused: Boolean, click: () -> Unit) {
    val (bg, fg) = when {
        primary && paused -> C.action to C.onAction
        primary -> C.highlight to C.onHighlight
        paused -> C.tint to C.ink
        else -> C.hero to C.onHero
    }
    Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(S.control).background(bg)
        .then(if (!primary && !paused) Modifier.border(1.dp, C.input, S.control) else Modifier)
        .clickable(role = Role.Button, onClick = click), contentAlignment = Alignment.Center) {
        Text(text, style = T.label, color = fg)
    }
}

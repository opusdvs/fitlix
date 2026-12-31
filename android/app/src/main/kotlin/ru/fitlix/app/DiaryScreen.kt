package ru.fitlix.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.calendar.CalendarScreen
import ru.fitlix.app.calendar.CopyPlanDialog
import ru.fitlix.app.exercises.CatalogScreen
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun DiaryScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    LaunchedEffect(diary) { diary.refresh() }
    BackHandler(ui.page != Page.Home) { diary.back() }
    if (ui.restoring) {
        RestoringWorkout()
        return
    }
    StartDialog(diary, ui)
    ui.copying?.let { CopyPlanDialog(diary, it) }
    val record = ui.recorder
    key(ui.page) {
        when (ui.page) {
            Page.Home -> HomeScreen(diary, profile, initial)
            Page.Record -> RecordScreen(diary, profile, initial)
            Page.History -> HistoryScreen(diary, profile, initial)
            Page.Calendar -> CalendarScreen(diary, profile, initial)
            Page.Catalog -> CatalogScreen(diary, profile, initial)
            Page.Workout -> if (record != null) {
                val state by record.state.collectAsStateWithLifecycle()
                WorkoutScreen(diary, record, state)
            }
            Page.Summary -> SummaryScreen(diary, profile, initial)
        }
    }
}

@Composable
internal fun DiaryHeader(
    profile: (() -> Unit)?, initial: String, enabled: Boolean = true, actions: @Composable () -> Unit = {},
) {
    Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
        Brand()
        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) { actions() }
        ThemeToggle()
        Spacer(Modifier.width(8.dp))
        if (profile == null) Avatar(initial)
        else Avatar(initial, Modifier.clickable(enabled = enabled, role = Role.Button, onClick = profile)
            .semantics { contentDescription = "Профиль" })
    }
}

@Composable
internal fun DiaryCard(
    hero: Boolean = false,
    inset: Dp = if (hero) 20.dp else 17.dp,
    gap: Dp = if (hero) 16.dp else 12.dp,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(
        Modifier.fillMaxWidth().background(if (hero) C.hero else C.surface, S.card)
            .border(1.dp, if (hero) C.hero else C.subtle, S.card).padding(inset),
        verticalArrangement = Arrangement.spacedBy(gap),
    ) {
        CompositionLocalProvider(LocalContentColor provides if (hero) C.onHero else C.primary) { content() }
    }
}

@Composable
internal fun DiaryPage(
    navigationBar: Boolean = false,
    navigationPadding: Dp = 20.dp,
    bottom: (@Composable ColumnScope.() -> Unit)? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    FitlixScaffold(bottomAction = bottom, navigationBar = navigationBar, navigationPadding = navigationPadding) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
    }
}

@Composable
internal fun LoadingCard(rows: Int = 3) {
    DiaryCard(inset = 21.dp, gap = 20.dp) {
        Skeleton(.54f, 24.dp)
        repeat(rows) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Skeleton(1f, 16.dp)
                Skeleton(.72f, 12.dp)
            }
        }
    }
}

@Composable
internal fun Skeleton(fraction: Float, height: Dp) {
    Spacer(Modifier.fillMaxWidth(fraction).height(height).background(C.soft, S.field))
}

@Composable
internal fun LoadError(title: String, retry: () -> Unit, message: String = "Проверьте подключение к интернету и попробуйте ещё раз.") {
    DiaryCard(inset = 21.dp) {
        FitlixBadge("Ошибка", tone = BadgeTone.Error)
        Text(title, style = T.section)
        Text(message, style = T.body, color = C.secondary)
        FitlixButton("Повторить", retry, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
    }
}

@Composable
internal fun Heading(title: String, back: () -> Unit, label: String = "Закрыть") {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), color = C.primary, style = T.title)
        FitlixButton(label, back, variant = ButtonVariant.Quiet)
    }
}

@Composable
internal fun Feedback(diary: Diary) {
    val ui by diary.state.collectAsStateWithLifecycle()
    if (ui.repeat != null) return
    if (ui.loading) LinearProgressIndicator(Modifier.fillMaxWidth(), color = C.ink, trackColor = C.soft)
    ui.notice?.let { Text(it, color = C.secondary, style = T.label) }
    ui.error?.let {
        Text(it, color = C.error, style = T.label)
        if (ui.canRetry) LinkButton("Повторить", diary::retry, !ui.loading)
    }
}

@Composable
internal fun DiaryDialog(
    title: String, dismiss: () -> Unit,
    inset: Dp = 25.dp, gap: Dp = 16.dp, badge: String? = null, overline: String? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Dialog(onDismissRequest = dismiss, properties = DialogProperties(usePlatformDefaultWidth = false)) {
        Box(Modifier.fillMaxWidth().safeDrawingPadding().verticalScroll(rememberScrollState()).padding(16.dp)) {
            DiaryCard(inset = inset, gap = gap) {
                if (overline != null) Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(overline, style = T.meta, color = C.ink)
                    Text(title, style = T.section)
                }
                else if (badge == null) Text(title, style = T.section)
                else Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(title, Modifier.weight(1f), style = T.section)
                    FitlixBadge(badge, tone = BadgeTone.Success)
                }
                content()
            }
        }
    }
}

@Composable
internal fun Confirm(
    title: String, message: String, action: String, dismiss: () -> Unit,
    cancelLabel: String = "Назад", accept: () -> Unit,
) {
    DiaryDialog(title, dismiss) {
        Text(message, style = T.body, color = C.secondary)
        FitlixButton(action, accept, Modifier.fillMaxWidth(), ButtonVariant.Danger)
        FitlixButton(cancelLabel, dismiss, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

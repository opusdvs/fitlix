package ru.fitlix.app

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.calendar.CalendarScreen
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
    val record = ui.recorder
    key(ui.page) {
        when (ui.page) {
            Page.Home -> HomeScreen(diary, profile, initial)
            Page.Record -> RecordScreen(diary, profile, initial)
            Page.History -> HistoryScreen(diary, profile, initial)
            Page.Calendar -> CalendarScreen(diary, profile, initial)
            Page.Catalog -> CatalogScreen(diary)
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
    profile: () -> Unit, initial: String, enabled: Boolean = true, actions: @Composable RowScope.() -> Unit = {},
) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Brand()
        Spacer(Modifier.weight(1f))
        actions()
        Box(
            Modifier.size(44.dp).background(C.tint, S.pill).clickable(enabled = enabled, onClick = profile)
                .semantics { contentDescription = "Профиль" }, contentAlignment = Alignment.Center,
        ) { Text(initial, style = T.button, color = C.ink) }
    }
}

@Composable
internal fun DiaryCard(hero: Boolean = false, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().background(if (hero) C.hero else C.surface, S.card)
            .border(1.dp, if (hero) C.hero else C.subtle, S.card).padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        CompositionLocalProvider(LocalContentColor provides if (hero) C.onHero else C.primary) { content() }
    }
}

@Composable
internal fun DiaryPage(
    bottom: @Composable ColumnScope.() -> Unit = {},
    content: @Composable ColumnScope.() -> Unit,
) {
    FitlixScaffold(bottomAction = bottom) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(16.dp), content = content)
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
internal fun Confirm(title: String, message: String, action: String, dismiss: () -> Unit, accept: () -> Unit) {
    AlertDialog(
        onDismissRequest = dismiss, containerColor = C.surface,
        title = { Text(title, style = T.section) },
        text = { Column(Modifier.verticalScroll(rememberScrollState())) { Text(message, style = T.body) } },
        confirmButton = { TextButton(onClick = accept) { Text(action, color = C.error, style = T.button) } },
        dismissButton = { TextButton(onClick = dismiss) { Text("Назад", style = T.button) } },
    )
}

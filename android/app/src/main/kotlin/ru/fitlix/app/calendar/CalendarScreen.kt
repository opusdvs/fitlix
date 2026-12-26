package ru.fitlix.app.calendar

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.compose.foundation.*
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitTouchSlopOrCancellation
import androidx.compose.foundation.gestures.drag
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import java.time.YearMonth
import kotlin.math.abs
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun calendarToday(calendar: CalendarController? = null): LocalDate {
    val context = LocalContext.current
    var today by remember { mutableStateOf(LocalDate.now()) }
    DisposableEffect(context, calendar) {
        val filter = IntentFilter(Intent.ACTION_DATE_CHANGED).apply {
            addAction(Intent.ACTION_TIME_CHANGED)
            addAction(Intent.ACTION_TIMEZONE_CHANGED)
        }
        val receiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                val current = LocalDate.now()
                if (current != today) {
                    calendar?.dayChanged(today, current)
                    today = current
                }
            }
        }
        context.registerReceiver(receiver, filter)
        onDispose { context.unregisterReceiver(receiver) }
    }
    return today
}

@Composable
internal fun CalendarScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val calendar = diary.calendar
    val ui by calendar.state.collectAsStateWithLifecycle()
    val account by diary.state.collectAsStateWithLifecycle()
    val today = calendarToday(calendar)
    val enabled = !account.loading
    when {
        ui.form != null -> PlanEditor(diary, ui, checkNotNull(ui.form), today)
        else -> DiaryPage(navigationBar = true, bottom = { DiaryNavigation(diary, future = ui.selected > today) }) {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                DiaryHeader(profile, initial, enabled)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Календарь", Modifier.weight(1f), style = T.title)
                    FitlixButton("Сегодня", { calendar.select(LocalDate.now()) }, modifier = Modifier.widthIn(min = 96.dp),
                        variant = ButtonVariant.Quiet, enabled = enabled)
                }
            }
            Feedback(diary)
            val month = ui.month
            when {
                ui.error != null && ui.entry == null -> LoadError("Не удалось загрузить календарь", diary::refresh)
                month == null -> {
                    DiaryCard {
                        Skeleton(.52f, 24.dp)
                        repeat(5) {
                            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                repeat(7) { Spacer(Modifier.weight(1f).height(36.dp).background(C.soft, S.field)) }
                            }
                        }
                    }
                    LoadingCard(rows = 1)
                }
                else -> {
                    MonthGrid(ui.selected, today, enabled, calendar::select, calendar::stepMonth, data = month)
                    SelectedDay(diary, ui.selected, month, today, enabled, account.running)
                }
            }
            ui.entry?.let { PlanDetails(diary, ui, it) }
        }
    }
}

@Composable
internal fun MonthGrid(
    selected: LocalDate, today: LocalDate, enabled: Boolean,
    select: (LocalDate) -> Unit, stepMonth: (Int) -> Unit,
    data: CalendarMonth? = null, earliest: LocalDate? = null,
) {
    val month = YearMonth.from(selected)
    val days = remember(data) { data?.days.orEmpty().associateBy { it.date } }
    val first = earliest?.let { YearMonth.from(it) } ?: YearMonth.of(1, 1)
    val last = YearMonth.of(9999, 12)
    val move: (Int) -> Unit = { if (month.plusMonths(it.toLong()) in first..last) stepMonth(it) }
    val start = month.atDay(1).dayOfWeek.value - 1
    Column(
        Modifier.fillMaxWidth().background(C.surface, S.card).border(1.dp, C.subtle, S.card).padding(13.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            MonthArrow(-1, enabled && month > first, move)
            Text(selected.toString().displayDate("LLLL yyyy").replaceFirstChar { it.uppercase() },
                Modifier.weight(1f), textAlign = TextAlign.Center, style = T.section)
            MonthArrow(1, enabled && month < last, move)
        }
        Column(Modifier.swipeMonths(move, enabled), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row {
                listOf("Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс").forEach {
                    Text(it, Modifier.weight(1f), textAlign = TextAlign.Center, style = T.caption, color = C.secondary)
                }
            }
            for (week in 0 until start + month.lengthOfMonth() step 7) {
                Row {
                    repeat(7) { col ->
                        val n = week + col - start + 1
                        Box(Modifier.weight(1f), contentAlignment = Alignment.Center) {
                            if (n in 1..month.lengthOfMonth()) {
                                val date = month.atDay(n)
                                val info = days[date.toString()]
                                val counts = info?.let { ", " + calendarTotal(it.completedCount, it.plannedCount) }.orEmpty()
                                FitlixDayCell(
                                    n, date.toString().displayDate("d MMMM yyyy") + counts, { select(date) },
                                    selected = date == selected, today = date == today, future = date > today,
                                    marked = (info?.completedCount ?: 0) > 0, planned = (info?.plannedCount ?: 0) > 0,
                                    enabled = enabled && (earliest == null || date >= earliest),
                                )
                            }
                        }
                    }
                }
            }
        }
        if (data != null) Row(Modifier.padding(horizontal = 8.dp).padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("За месяц", Modifier.weight(1f), color = C.secondary, style = T.small)
            Text(calendarTotal(data.completedCount, data.plannedCount).ifEmpty { "Нет тренировок" },
                style = T.label, color = C.ink)
        }
    }
}

private fun Modifier.swipeMonths(move: (Int) -> Unit, enabled: Boolean): Modifier {
    if (!enabled) return this
    return pointerInput(move) {
        val minDistance = 44.dp.toPx()
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            // Leave taps to the date cell and vertical drags to the page.
            val start = awaitTouchSlopOrCancellation(down.id) { change, delta ->
                if (abs(delta.x) > abs(delta.y)) change.consume()
            } ?: return@awaitEachGesture
            var delta = start.position - down.position
            val completed = drag(start.id) { change ->
                delta += change.positionChange()
                // A vertical scroll can begin with a small sideways movement.
                if (abs(delta.x) > abs(delta.y)) change.consume()
            }
            if (completed && abs(delta.x) >= minDistance && abs(delta.x) > abs(delta.y)) {
                move(if (delta.x < 0) 1 else -1)
            }
        }
    }
}

@Composable
private fun MonthArrow(delta: Int, enabled: Boolean, move: (Int) -> Unit) {
    IconButton(
        onClick = { move(delta) }, enabled = enabled,
        modifier = Modifier.size(44.dp).background(C.soft, S.field).semantics {
            contentDescription = if (delta < 0) "Предыдущий месяц" else "Следующий месяц"
        },
    ) { RhythmIcon(R.drawable.chevron_right, Modifier.rotate(if (delta < 0) 180f else 0f)) }
}

@Composable
@OptIn(ExperimentalLayoutApi::class)
private fun TodayHeading(heading: String, hasPlan: Boolean, enabled: Boolean, create: () -> Unit) {
    FlowRow(
        Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Column(Modifier.align(Alignment.CenterVertically).padding(end = 8.dp)) {
            Text("Сегодня", style = T.section)
            Text(heading, style = T.small, color = C.secondary)
        }
        if (hasPlan) {
            FitlixButton("Запланировать ещё", create, Modifier.align(Alignment.CenterVertically),
                ButtonVariant.SecondaryCompact, enabled)
        } else FitlixBadge("Нет планов", Modifier.align(Alignment.CenterVertically))
    }
}

@Composable
private fun SelectedDay(
    diary: Diary, date: LocalDate, month: CalendarMonth, today: LocalDate, enabled: Boolean, running: Boolean,
) {
    val items = month.days.find { it.date == date.toString() }?.workouts.orEmpty()
    val hasPlan = items.any { it.status == "planned" }
    val label = date.toString().displayDate()
    val heading = date.toString().displayDate("d MMMM, EEEE")
    DiaryCard(gap = 8.dp) {
        if (date == today) TodayHeading(heading, hasPlan, enabled, diary.calendar::create)
        else Text(heading, style = T.section)
        items.forEachIndexed { index, item ->
            if (index > 0 && items[index - 1].status == "completed") HorizontalDivider(color = C.subtle)
            if (item.status == "planned") PlanRow(diary, item, enabled, missed = date < today,
                canStart = date < today || (date == today && !running), offerAnother = date > today && items.size == 1)
            else CompletedRow(diary, item, date, enabled)
        }
        if (items.isEmpty()) {
            val name = listOf("январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе",
                "сентябре", "октябре", "ноябре", "декабре")[date.monthValue - 1]
            val description = when {
                date > today -> "Составьте план заранее. Начать занятие можно будет $label."
                month.days.isEmpty() -> "В $name пока нет тренировок."
                else -> "За этот день нет записей."
            }
            Text(description, style = T.body, color = C.secondary)
        }
        if (date >= today && !hasPlan) {
            FitlixButton("Запланировать тренировку", diary.calendar::create, Modifier.fillMaxWidth(), enabled = enabled)
        }
        when {
            date == today && running -> FitlixButton("Продолжить тренировку", diary::resume,
                Modifier.fillMaxWidth(), enabled = enabled)
            date == today && !hasPlan -> FitlixButton("Начать тренировку", { diary.start() },
                Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            date > today && hasPlan && items.size > 1 -> FitlixButton("Запланировать ещё", diary.calendar::create,
                Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            date < today && items.isEmpty() -> FitlixButton("Добавить за $label", { diary.startDate(date) },
                Modifier.fillMaxWidth(), enabled = enabled)
        }
    }
}

@Composable
private fun CompletedRow(diary: Diary, item: CalendarWorkout, date: LocalDate, enabled: Boolean) {
    val name = item.name.ifBlank { "Без названия" }
    Row(Modifier.fillMaxWidth().clickable(enabled = enabled) { diary.openRecord(item.id, date.toString()) }
        .heightIn(min = 48.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(name, style = T.button)
            item.result?.let { result ->
                val summary = if (result.setCount > 0) {
                    count(result.exerciseCount, "упражнение", "упражнения", "упражнений") + " · " +
                        count(result.setCount, "подход", "подхода", "подходов")
                } else cardioText(result.durationMinutes, result.distanceMeters)
                Text(summary, style = T.small, color = C.secondary)
            }
        }
        Box(Modifier.size(44.dp).background(C.soft, S.field), contentAlignment = Alignment.Center) {
            RhythmIcon(R.drawable.chevron_right)
        }
    }
    FitlixButton("Повторить тренировку", { diary.askRepeat(item.id, item.version, name, date.toString()) },
        Modifier.fillMaxWidth(), enabled = enabled)
}

@Composable
private fun PlanRow(
    diary: Diary, item: CalendarWorkout, enabled: Boolean, missed: Boolean, canStart: Boolean, offerAnother: Boolean,
) {
    val calendar = diary.calendar
    Column(Modifier.fillMaxWidth().clickable(enabled = enabled) { calendar.view(item) },
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(item.name.ifBlank { "Без названия" }, Modifier.weight(1f), style = T.button)
            FitlixBadge(if (missed) "Пропущено" else "Запланировано")
        }
        val description = if (missed) item.description() else item.exercises.joinToString(", ").ifEmpty { "Пока без упражнений" }
        Text(description, color = C.secondary, style = T.small)
    }
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        if (canStart) {
            FitlixButton(if (missed) "Начать сегодня" else "Начать по плану",
                { diary.startPlan(item.id, item.version) }, Modifier.weight(1.2f), enabled = enabled)
        }
        FitlixButton(if (missed) "Перенести" else "Изменить план", {
            calendar.view(item, if (missed) PlanAction.Move else PlanAction.Edit)
        }, Modifier.weight(1f), ButtonVariant.Secondary, enabled)
        if (offerAnother) {
            FitlixButton("Запланировать ещё", calendar::create, Modifier.weight(1.25f), ButtonVariant.Secondary, enabled)
        }
    }
    FitlixButton("Копировать на дату", {
        diary.chooseCopy(CopyChoice(item.id, item.version, item.name, calendar.selected, planned = true))
    }, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
}

internal fun CalendarWorkout.description() = exercises.mapIndexed { i, exercise ->
    val goal = goals.getOrNull(i)
    val value = when {
        goal?.durationMinutes != null -> " · ${goal.durationMinutes} мин"
        goal != null && goal.setCount > 0 -> " · " + count(goal.setCount, "подход", "подхода", "подходов")
        else -> ""
    }
    exercise + value
}.joinToString("    ").ifEmpty { "Пока без упражнений" }

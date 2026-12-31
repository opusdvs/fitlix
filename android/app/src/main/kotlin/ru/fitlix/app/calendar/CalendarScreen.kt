package ru.fitlix.app.calendar

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.animate
import androidx.compose.animation.core.tween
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
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.layout.Layout
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.Job
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import java.time.LocalDate
import java.time.YearMonth
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlin.math.sign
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
        else -> DiaryPage(
            navigationBar = true, navigationPadding = if (account.running) 14.dp else 20.dp,
            bottom = { DiaryNavigation(diary, future = ui.selected > today) },
        ) {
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
            val active = calendarWorkout(account)
            val items = month?.days?.find { it.date == ui.selected.toString() }?.workouts.orEmpty()
            val plan = items.singleOrNull()?.takeIf {
                account.running && ui.selected > today && it.status == "planned"
            }
            MonthGrid(ui.selected, today, enabled, calendar::select, calendar::stepMonth, data = month,
                loading = month == null && ui.error == null, activeDate = active?.date)
            when {
                ui.error != null && ui.entry == null -> LoadError("Не удалось загрузить календарь", diary::refresh)
                month == null -> LoadingCard(rows = 1)
                plan != null || (account.running && ui.selected == today && items.isEmpty()) ->
                    CompactDay(ui.selected, plan, enabled) {
                        if (plan == null) calendar.create() else calendar.view(plan)
                    }
                else -> SelectedDay(diary, ui.selected, month, items, today, enabled, account.running, active?.date)
            }
            if (account.running) CalendarWorkoutCard(active, today, enabled, diary::resume)
            ui.entry?.let { PlanDetails(diary, ui, it, compact = plan != null) }
        }
    }
}

@Composable
internal fun MonthGrid(
    selected: LocalDate, today: LocalDate, enabled: Boolean,
    select: (LocalDate) -> Unit, stepMonth: (Int) -> Unit,
    data: CalendarMonth? = null, earliest: LocalDate? = null, loading: Boolean = false, activeDate: String? = null,
) {
    val month = YearMonth.from(selected)
    val first = earliest?.let { YearMonth.from(it) } ?: YearMonth.of(1, 1)
    val last = YearMonth.of(9999, 12)
    Column(
        Modifier.fillMaxWidth().background(C.surface, S.card).border(1.dp, C.subtle, S.card).padding(13.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            MonthArrow(-1, enabled && month > first, stepMonth)
            Text(selected.toString().displayDate("LLLL yyyy").replaceFirstChar { it.uppercase() },
                Modifier.weight(1f), textAlign = TextAlign.Center, style = T.section)
            MonthArrow(1, enabled && month < last, stepMonth)
        }
        SwipeMonths(month, first, last, enabled, stepMonth) { page ->
            MonthDates(page, selected, today, earliest, enabled, select, if (page == month) data else null, activeDate)
        }
        if (data != null || loading) Row(Modifier.padding(horizontal = 8.dp).padding(top = 8.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Text("За месяц", Modifier.weight(1f), color = C.secondary, style = T.small)
            if (data == null) Skeleton(.32f, 16.dp)
            else Text(calendarTotal(data.completedCount, data.plannedCount).ifEmpty {
                if (activeDate?.take(7) == data.month) "1 активная тренировка" else "Нет тренировок"
            }, style = T.label, color = C.ink)
        }
    }
}

@Composable
private fun MonthDates(
    month: YearMonth, selected: LocalDate, today: LocalDate, earliest: LocalDate?,
    enabled: Boolean, select: (LocalDate) -> Unit, data: CalendarMonth?, activeDate: String?,
) {
    val days = remember(data) { data?.days.orEmpty().associateBy { it.date } }
    val start = month.atDay(1).dayOfWeek.value - 1
    val preview = month != YearMonth.from(selected)
    val modifier = if (preview) Modifier.clearAndSetSemantics {} else Modifier
    Column(modifier, verticalArrangement = Arrangement.spacedBy(4.dp)) {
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
                            val active = if (date.toString() == activeDate) ", активная тренировка" else ""
                            val label = if (preview) "" else date.toString().displayDate("d MMMM yyyy") + counts + active
                            FitlixDayCell(
                                n, label, { select(date) },
                                selected = date == selected, today = date == today, future = date > today,
                                marked = (info?.completedCount ?: 0) > 0, planned = (info?.plannedCount ?: 0) > 0,
                                enabled = enabled && (earliest == null || date >= earliest), readOnly = preview,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SwipeMonths(
    month: YearMonth, first: YearMonth, last: YearMonth, enabled: Boolean,
    move: (Int) -> Unit, content: @Composable (YearMonth) -> Unit,
) {
    val offset = remember(month, first, enabled) { mutableFloatStateOf(0f) }
    val direction by remember(offset) { derivedStateOf { (-offset.floatValue).sign.toInt() } }
    val onMove by rememberUpdatedState(move)
    val gesture = if (enabled) Modifier.swipeMonths(offset, month > first, month < last) { onMove(it) }
        else Modifier
    Layout(
        modifier = Modifier.fillMaxWidth().clipToBounds().then(gesture),
        content = {
            content(month)
            if (direction != 0) content(month.plusMonths(direction.toLong()))
        },
    ) { pages, constraints ->
        val current = pages.first().measure(constraints)
        val adjacent = pages.getOrNull(1)?.measure(constraints)
        val width = current.width
        val shift = offset.floatValue
        val heightDelta = (adjacent?.height ?: current.height) - current.height
        // Months span four to six weeks. Move the summary with the bottom edge.
        layout(width, current.height + (heightDelta * abs(shift)).roundToInt()) {
            val x = (width * shift).roundToInt()
            current.placeWithLayer(x, 0)
            adjacent?.placeWithLayer(x + direction * width, 0)
        }
    }
}

private fun Modifier.swipeMonths(
    offset: MutableFloatState, canGoBack: Boolean, canGoForward: Boolean, move: (Int) -> Unit,
) = pointerInput(offset) {
    val minDistance = 44.dp.toPx()
    val left = if (canGoForward) -1f else 0f
    val right = if (canGoBack) 1f else 0f
    coroutineScope {
        var settling: Job? = null
        awaitEachGesture {
            val down = awaitFirstDown(requireUnconsumed = false)
            if (settling?.isActive == true) {
                down.consume()
                return@awaitEachGesture
            }
            val start = awaitTouchSlopOrCancellation(down.id) { change, delta ->
                if (abs(delta.x) > abs(delta.y)) change.consume()
            } ?: return@awaitEachGesture
            val width = size.width.toFloat()
            var delta = start.position - down.position
            offset.floatValue = (delta.x / width).coerceIn(left, right)
            val completed = drag(start.id) { change ->
                delta += change.positionChange()
                // Let the page take over if a sideways start turns into a vertical scroll.
                if (abs(delta.x) > abs(delta.y)) {
                    change.consume()
                    offset.floatValue = (delta.x / width).coerceIn(left, right)
                }
            }
            val from = offset.floatValue
            if (from == 0f) return@awaitEachGesture
            val switch = completed && abs(delta.x) >= minDistance && abs(delta.x) > abs(delta.y)
            settling = launch {
                animate(
                    from, if (switch) from.sign else 0f,
                    animationSpec = tween(if (switch) 220 else 160, easing = LinearOutSlowInEasing),
                ) { value, _ -> offset.floatValue = value }
                if (switch) move(-from.sign.toInt())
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
@OptIn(ExperimentalLayoutApi::class)
private fun CompactDay(date: LocalDate, plan: CalendarWorkout?, enabled: Boolean, action: () -> Unit) {
    val day = date.toString()
    DiaryCard(inset = 16.dp) {
        FlowRow(
            Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Column(Modifier.align(Alignment.CenterVertically).padding(end = 8.dp)) {
                Text(plan?.name?.ifBlank { "Без названия" } ?: "Сегодня", style = T.section)
                Text(if (plan == null) day.displayDate("d MMMM, EEEE") else "План на ${day.displayDate()}",
                    style = T.small, color = C.secondary)
            }
            FitlixButton(if (plan == null) "Запланировать" else "Открыть план", action,
                Modifier.align(Alignment.CenterVertically).widthIn(min = 146.dp), ButtonVariant.Quiet, enabled)
        }
    }
}

@Composable
private fun SelectedDay(
    diary: Diary, date: LocalDate, month: CalendarMonth, items: List<CalendarWorkout>, today: LocalDate,
    enabled: Boolean, running: Boolean, activeDate: String?,
) {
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
        if (items.isEmpty() && date.toString() != activeDate) {
            val name = listOf("январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе",
                "сентябре", "октябре", "ноябре", "декабре")[date.monthValue - 1]
            val description = when {
                date > today -> "Составьте план заранее. Начать занятие можно будет $label."
                month.days.isEmpty() && activeDate?.take(7) != month.month -> "В $name пока нет тренировок."
                else -> "За этот день нет записей."
            }
            Text(description, style = T.body, color = C.secondary)
        }
        if (date >= today && !hasPlan) {
            FitlixButton("Запланировать тренировку", diary.calendar::create, Modifier.fillMaxWidth(), enabled = enabled)
        }
        when {
            date == today && !running && !hasPlan -> FitlixButton("Начать тренировку", { diary.start() },
                Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            date > today && hasPlan && items.size > 1 -> FitlixButton("Запланировать ещё", diary.calendar::create,
                Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
            date < today && items.isEmpty() && date.toString() != activeDate -> FitlixButton("Добавить за $label", { diary.startDate(date) },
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

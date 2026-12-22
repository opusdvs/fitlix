package ru.fitlix.app.calendar

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T
import java.time.LocalDate
import java.time.YearMonth

@Composable
internal fun CalendarScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val calendar = diary.calendar
    val ui by calendar.state.collectAsStateWithLifecycle()
    val account by diary.state.collectAsStateWithLifecycle()
    val today = LocalDate.now()
    val enabled = !account.loading
    when {
        ui.form != null -> PlanEditor(diary, ui, checkNotNull(ui.form))
        ui.entry != null -> PlanDetails(diary, ui, checkNotNull(ui.entry))
        else -> DiaryPage(bottom = { DiaryNavigation(diary, future = ui.selected > today) }) {
            Column {
                DiaryHeader(profile, initial, enabled)
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Календарь", Modifier.weight(1f), style = T.title)
                    FitlixButton("Сегодня", { calendar.select(LocalDate.now()) }, variant = ButtonVariant.Quiet,
                        enabled = enabled)
                }
            }
            Feedback(diary)
            MonthGrid(calendar, ui, today, enabled)
            val month = ui.month
            when {
                ui.error != null -> DiaryCard {
                    Text(checkNotNull(ui.error), style = T.section, color = C.error)
                    FitlixButton("Повторить", calendar::refresh, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
                }
                month == null -> DiaryCard {
                    Text("Загружаем календарь…", style = T.label)
                    Skeleton(0.7f)
                    Skeleton(1f)
                }
                else -> SelectedDay(diary, ui.selected, month, today, enabled)
            }
        }
    }
}

@Composable
private fun Skeleton(width: Float) {
    Spacer(Modifier.fillMaxWidth(width).height(18.dp).background(C.soft, S.field))
}

private fun totals(completed: Int, planned: Int) = listOfNotNull(
    completed.takeIf { it > 0 }?.let { count(it, "тренировка", "тренировки", "тренировок") },
    planned.takeIf { it > 0 }?.let { count(it, "план", "плана", "планов") },
).joinToString(" · ")

@Composable
private fun MonthGrid(calendar: CalendarController, ui: CalendarState, today: LocalDate, enabled: Boolean) {
    val month = YearMonth.from(ui.selected)
    val days = remember(ui.month) { ui.month?.days?.associateBy { it.date } }
    val start = month.atDay(1).dayOfWeek.value - 1
    Column(
        Modifier.fillMaxWidth().background(C.surface, S.card).border(1.dp, C.subtle, S.card).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            MonthArrow(-1, enabled && month != YearMonth.of(1, 1), calendar)
            Text(ui.selected.toString().displayDate("LLLL yyyy").replaceFirstChar { it.uppercase() },
                Modifier.weight(1f), textAlign = TextAlign.Center, style = T.section)
            MonthArrow(1, enabled && month != YearMonth.of(9999, 12), calendar)
        }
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
                            val info = days?.get(date.toString())
                            val counts = info?.let { ", " + totals(it.completedCount, it.plannedCount) }.orEmpty()
                            FitlixDayCell(
                                n, date.toString().displayDate("d MMMM yyyy") + counts, { calendar.select(date) },
                                selected = date == ui.selected, today = date == today, future = date > today,
                                marked = (info?.completedCount ?: 0) > 0, planned = (info?.plannedCount ?: 0) > 0,
                                enabled = enabled,
                            )
                        }
                    }
                }
            }
        }
        Row(Modifier.padding(horizontal = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("За месяц", Modifier.weight(1f), color = C.secondary, style = T.small)
            when {
                ui.month != null -> Text(totals(ui.month.completedCount, ui.month.plannedCount).ifEmpty { "Нет тренировок" },
                    style = T.label, color = C.ink)
                ui.error == null -> Skeleton(0.5f)
            }
        }
    }
}

@Composable
private fun MonthArrow(delta: Int, enabled: Boolean, calendar: CalendarController) {
    IconButton(
        onClick = { calendar.stepMonth(delta) }, enabled = enabled,
        modifier = Modifier.size(44.dp).background(C.soft, S.field).semantics {
            contentDescription = if (delta < 0) "Предыдущий месяц" else "Следующий месяц"
        },
    ) { Text(if (delta < 0) "‹" else "›", style = T.section) }
}

@Composable
private fun SelectedDay(diary: Diary, date: LocalDate, month: CalendarMonth, today: LocalDate, enabled: Boolean) {
    val items = month.days.find { it.date == date.toString() }?.workouts.orEmpty()
    val label = date.toString().displayDate()
    DiaryCard {
        Text(date.toString().displayDate("d MMMM, EEEE"), style = T.section)
        items.forEachIndexed { index, item ->
            if (index > 0) HorizontalDivider(color = C.subtle)
            if (item.status == "planned") PlanRow(diary, item, date, today, enabled)
            else CompletedRow(diary, item, date, enabled)
        }
        if (date > today) {
            if (items.isEmpty()) Text("Составьте план заранее. Начать занятие можно будет $label.",
                style = T.body, color = C.secondary)
            FitlixButton(if (items.isEmpty()) "Запланировать тренировку" else "Запланировать ещё",
                diary.calendar::create, Modifier.fillMaxWidth(),
                if (items.isEmpty()) ButtonVariant.Primary else ButtonVariant.Secondary, enabled)
        } else if (items.isEmpty()) {
            val name = listOf("январе", "феврале", "марте", "апреле", "мае", "июне", "июле", "августе",
                "сентябре", "октябре", "ноябре", "декабре")[date.monthValue - 1]
            Text(if (month.days.isEmpty()) "В $name пока нет тренировок" else "За этот день нет записей",
                style = T.body, color = C.secondary)
            FitlixButton(if (date < today) "Добавить за $label" else "Начать тренировку",
                { diary.startDate(date) }, Modifier.fillMaxWidth(), enabled = enabled)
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
            Text("›", style = T.section, color = C.ink)
        }
    }
    FitlixButton("Повторить тренировку", { diary.askRepeat(item.id, item.version, name, date.toString()) },
        Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
}

@Composable
private fun PlanRow(diary: Diary, item: CalendarWorkout, date: LocalDate, today: LocalDate, enabled: Boolean) {
    val calendar = diary.calendar
    Column(Modifier.fillMaxWidth().clickable(enabled = enabled) { calendar.view(item) },
        verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(item.name.ifBlank { "Без названия" }, Modifier.weight(1f), style = T.button)
            FitlixBadge(if (date < today) "Пропущено" else "Запланировано")
        }
        Text(item.description(), color = C.secondary, style = T.small)
    }
    if (date <= today) {
        FitlixButton(if (date < today) "Начать сегодня" else "Начать по плану",
            { diary.startPlan(item.id, item.version) }, Modifier.fillMaxWidth(), enabled = enabled)
    }
    val missed = date < today
    FitlixButton(if (missed) "Перенести" else "Изменить план", {
        calendar.view(item, if (missed) PlanAction.Move else PlanAction.Edit)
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

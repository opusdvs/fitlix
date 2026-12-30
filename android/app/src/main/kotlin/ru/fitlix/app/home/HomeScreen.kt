package ru.fitlix.app.home

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.WorkoutClock
import ru.fitlix.app.workouts.formatAmount
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

internal fun String.displayDate(pattern: String = "d MMMM"): String =
    LocalDate.parse(this).format(DateTimeFormatter.ofPattern(pattern, Locale.forLanguageTag("ru")))

internal fun count(n: Int, one: String, few: String, many: String) = "$n ${plural(n, one, few, many)}"

internal fun calendarTotal(completed: Int, planned: Int) = listOfNotNull(
    completed.takeIf { it > 0 }?.let { count(it, "занятие", "занятия", "занятий") },
    planned.takeIf { it > 0 }?.let { count(it, "план", "плана", "планов") },
).joinToString(" · ")

internal fun plural(n: Int, one: String, few: String, many: String): String = when {
    n % 100 in 11..14 -> many
    n % 10 == 1 -> one
    n % 10 in 2..4 -> few
    else -> many
}

internal fun cardioText(minutes: Int?, meters: Int?) = cardioText(minutes?.toLong(), meters?.toLong())

internal fun cardioText(minutes: Long?, meters: Long?) = listOfNotNull(
    minutes?.let { "$it мин" }, meters?.let { "${formatAmount(it)} км" },
).joinToString(" · ")

@Composable
internal fun HomeScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val data = ui.overview
    val active = data?.activeWorkout
    val running = ui.running
    val enabled = !ui.loading
    DiaryPage(navigationBar = true, bottom = { DiaryNavigation(diary) }) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DiaryHeader(profile, initial, enabled) {
                TextButton({ diary.openCatalog(false) }, modifier = Modifier.height(44.dp),
                    enabled = enabled, contentPadding = PaddingValues(4.dp)) {
                    Text("Упражнения", style = T.label)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Мой дневник", Modifier.weight(1f), color = C.primary, style = T.title)
                val date = data?.date ?: LocalDate.now().toString()
                Text(date.displayDate("EE, d MMMM").replaceFirstChar { it.uppercase() }, style = T.small, color = C.secondary)
            }
        }
        if (data == null && ui.loading) {
            LoadingCard(rows = 2)
            LoadingCard()
            return@DiaryPage
        }
        if (data == null && ui.error != null && ui.canRetry && !ui.draftUnreadable) {
            WeekCard(null, enabled, diary::openCalendar)
            LoadError("Не удалось загрузить дневник", diary::retry)
            return@DiaryPage
        }
        Feedback(diary)
        if (data == null) return@DiaryPage
        WeekCard(data, enabled, diary::openCalendar)
        when {
            running -> DiaryCard(hero = true) {
                val recording = ui.recorder?.state?.collectAsStateWithLifecycle()?.value
                val draft = recording?.draft ?: ui.saved?.draft
                val start = recording?.confirmed?.startedAt ?: ui.saved?.confirmed?.startedAt ?: active?.startedAt
                val date = draft?.date ?: active?.date
                CardHeading("ТРЕНИРОВКА ИДЁТ", date)
                Text((draft?.name ?: active?.name).orEmpty().ifBlank { "Активная тренировка" }, style = T.title)
                if (start != null && date != null) WorkoutClock(start, date)
                if (draft == null) active?.let { PreviewList(it) }
                else {
                    Text("Есть несохранённые изменения", style = T.label, color = C.meta)
                    draft.blocks.forEach { block ->
                        val completed = block.lines.count { it.done }
                        PreviewRow(block.exercise.name, activity(block.cardio, completed, block.lines.size))
                    }
                }
                FitlixButton("Продолжить тренировку", { diary.resume() }, Modifier.fillMaxWidth(), ButtonVariant.Highlight, enabled)
            }
            data.plans.isNotEmpty() -> {
                var choice by remember(data.plans) { mutableIntStateOf(0) }
                val plan = data.plans[choice]
                DiaryCard(hero = true) {
                    CardHeading("ТРЕНИРОВКА НА СЕГОДНЯ", data.date)
                    if (data.plans.size > 1) {
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            data.plans.forEachIndexed { index, item ->
                                FitlixButton(item.name.ifBlank { "План ${index + 1}" }, { choice = index },
                                    variant = if (index == choice) ButtonVariant.Highlight else ButtonVariant.Quiet)
                            }
                        }
                    }
                    Text(plan.name.ifBlank { "Без названия" }, style = T.title)
                    PreviewList(plan)
                    FitlixButton("Начать по плану", { diary.start(plan) }, Modifier.fillMaxWidth(), ButtonVariant.Highlight, enabled)
                }
            }
            data.lastCompleted == null -> DiaryCard(hero = true) {
                Text("ПЕРВАЯ ЗАПИСЬ", style = T.meta, color = C.highlight)
                Text("Начните тренировку", style = T.title)
                Text("Добавьте упражнение и запишите первый подход. Результаты появятся в календаре.", style = T.body, color = C.meta)
                FitlixButton("Начать тренировку", { diary.start() }, Modifier.fillMaxWidth(), ButtonVariant.Highlight, enabled)
            }
        }
        if (!running) data.lastCompleted?.let { last ->
            val hero = data.plans.isEmpty()
            val date = last.date ?: return@let
            DiaryCard(hero = hero) {
                if (hero) CardHeading("ПОСЛЕДНЯЯ ТРЕНИРОВКА", date)
                else Text("ПОСЛЕДНЯЯ ТРЕНИРОВКА · ${date.displayDate("d MMM").uppercase()}", style = T.meta, color = C.secondary)
                Text(last.name.ifBlank { "Без названия" }, style = if (hero) T.title else T.section)
                PreviewList(last, hero)
                FitlixButton("Повторить тренировку", {
                    diary.askRepeat(last.id, last.version, last.name, date)
                }, Modifier.fillMaxWidth(), if (hero) ButtonVariant.Highlight else ButtonVariant.Quiet, enabled)
            }
            TextButton({ diary.openRecord(last.id, date) }, enabled = enabled, modifier = Modifier.fillMaxWidth()) {
                Text("Подробнее о тренировке", style = T.label)
                Spacer(Modifier.width(8.dp))
                RhythmIcon(R.drawable.arrow_up_right, Modifier.size(20.dp))
            }
        }
    }
}

@Composable
private fun CardHeading(title: String, date: String?) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, Modifier.weight(1f), style = T.meta, color = C.highlight)
        date?.let { Text(it.displayDate("d MMM").trimEnd('.'), style = T.small, color = C.meta) }
    }
}

private fun activity(cardio: Boolean, done: Int, total: Int): String = when {
    cardio -> if (done == 1) "Готово" else "Впереди"
    total == 0 -> "Впереди"
    else -> "$done из $total"
}

@Composable
private fun PreviewRow(name: String, result: String, hero: Boolean = true) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(name, Modifier.weight(1f), style = T.label)
        Text(result, style = T.label, color = if (hero) C.meta else C.secondary)
    }
}

@Composable
private fun PreviewList(entry: Entry, hero: Boolean = true) {
    if (entry.exercises.isEmpty()) Text("Пока без упражнений", style = T.label, color = if (hero) C.meta else C.secondary)
    entry.exercises.forEachIndexed { index, item ->
        if (index > 0) HorizontalDivider(color = if (hero) C.meta else C.subtle)
        val text = when {
            item.type == "cardio" -> activity(true, if (item.cardioCompleted) 1 else 0, 1)
            item.completedSetCount != null -> activity(false, item.completedSetCount, item.setCount)
            item.setCount > 0 -> count(item.setCount, "подход", "подхода", "подходов")
            else -> cardioText(item.durationMinutes, item.distanceMeters).ifBlank { "Без целей" }
        }
        PreviewRow(item.name, text, hero)
    }
}

@Composable
private fun WeekCard(data: Overview?, enabled: Boolean, open: (LocalDate) -> Unit) {
    val week = data?.week
    val today = data?.date?.let(LocalDate::parse) ?: LocalDate.now()
    val monday = today.with(DayOfWeek.MONDAY)
    DiaryCard {
        val totals = week?.let { calendarTotal(it.completedCount, it.plannedCount) } ?: "Текущая неделя"
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(totals.ifEmpty {
                if (data?.lastCompleted == null) "Нет тренировок" else "На этой неделе нет тренировок"
            }, Modifier.weight(1f), style = T.section)
            val sunday = monday.plusDays(6)
            val first = if (monday.month == sunday.month) monday.dayOfMonth.toString()
                else monday.toString().displayDate("d MMM").trimEnd('.')
            val last = sunday.toString().displayDate("d MMM").trimEnd('.')
            Text("$first–$last".uppercase(), style = T.meta, color = C.secondary)
        }
        Row {
            listOf("Пн","Вт","Ср","Чт","Пт","Сб","Вс").forEachIndexed { i, label ->
                val date = monday.plusDays(i.toLong())
                val day = week?.days?.find { it.date == date.toString() }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(label, color = C.secondary, style = T.caption)
                    Spacer(Modifier.height(4.dp))
                    FitlixDayCell(date.dayOfMonth, date.toString().displayDate(), { open(date) },
                        today = today == date, enabled = enabled,
                        marked = (day?.completedCount ?: 0) > 0, planned = (day?.plannedCount ?: 0) > 0)
                }
            }
        }
        FitlixButton("Открыть календарь", { open(today) }, Modifier.fillMaxWidth(), ButtonVariant.Quiet,
            enabled = enabled, trailingIcon = { RhythmIcon(R.drawable.chevron_right) })
    }
}

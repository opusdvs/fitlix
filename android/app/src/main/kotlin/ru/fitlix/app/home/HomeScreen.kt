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
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.formatAmount
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

internal fun String.displayDate(pattern: String = "d MMMM"): String =
    LocalDate.parse(this).format(DateTimeFormatter.ofPattern(pattern, Locale.forLanguageTag("ru")))

internal fun count(n: Int, one: String, few: String, many: String): String {
    val word = when {
        n % 100 in 11..14 -> many
        n % 10 == 1 -> one
        n % 10 in 2..4 -> few
        else -> many
    }
    return "$n $word"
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
    DiaryPage(bottom = { DiaryNavigation(diary) }) {
        DiaryHeader(profile, initial, enabled) {
            FitlixButton("Упражнения", { diary.openCatalog(false) }, variant = ButtonVariant.Quiet, enabled = enabled)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Мой дневник", Modifier.weight(1f), color = C.primary, style = T.title)
            if (data != null) Text(data.date.displayDate("EE, d MMMM").replaceFirstChar { it.uppercase() }, style = T.small, color = C.secondary)
        }
        Feedback(diary)
        if (data == null) return@DiaryPage
        WeekCard(data, diary::openCalendar)
        when {
            running -> DiaryCard(hero = true) {
                val draft = ui.recorder?.state?.collectAsStateWithLifecycle()?.value?.draft ?: ui.saved?.draft
                CardHeading("ТРЕНИРОВКА ИДЁТ", draft?.date ?: active?.date)
                Text((draft?.name ?: active?.name).orEmpty().ifBlank { "Активная тренировка" }, style = T.title)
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
                Text("Первая тренировка", style = T.title)
                Text("Выберите упражнение и запишите первый подход или время кардио.", style = T.body, color = C.meta)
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
                Text("  ↗", style = T.section, color = C.ink)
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
    if (entry.exercises.isEmpty()) Text("Пока без упражнений", style = T.label, color = C.meta)
    entry.exercises.forEachIndexed { index, item ->
        if (index > 0) HorizontalDivider(color = C.meta)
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
private fun WeekCard(data: Overview, open: (LocalDate) -> Unit) {
    val week = data.week
    val today = LocalDate.parse(data.date)
    val monday = today.minusDays(today.dayOfWeek.value - 1L)
    DiaryCard {
        val totals = listOfNotNull(
            week.completedCount.takeIf { it > 0 }?.let {
                if (week.plannedCount > 0) count(it, "занятие", "занятия", "занятий")
                else count(it, "тренировка", "тренировки", "тренировок")
            },
            week.plannedCount.takeIf { it > 0 }?.let { count(it, "план", "плана", "планов") },
        )
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(totals.joinToString(" · ").ifEmpty {
                if (data.lastCompleted == null) "Нет тренировок" else "На этой неделе нет тренировок"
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
                val day = week.days.find { it.date == date.toString() }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(label, color = C.secondary, style = T.caption)
                    Spacer(Modifier.height(4.dp))
                    FitlixDayCell(date.dayOfMonth, date.toString().displayDate(), { open(date) },
                        today = today == date, future = date > today,
                        marked = (day?.completedCount ?: 0) > 0, planned = (day?.plannedCount ?: 0) > 0)
                }
            }
        }
        TextButton({ open(today) }, Modifier.fillMaxWidth().background(C.soft, S.field)) {
            Text("Открыть календарь", style = T.label)
            Text("  ›", style = T.section)
        }
    }
}

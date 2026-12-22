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

internal fun cardioText(minutes: Int?, meters: Int?) = listOfNotNull(
    minutes?.let { "$it мин" }, meters?.let { "${formatAmount(it)} км" },
).joinToString(" · ")

@Composable
internal fun HomeScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val data = ui.overview
    val active = data?.activeWorkout
    val running = active != null || ui.recorder != null || ui.saved != null || ui.draftUnreadable
    val enabled = !ui.loading
    DiaryPage(bottom = {
        FitlixButton(
            if (running) "Продолжить" else "Начать", { if (running) diary.resume() else diary.start() },
            Modifier.fillMaxWidth(), enabled = enabled && (data != null || running),
        )
    }) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Brand()
            Spacer(Modifier.weight(1f))
            FitlixButton("Упражнения", { diary.openCatalog(false) }, variant = ButtonVariant.Quiet, enabled = enabled)
            Box(
                Modifier.size(44.dp).background(C.tint, S.pill).clickable(enabled = enabled, onClick = profile)
                    .semantics { contentDescription = "Профиль" }, contentAlignment = Alignment.Center,
            ) { Text(initial, style = T.button, color = C.ink) }
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Мой дневник", Modifier.weight(1f), color = C.primary, style = T.title)
            if (data != null) Text(data.date.displayDate("EE, d MMMM"), style = T.small, color = C.secondary)
        }
        Feedback(diary)
        if (data == null) return@DiaryPage
        WeekCard(data)
        when {
            running -> DiaryCard(hero = true) {
                val draft = ui.recorder?.state?.collectAsStateWithLifecycle()?.value?.draft ?: ui.saved?.draft
                Text("ИДЁТ ТРЕНИРОВКА", style = T.meta, color = C.highlight)
                Text((draft?.name ?: active?.name).orEmpty().ifBlank { "Активная тренировка" }, style = T.title)
                (draft?.date ?: active?.date)?.let { Text(it.displayDate(), style = T.label) }
                if (draft == null) active?.let { PreviewList(it) }
                else {
                    Text("Есть несохранённые изменения", style = T.label, color = C.meta)
                    draft.blocks.forEach { block ->
                        Text(block.exercise.name + " · " + block.lines.count { it.done } + " / " + block.lines.size, style = T.label)
                    }
                }
                FitlixButton("Продолжить тренировку", { diary.resume() }, Modifier.fillMaxWidth(), ButtonVariant.Highlight, enabled)
            }
            data.plans.isNotEmpty() -> {
                var choice by remember(data.plans) { mutableIntStateOf(0) }
                val plan = data.plans[choice]
                DiaryCard(hero = true) {
                    Text("ТРЕНИРОВКА НА СЕГОДНЯ", color = C.highlight, style = T.meta)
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
            DiaryCard(hero = true) {
                Text("ПОСЛЕДНЯЯ ТРЕНИРОВКА", style = T.meta, color = C.highlight)
                last.date?.let { Text(it.displayDate(), style = T.label, color = C.meta) }
                Text(last.name.ifBlank { "Без названия" }, style = T.title)
                PreviewList(last)
                FitlixButton("Подробнее о тренировке", { diary.showSummary(last.id) },
                    Modifier.fillMaxWidth(), ButtonVariant.Highlight, enabled)
            }
        }
    }
}

@Composable
private fun PreviewList(entry: Entry) {
    if (entry.exercises.isEmpty()) Text("Пока без упражнений", style = T.label, color = C.meta)
    entry.exercises.forEach { item ->
        val text = when {
            item.type == "cardio" -> if (item.cardioCompleted) "Готово" else "Кардио"
            item.completedSetCount != null -> "${item.completedSetCount} / ${item.setCount}"
            item.setCount > 0 -> count(item.setCount, "подход", "подхода", "подходов")
            else -> cardioText(item.durationMinutes, item.distanceMeters)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(item.name, Modifier.weight(1f), style = T.label)
            Text(text, style = T.label, color = C.meta)
        }
    }
}

@Composable
private fun WeekCard(data: Overview) {
    val week = data.week
    val today = LocalDate.parse(data.date)
    val monday = today.minusDays(today.dayOfWeek.value - 1L)
    DiaryCard {
        val totals = listOfNotNull(
            week.completedCount.takeIf { it > 0 }?.let { count(it, "тренировка", "тренировки", "тренировок") },
            week.plannedCount.takeIf { it > 0 }?.let { count(it, "план", "плана", "планов") },
        )
        Text(totals.joinToString(" · ").ifEmpty {
            if (data.lastCompleted == null) "Пока нет завершённых тренировок" else "На этой неделе пока нет занятий"
        }, style = T.section)
        Text(monday.toString().displayDate("d MMM") + " — " + monday.plusDays(6).toString().displayDate("d MMM"),
            style = T.meta, color = C.secondary)
        Row {
            listOf("Пн","Вт","Ср","Чт","Пт","Сб","Вс").forEachIndexed { i, label ->
                val date = monday.plusDays(i.toLong())
                val day = week.days.find { it.date == date.toString() }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(label, color = C.secondary, style = T.caption)
                    Spacer(Modifier.height(4.dp))
                    FitlixDayCell(date.dayOfMonth, date.toString().displayDate(), {}, today = today == date,
                        marked = (day?.completedCount ?: 0) > 0, planned = (day?.plannedCount ?: 0) > 0, readOnly = true)
                }
            }
        }
    }
}

package ru.fitlix.app.calendar

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T
import ru.fitlix.app.workouts.Draft
import ru.fitlix.app.workouts.formatAmount
import java.time.LocalDate
import java.time.ZoneId

@Composable
internal fun PlanDetails(diary: Diary, ui: CalendarState, entry: CalendarWorkout) {
    val calendar = diary.calendar
    val plan = ui.details
    val today = LocalDate.now()
    DiaryPage(bottom = {
        if (plan != null) {
            if (ui.selected <= today) {
                FitlixButton(if (ui.selected == today) "Начать по плану" else "Начать сегодня", {
                    calendar.back()
                    diary.startPlan(plan.id, plan.version)
                }, Modifier.fillMaxWidth())
                Spacer(Modifier.height(8.dp))
            }
            FitlixButton("Изменить план", calendar::editPlan, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
        }
    }) {
        Heading("План тренировки", diary::back)
        DiaryCard {
            Text(entry.name.ifBlank { "Без названия" }, style = T.section)
            Text(ui.selected.toString().displayDate("d MMMM yyyy"), style = T.label)
            FitlixBadge(if (ui.selected < today) "Пропущено" else "Запланировано")
            if (entry.notes.isNotBlank()) Text(entry.notes, style = T.body)
            if (plan == null) Text(entry.description(), style = T.small, color = C.secondary)
        }
        when {
            ui.error != null -> DiaryCard {
                Text(ui.error, color = C.error, style = T.label)
                if (ui.locked) LinkButton("Обновить календарь", diary::back, true)
                else LinkButton("Повторить", calendar::refresh, true)
            }
            plan == null -> LinearProgressIndicator(Modifier.fillMaxWidth())
            plan.exercises.isEmpty() -> Text("Пока без упражнений", style = T.label)
            else -> plan.exercises.forEach { item ->
                DiaryCard {
                    Text(item.name, style = T.section)
                    if (item.isBodyweight) Text("Свой вес · указан дополнительный вес", style = T.small)
                    if (item.cardio != null) {
                        val minutes = item.cardio.durationMinutes?.let { "$it мин" } ?: "—"
                        val km = item.cardio.distanceMeters?.let { "${formatAmount(it)} км" } ?: "—"
                        Text("Время $minutes · Дистанция $km", style = T.label)
                    } else {
                        if (item.sets.isEmpty()) Text("Без подходов", style = T.label)
                        item.sets.forEachIndexed { index, set ->
                            val weight = set.weightGrams?.let { "${formatAmount(it)} кг" } ?: "—"
                            Text("${index + 1}. $weight × ${set.reps ?: "—"}", style = T.label)
                        }
                    }
                }
            }
        }
    }
}

@Composable
internal fun PlanEditor(diary: Diary, ui: CalendarState, form: PlanForm) {
    val calendar = diary.calendar
    val draft = form.draft
    val original = form.original
    val valid = draft.validDetails && draft.validResults
    val enabled = !ui.locked
    var deleting by remember { mutableStateOf(false) }
    var moving by remember(form.requestId) { mutableStateOf(ui.action == PlanAction.Move) }
    @OptIn(ExperimentalLayoutApi::class) val typing = WindowInsets.isImeVisible

    FitlixScaffold(statusBarColor = C.hero, bottomAction = {
        if (ui.saving) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (!typing && original != null && enabled && ui.error == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FitlixButton("Перенести", { moving = true }, Modifier.weight(1f), ButtonVariant.Secondary, valid)
                FitlixButton("Удалить план", { deleting = true }, Modifier.weight(1f), ButtonVariant.Warning)
            }
            Spacer(Modifier.height(8.dp))
        }
        if (!typing && draft.blocks.isNotEmpty() && original == null && enabled && ui.error == null) {
            FitlixButton("Добавить упражнение", diary::openPlanCatalog, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
            Spacer(Modifier.height(8.dp))
        }
        when {
            ui.missing || ui.conflict && original == null ->
                FitlixButton("В календарь", diary::back, Modifier.fillMaxWidth())
            ui.conflict -> FitlixButton("Загрузить актуальную версию", calendar::reloadPlan, Modifier.fillMaxWidth(),
                enabled = !ui.saving)
            else -> FitlixButton(
                when {
                    ui.error != null -> "Повторить"
                    original != null -> "Сохранить изменения"
                    else -> "Сохранить план"
                },
                { if (ui.deleting) calendar.delete() else calendar.save() },
                Modifier.fillMaxWidth(), enabled = enabled && (valid || ui.deleting),
            )
        }
    }) {
        Column(Modifier.fillMaxWidth().background(C.hero).padding(horizontal = 20.dp, vertical = 14.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Image(painterResource(R.drawable.fitlix_mark), contentDescription = null)
                Text("Fitlix", style = T.section, color = C.onHero, modifier = Modifier.weight(1f))
                TextButton(onClick = diary::back, enabled = !ui.saving) {
                    Text("Назад", color = C.onHero, style = T.label)
                }
            }
            Text("ПЛАН    /    " + draft.date.displayDate("EE, d MMMM").uppercase(), style = T.meta, color = C.highlight)
            Text(if (original == null) "План тренировки" else "Изменить план", style = T.title, color = C.onHero)
        }
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            ui.error?.let { Text(it, color = C.error, style = T.label) }
            PlanFields(calendar, draft, enabled) { moving = true }
            if (draft.blocks.isEmpty()) DiaryCard {
                Text("Пока нет упражнений", style = T.section)
                Text("Можно сохранить только дату, а упражнения добавить позже.", style = T.body, color = C.secondary)
                FitlixButton("Добавить упражнение", diary::openPlanCatalog, Modifier.fillMaxWidth(),
                    ButtonVariant.Secondary, enabled)
            }
            draft.blocks.forEachIndexed { index, block ->
                key(block.id) { PlanBlock(calendar, block, index, draft.blocks.size, enabled) }
            }
            if (original != null && draft.blocks.isNotEmpty()) {
                FitlixButton("Добавить упражнение", diary::openPlanCatalog, Modifier.fillMaxWidth(),
                    ButtonVariant.Secondary, enabled)
            }
        }
    }
    if (moving) {
        MovePlan(form, { moving = false }) { date ->
            calendar.edit { copy(date = date.toString()) }
            moving = false
            if (original != null) calendar.save()
        }
    }
    if (deleting && original != null) {
        Confirm("Удалить план?",
            "План «${original.name.ifBlank { "Без названия" }}» на ${original.date.displayDate()} и его цели будут удалены. История занятий сохранится.",
            "Удалить план", { deleting = false }) { deleting = false; calendar.delete() }
    }
}

@Composable
private fun PlanFields(calendar: CalendarController, draft: Draft, enabled: Boolean, pick: () -> Unit) {
    DiaryCard {
        Text("Название тренировки", style = T.small, color = C.secondary)
        DiaryInput(draft.name, "Название тренировки", Modifier.fillMaxWidth(), hint = "Например, грудь и кардио",
            enabled = enabled, invalid = !draft.validName) { calendar.edit { copy(name = it) } }
        if (!draft.validName) Text("Одна строка, не больше 100 символов.", style = T.label, color = C.error)
        Text("Дата", style = T.small, color = C.secondary)
        Text(draft.date.displayDate("d MMMM yyyy") + " года", Modifier.fillMaxWidth().border(1.dp, C.input, S.field)
            .clickable(enabled = enabled, onClick = pick).padding(12.dp), style = T.body)
        Text("Заметки", style = T.small, color = C.secondary)
        DiaryInput(draft.notes, "Заметки", Modifier.fillMaxWidth(), hint = "По желанию", enabled = enabled,
            invalid = !draft.validNotes, multiline = true) { calendar.edit { copy(notes = it) } }
        if (!draft.validNotes) Text("Проверьте заметки. Максимум 2000 символов.", style = T.label, color = C.error)
    }
}

@Composable
private fun MovePlan(form: PlanForm, dismiss: () -> Unit, confirm: (LocalDate) -> Unit) {
    val context = LocalContext.current
    val original = form.original
    val tomorrow = LocalDate.now().plusDays(1)
    var target by remember { mutableStateOf(maxOf(tomorrow, LocalDate.parse(form.draft.date))) }
    val canMove = target >= tomorrow && target.toString() != form.draft.date
    AlertDialog(
        onDismissRequest = dismiss, containerColor = C.surface,
        title = { Text(if (original == null) "Выберите дату" else "Перенести план?", style = T.section) },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (original != null) {
                    Text("«${form.draft.name.ifBlank { "Без названия" }}» · ${original.date.displayDate()}", style = T.label)
                    Text("Вместе с новой датой сохранятся все изменения плана.", style = T.small)
                }
                FitlixButton(target.toString().displayDate("d MMMM yyyy"), {
                    DatePickerDialog(context, { _, y, m, d -> target = LocalDate.of(y, m + 1, d) },
                        target.year, target.monthValue - 1, target.dayOfMonth).apply {
                        datePicker.minDate = tomorrow.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
                    }.show()
                }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
            }
        },
        confirmButton = {
            TextButton(onClick = { confirm(target) }, enabled = canMove) {
                Text(if (original == null) "Выбрать" else "Перенести")
            }
        },
        dismissButton = { TextButton(onClick = dismiss) { Text("Оставить дату") } },
    )
}

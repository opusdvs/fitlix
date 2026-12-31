package ru.fitlix.app.calendar

import android.app.DatePickerDialog
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.exercises.demoFor
import ru.fitlix.app.exercises.rememberDemos
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.ExerciseList
import ru.fitlix.app.workouts.WorkoutFields
import ru.fitlix.app.workouts.formatAmount
import ru.fitlix.app.workouts.rememberExerciseOrder
import java.time.LocalDate
import java.time.ZoneId
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun PlanDetails(diary: Diary, ui: CalendarState, entry: CalendarWorkout, compact: Boolean) {
    val calendar = diary.calendar
    val plan = ui.details
    val demos = rememberDemos()
    val today = LocalDate.now()
    DiaryDialog(entry.name.ifBlank { "Без названия" }, diary::back) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(ui.selected.toString().displayDate("d MMMM yyyy"), Modifier.weight(1f), style = T.label)
            FitlixBadge(if (ui.selected < today) "Пропущено" else "Запланировано")
        }
        if (entry.notes.isNotBlank()) Text(entry.notes, style = T.body)
        when {
            ui.error != null -> {
                Text(ui.error, color = C.error, style = T.label)
                if (ui.locked) LinkButton("Обновить календарь", diary::back, true)
                else LinkButton("Повторить", diary::refresh, true)
            }
            plan == null -> {
                Text(entry.description(), style = T.small, color = C.secondary)
                Text("Загружаем цели…", style = T.label)
            }
            plan.exercises.isEmpty() -> Text("Пока без упражнений", style = T.label)
            else -> plan.exercises.forEach { item ->
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    val exercise = item.exercise
                    PlanTechnique(exercise, demos.demoFor(exercise), Modifier.fillMaxWidth()) {
                        planGoal(item.cardio, item.sets, item.isBodyweight)
                    }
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
        if (plan != null && (ui.selected < today || compact)) {
            FitlixButton("Изменить план", calendar::editPlan, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
        }
        if (compact && !ui.locked) {
            FitlixButton("Запланировать ещё", {
                calendar.back()
                calendar.create()
            }, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
            FitlixButton("Копировать на дату", {
                calendar.back()
                diary.chooseCopy(CopyChoice(entry.id, entry.version, entry.name, ui.selected, planned = true))
            }, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
        }
        FitlixButton("Закрыть", diary::back, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

@Composable
internal fun PlanEditor(diary: Diary, ui: CalendarState, form: PlanForm, today: LocalDate) {
    val calendar = diary.calendar
    val draft = form.draft
    val demos = rememberDemos()
    val original = form.original
    val needsDate = ui.needsNewDate(today)
    val valid = !needsDate && draft.validDetails && draft.validResults
    val enabled = !ui.locked
    var deleting by remember { mutableStateOf(false) }
    var details by remember { mutableStateOf(false) }
    val showFields = original != null || draft.blocks.isEmpty() || !draft.validDetails || details || needsDate
    val scroll = rememberScrollState()
    LaunchedEffect(details, needsDate) {
        if (details || needsDate) scroll.scrollTo(0)
    }
    val order = rememberExerciseOrder(draft.blocks, scroll) { id, delta ->
        calendar.edit { move(id, delta) }
    }
    @OptIn(ExperimentalLayoutApi::class) val typing = WindowInsets.isImeVisible

    FitlixScaffold(statusBarColor = C.hero, scroll = scroll, bottomAction = {
        ui.error?.let { Text(it, color = C.error, style = T.label, modifier = Modifier.padding(bottom = 8.dp)) }
        if (ui.saving) LinearProgressIndicator(Modifier.fillMaxWidth())
        if (!typing && original != null && enabled && ui.error == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FitlixButton("Перенести", { calendar.movePlan() }, Modifier.weight(1f), ButtonVariant.Secondary, valid)
                FitlixButton("Удалить план", { deleting = true }, Modifier.weight(1f), ButtonVariant.Warning)
            }
            Spacer(Modifier.height(8.dp))
        }
        if (!typing && draft.blocks.isNotEmpty() && original == null && enabled && ui.error == null) {
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                FitlixButton(if (draft.blocks.size > 1) "Добавить ещё" else "Добавить упражнение",
                    diary::openPlanCatalog, Modifier.weight(1f), ButtonVariant.Secondary)
                if (draft.validDetails && !needsDate) IconButton(
                    onClick = { details = !details },
                    modifier = Modifier.size(52.dp).background(C.tint, S.control).semantics {
                        stateDescription = if (details) "Раскрыто" else "Свёрнуто"
                    },
                ) {
                    Icon(painterResource(R.drawable.pencil), "Название, дата и заметки", tint = C.ink)
                }
            }
            Spacer(Modifier.height(12.dp))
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
        Column(Modifier.fillMaxWidth().background(C.hero).padding(horizontal = 20.dp, vertical = 16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Brand(inverse = true)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = diary::back, enabled = !ui.saving, modifier = Modifier.widthIn(min = 88.dp).height(44.dp)) {
                    Text("Назад", color = C.onHero, style = T.label)
                }
            }
            Spacer(Modifier.height(8.dp))
            val label = if (form.copyFrom == null) "ПЛАН" else "КОПИЯ ПЛАНА"
            Text("$label    /    " + draft.date.displayDate("EE, d MMMM").uppercase(), style = T.meta, color = C.highlight)
            Spacer(Modifier.height(4.dp))
            val heading = if (original == null) "План тренировки" else "Изменить план"
            Text(if (original != null || draft.blocks.isEmpty()) heading else draft.name.ifBlank { heading },
                style = T.title, color = C.onHero)
        }
        Column(Modifier.fillMaxWidth().onGloballyPositioned { order.viewport = it.boundsInRoot() }
            .padding(horizontal = 16.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            if (needsDate) Text("Выберите сегодня или более позднюю дату.", color = C.error, style = T.label)
            if (showFields) WorkoutFields(draft, enabled, { calendar.movePlan() }, calendar::edit)
            if (draft.blocks.isEmpty()) DiaryCard(inset = 21.dp) {
                Text("Пока нет упражнений", style = T.section)
                Text("Можно сохранить только дату или добавить упражнения без целей.", style = T.body, color = C.secondary)
                FitlixButton("Добавить упражнение", diary::openPlanCatalog, Modifier.fillMaxWidth(),
                    ButtonVariant.Secondary, enabled)
            }
            ExerciseList(diary, draft.blocks, order) { block, index, owner, present ->
                PlanBlock(calendar, block, index, owner, enabled && present, demos.demoFor(block.exercise))
            }
            if (draft.blocks.isNotEmpty()) Text("Все цели необязательны.", Modifier.align(Alignment.CenterHorizontally),
                style = T.small, color = C.secondary)
            if (original != null && draft.blocks.isNotEmpty()) {
                FitlixButton("Добавить упражнение", diary::openPlanCatalog, Modifier.fillMaxWidth(),
                    ButtonVariant.Secondary, enabled)
            }
        }
    }
    ui.moveTarget?.let { MovePlan(calendar, form, it, today) }
    if (deleting && original != null) {
        Confirm("Удалить план?",
            "План «${original.name.ifBlank { "Без названия" }}» на ${original.date.displayDate()} и его цели будут удалены. История занятий сохранится.",
            "Удалить план", { deleting = false }) { deleting = false; calendar.delete() }
    }
}

@Composable
private fun MovePlan(calendar: CalendarController, form: PlanForm, target: LocalDate, today: LocalDate) {
    val context = LocalContext.current
    val original = form.original
    val earliest = form.earliestDate(today)
    var picking by remember { mutableStateOf(false) }
    val canMove = form.canMoveTo(target, today)
    if (picking) DisposableEffect(context, earliest) {
        val picker = DatePickerDialog(context, { _, y, m, d -> calendar.movePlan(LocalDate.of(y, m + 1, d)) },
            target.year, target.monthValue - 1, target.dayOfMonth)
        picker.datePicker.minDate = earliest.atStartOfDay(ZoneId.systemDefault()).toInstant().toEpochMilli()
        picker.setOnDismissListener { picking = false }
        picker.show()
        onDispose { picker.dismiss() }
    }
    DiaryDialog(if (original == null) "Выберите дату" else "Перенести план?", { calendar.back() }) {
        if (original != null) {
            Text("«${form.draft.name.ifBlank { "Без названия" }}» · ${original.date.displayDate()}", style = T.label)
            Text("Вместе с новой датой сохранятся все изменения плана.", style = T.body, color = C.secondary)
        }
        FitlixButton(target.toString().displayDate("d MMMM yyyy"), { picking = true },
            Modifier.fillMaxWidth(), ButtonVariant.Quiet)
        FitlixButton(if (original == null) "Выбрать" else "Перенести", calendar::confirmMove,
            Modifier.fillMaxWidth(), enabled = canMove)
        FitlixButton("Оставить дату", { calendar.back() }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

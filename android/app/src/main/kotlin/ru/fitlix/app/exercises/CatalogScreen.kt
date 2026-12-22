package ru.fitlix.app.exercises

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
import ru.fitlix.app.home.Diary
import ru.fitlix.app.workouts.HistoryCount
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun CatalogScreen(diary: Diary) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val catalog = ui.catalog
    val recording = ui.recorder?.state?.collectAsStateWithLifecycle()?.value
    val form = catalog.form
    if (form != null) {
        ExerciseEditor(diary, form)
        return
    }
    val filter = catalog.filter
    val enabled = !ui.loading
    val selected = catalog.selected
    var demonstration by remember { mutableStateOf<Demo?>(null) }
    val demos = rememberDemos()
    fun create() = diary.edit(ExerciseForm(null, filter.query, filter.type == "cardio", filter.group))
    DiaryPage(bottom = {
        if (selected == null) {
            FitlixButton("Создать упражнение", ::create, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
        } else {
            FitlixButton(if (diary.pickingPlan) "Добавить в план" else "Добавить в тренировку", { diary.add(selected) }, Modifier.fillMaxWidth(), enabled = enabled)
        }
    }) {
        Brand()
        Heading("Упражнения", diary::back)
        DiaryCard {
            DiaryInput(filter.query, "Найти упражнение", Modifier.fillMaxWidth(), hint = "Найти упражнение") {
                diary.filter(filter.copy(query = it))
            }
            TypePicker(filter.type, true) {
                diary.filter(filter.copy(type = it, group = if (it == "strength") filter.group else null))
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.weight(1f)) {
                    GroupPicker(filter.group, "Все группы мышц") { group ->
                        diary.filter(filter.copy(type = if (group == null) filter.type else "strength", group = group))
                    }
                }
                FilterChip(filter.personal, { diary.filter(filter.copy(personal = !filter.personal)) },
                    label = { Text("Только мои", style = T.small) })
            }
            if (filter != Filter()) LinkButton("Сбросить", { diary.filter(Filter()) }, true)
        }
        Feedback(diary)
        if (!catalog.picking && diary.hasDraft) {
            Text("Сохраните изменения тренировки перед правкой упражнений.", color = C.error, style = T.label)
        }
        catalog.items?.let { items ->
            val list = items.filter(filter::matches)
            if (list.isEmpty()) {
                DiaryCard {
                    Text("Ничего не найдено", style = T.section)
                    Text("Измените запрос или создайте упражнение с этим названием.", style = T.body)
                }
            } else DiaryCard {
                val blocks = if (diary.pickingPlan) diary.calendar.state.collectAsStateWithLifecycle().value.form?.draft?.blocks else recording?.draft?.blocks
                val counts = blocks?.groupingBy { it.exercise.id }?.eachCount()
                list.forEachIndexed { index, item ->
                    key(item.id) {
                        val demo = if (item.isPersonal) null else demos[item.name]
                        if (index > 0) HorizontalDivider(color = C.subtle)
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val action = if (demo == null) Modifier else Modifier.clickable(onClickLabel = "Показать технику") {
                                demonstration = demo
                            }
                            Row(Modifier.weight(1f).then(action), verticalAlignment = Alignment.CenterVertically) {
                                if (demo != null) PreviewImage(demo, Modifier.padding(end = 8.dp).size(48.dp))
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                    Text(item.name, style = T.label)
                                    val info = listOfNotNull(
                                        if (item.isPersonal) "Личное" else null,
                                        when { item.isCardio -> "Кардио"; item.isBodyweight -> "Свой вес"; else -> "Силовое" },
                                        groups[item.muscleGroup],
                                        counts?.get(item.id)?.let { if (diary.pickingPlan) "В плане ×$it" else "В тренировке ×$it" },
                                    )
                                    Text(info.joinToString(" · "), style = T.small, color = C.secondary)
                                }
                            }
                            if (catalog.picking) {
                                val chosen = selected == item
                                FitlixButton(if (chosen) "Выбрано" else "+", { diary.select(item) },
                                    Modifier.semantics { contentDescription = if (chosen) "Снять выбор: ${item.name}" else "Выбрать: ${item.name}" },
                                    if (chosen) ButtonVariant.Primary else ButtonVariant.Quiet, enabled)
                            } else {
                                Column(horizontalAlignment = Alignment.End) {
                                    TextButton({ diary.openHistory(item.id) }, enabled = enabled,
                                        modifier = Modifier.semantics { contentDescription = "История: ${item.name}" }) {
                                        Text("История", style = T.label)
                                    }
                                    if (item.isPersonal) TextButton({
                                        diary.edit(ExerciseForm(item, item.name, item.isCardio, item.muscleGroup))
                                    }, enabled = enabled && !diary.hasDraft) {
                                        Text("Изменить", style = T.label)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }
    demonstration?.let { DemoDialog(it) { demonstration = null } }
}

@Composable
private fun TypePicker(type: String?, all: Boolean, choose: (String?) -> Unit) {
    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        val options = if (all) listOf(null, "strength", "cardio") else listOf("strength", "cardio")
        for (option in options) {
            val label = when (option) { "strength" -> "Силовые"; "cardio" -> "Кардио"; else -> "Все" }
            TextButton(
                onClick = { choose(option) },
                modifier = Modifier.weight(1f).background(if (option == type) C.action else C.soft, S.field)
                    .semantics { selected = option == type },
                contentPadding = PaddingValues(2.dp),
            ) { Text(label, style = T.label, color = if (option == type) C.onAction else C.ink) }
        }
    }
}

@Composable
private fun GroupPicker(group: String?, title: String, choose: (String?) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        LinkButton(groups[group] ?: title, { open = true }, true)
        DropdownMenu(open, { open = false }) {
            DropdownMenuItem(text = { Text(title) }, onClick = { open = false; choose(null) })
            for ((id, name) in groups) {
                DropdownMenuItem(text = { Text(name) }, onClick = { open = false; choose(id) })
            }
        }
    }
}

@Composable
private fun ExerciseEditor(diary: Diary, form: ExerciseForm) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val picking = ui.catalog.picking
    val creating = form.original == null
    val enabled = !ui.loading
    var confirm by remember { mutableStateOf(false) }
    DiaryPage(bottom = {
        val label = when {
            !enabled -> "Сохраняем…"
            !creating -> "Сохранить"
            picking -> "Создать и добавить"
            else -> "Создать"
        }
        FitlixButton(label, diary::save, Modifier.fillMaxWidth(), enabled = enabled && form.valid)
    }) {
        Heading(if (creating) "Новое упражнение" else "Изменить упражнение", diary::back)
        DiaryCard {
            Text("Название", style = T.label)
            DiaryInput(form.name, "Название", Modifier.fillMaxWidth(), enabled = enabled) { diary.edit(form.copy(name = it)) }
            if (form.name.isNotEmpty() && !form.validName) {
                Text("Введите название от 1 до 100 символов.", style = T.small, color = C.error)
            }
            Text("Тип упражнения", style = T.label)
            TypePicker(if (form.cardio) "cardio" else "strength", false) {
                if (enabled) diary.edit(form.copy(cardio = it == "cardio"))
            }
            if (!form.cardio) {
                Text("Основная группа мышц", style = T.label)
                GroupPicker(form.group, "Выберите группу") { if (enabled) diary.edit(form.copy(group = it)) }
            }
            if (form.typeChanged) {
                Text(if (form.cardio) "В текущей тренировке исчезнут подходы этого упражнения. Группа мышц будет сброшена."
                    else "В текущей тренировке исчезнут время, дистанция и отметки этого упражнения.",
                    style = T.label, color = C.error)
            }
            Feedback(diary)
            ui.catalog.duplicate?.let { item ->
                FitlixButton(if (picking) "Добавить «${item.name}»" else "Показать «${item.name}»", {
                    if (picking) diary.add(item) else {
                        diary.back()
                        diary.filter(Filter(query = item.name))
                    }
                }, Modifier.fillMaxWidth(), ButtonVariant.Secondary)
            }
        }
        form.original?.let { HistoryCount(diary, it.id) }
        if (!creating) FitlixButton("Архивировать", { confirm = true }, Modifier.fillMaxWidth(), ButtonVariant.Warning, enabled)
    }
    if (confirm) Confirm("Архивировать упражнение?", "«${form.original?.name}» исчезнет из каталога. Записанные результаты сохранятся.",
        "Архивировать", { confirm = false }) { confirm = false; diary.archive() }
}

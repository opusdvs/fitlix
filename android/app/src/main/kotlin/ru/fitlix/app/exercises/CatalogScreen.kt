package ru.fitlix.app.exercises

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.Diary
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.HistoryCount
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun CatalogScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val catalog = ui.catalog
    val plan = diary.pickingPlan
    val filter = catalog.filter
    val selected = catalog.selected
    val enabled = !ui.loading
    val results = remember(catalog.items, filter) { catalog.items?.filter(filter::matches) }
    val blocks = when {
        plan -> diary.calendar.state.collectAsStateWithLifecycle().value.form?.draft?.blocks
        catalog.picking -> ui.recorder?.state?.collectAsStateWithLifecycle()?.value?.draft?.blocks
        else -> null
    }
    val counts = remember(blocks) { blocks?.groupingBy { it.exercise.id }?.eachCount().orEmpty() }
    val demos = rememberDemos()
    var demonstration by remember { mutableStateOf<Pair<String, Demo>?>(null) }
    val create: @Composable () -> Unit = {
        FitlixButton("Создать упражнение", {
            diary.edit(ExerciseForm(null, filter.query, filter.type == "cardio", filter.group))
        }, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
    }
    val picker: @Composable ColumnScope.() -> Unit = {
        if (selected == null && !plan) create()
        else FitlixButton(if (plan) "Добавить в план" else "Добавить в тренировку",
            { selected?.let(diary::add) }, Modifier.fillMaxWidth(), enabled = enabled && selected != null)
    }
    DiaryPage(bottom = if (catalog.picking && results != null) picker else null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            DiaryHeader(profile, initial, enabled)
            Heading("Упражнения", diary::back)
        }
        if (catalog.items?.isEmpty() != true) {
            if (plan) DiaryCard { CatalogFilters(filter, diary::filter) }
            else CatalogFilters(filter, diary::filter)
        }
        if (catalog.form == null) when {
            ui.loading && results == null -> LoadingCard()
            ui.error != null && results == null && ui.canRetry -> LoadError("Не удалось загрузить упражнения", diary::retry)
            else -> Feedback(diary)
        }
        if (results == null) return@DiaryPage
        if (!catalog.picking) {
            if (diary.hasDraft) Text("Сохраните изменения тренировки перед правкой упражнений.", color = C.error, style = T.label)
            create()
        }
        if (results.isEmpty()) {
            val empty = catalog.items?.isEmpty() == true
            DiaryCard(inset = 20.dp) {
                Text(if (empty) "Каталог пока пуст" else "Ничего не найдено", style = T.section)
                Text(when {
                    empty -> "Здесь появятся силовые и кардиоупражнения для ваших тренировок."
                    plan -> "Измените запрос или сбросьте фильтры."
                    else -> "Измените запрос, сбросьте фильтры или создайте своё упражнение."
                }, style = T.body, color = C.secondary)
            }
        }
        for (cardio in listOf(false, true)) {
            val items = results.filter { it.isCardio == cardio }
            if (items.isEmpty()) continue
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (!plan) Text(if (cardio) "Кардио" else "Силовые", style = T.section, modifier = Modifier.semantics { heading() })
                BoxWithConstraints(Modifier.fillMaxWidth().background(C.surface, S.card).border(1.dp, C.subtle, S.card)) {
                    val compact = maxWidth < 358.dp
                    Column(Modifier.padding(horizontal = 17.dp, vertical = 5.dp)) {
                        items.forEachIndexed { index, item ->
                            key(item.id) {
                                if (index > 0) HorizontalDivider(color = C.subtle)
                                val demo = if (item.isPersonal) null else demos[item.name]
                                CatalogItem(diary, item, catalog, counts[item.id], compact, demo, enabled) {
                                    if (demo != null) demonstration = item.name to demo
                                }
                            }
                        }
                    }
                }
            }
        }
        if (!catalog.picking) FitlixButton(
            if (ui.running) "Вернуться к тренировке" else "Начать тренировку",
            { diary.start() }, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled,
        )
    }
    catalog.form?.let { ExerciseEditor(diary, it) }
    demonstration?.let { (name, demo) -> DemoDialog(name, demo) { demonstration = null } }
}

@Composable
private fun CatalogItem(
    diary: Diary, item: Exercise, catalog: Catalog, count: Int?, compact: Boolean,
    demo: Demo?, enabled: Boolean, show: () -> Unit,
) {
    val chosen = catalog.selected == item
    val choice = Modifier.heightIn(min = 44.dp).clickable(enabled = enabled, role = Role.Button) { diary.select(item) }
        .semantics {
            contentDescription = if (chosen) "Снять выбор: ${item.name}" else "Выбрать: ${item.name}"
            selected = chosen
        }
    val plan = diary.pickingPlan
    Row(if (plan) choice.padding(vertical = 12.dp) else Modifier,
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(if (compact) 8.dp else 12.dp)) {
        if (plan) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(item.name, style = T.button)
                ExerciseGroup(item)
                if (item.isPersonal) FitlixBadge("Личное")
                if (count != null) Text("В плане ×$count", style = T.small, color = C.secondary)
            }
        } else {
            ExerciseRow(item, demo, compact, Modifier.weight(1f), count = count, show = show)
        }
        if (catalog.picking) {
            Box(if (plan) Modifier else choice, contentAlignment = Alignment.Center) {
                if (chosen) FitlixBadge("Выбрано", tone = BadgeTone.Success)
                else Box(Modifier.size(44.dp).background(C.soft, S.field), contentAlignment = Alignment.Center) {
                    RhythmIcon(R.drawable.plus)
                }
            }
        } else {
            Box(Modifier.heightIn(min = 44.dp).clickable(enabled = enabled) { diary.openHistory(item.id) }
                .semantics { contentDescription = "История: ${item.name}" }, contentAlignment = Alignment.Center) {
                Text("История", style = T.label, color = C.ink)
            }
            if (item.isPersonal) IconButton(
                { diary.edit(ExerciseForm(item, item.name, item.isCardio, item.muscleGroup)) },
                enabled = enabled && !diary.hasDraft, modifier = Modifier.size(44.dp).background(C.tint, S.control),
            ) {
                Icon(painterResource(R.drawable.pencil), "Изменить упражнение «${item.name}»", tint = C.ink)
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ExerciseEditor(diary: Diary, form: ExerciseForm) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val picking = ui.catalog.picking
    val creating = form.original == null
    val enabled = !ui.loading
    var confirm by remember { mutableStateOf(false) }
    DiaryDialog(if (creating) "Личное упражнение" else "Изменить упражнение", diary::back, inset = 20.dp, gap = 12.dp) {
        FieldGroup("Название") {
            DiaryInput(form.name, "Название", Modifier.fillMaxWidth(), enabled = enabled) { diary.edit(form.copy(name = it)) }
            if (form.name.isNotEmpty() && !form.validName) {
                Text("Введите название от 1 до 100 символов.", style = T.small, color = C.error)
            }
        }
        FieldGroup("Тип упражнения") {
            FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                for (cardio in listOf(false, true)) {
                    val checked = form.cardio == cardio
                    Row(Modifier.heightIn(min = 44.dp).selectable(checked, enabled = enabled, role = Role.RadioButton) {
                        diary.edit(form.copy(cardio = cardio, group = if (cardio) null else form.group))
                    }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        RadioButton(checked, onClick = null, modifier = Modifier.size(20.dp), enabled = enabled)
                        Text(if (cardio) "Кардио" else "Силовое", style = T.label)
                    }
                }
            }
        }
        if (!form.cardio) FieldGroup("Группа мышц") {
            GroupPicker(form.group, "Выберите группу", enabled = enabled) { diary.edit(form.copy(group = it)) }
        }
        if (form.typeChanged) {
            Text(if (form.cardio) "При сохранении будут удалены все подходы этого упражнения в текущей тренировке. Отменить удаление нельзя."
                else "При сохранении будут удалены время, дистанция и отметки выполнения этого упражнения в текущей тренировке. Отменить удаление нельзя.",
                style = T.label, color = C.error)
        }
        form.original?.let { DiaryCard { HistoryCount(diary, it.id) } }
        Feedback(diary)
        val duplicate = ui.catalog.duplicate
        if (duplicate != null) {
            FitlixButton(if (picking) "Добавить «${duplicate.name}»" else "Показать в каталоге", {
                if (picking) diary.add(duplicate) else {
                    diary.back()
                    diary.filter(Filter(query = duplicate.name))
                }
            }, Modifier.fillMaxWidth())
        } else {
            val label = when {
                !enabled -> "Сохраняем…"
                !creating -> "Сохранить"
                picking -> "Создать и добавить"
                else -> "Создать"
            }
            FitlixButton(label, diary::save, Modifier.fillMaxWidth(), enabled = enabled && form.valid)
        }
        if (!creating) TextButton({ confirm = true }, Modifier.fillMaxWidth(), enabled = enabled) {
            Text("Архивировать", color = C.error, style = T.label)
        }
        FitlixButton("Отмена", diary::back, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
    }
    if (confirm) Confirm("Архивировать упражнение?", "«${form.original?.name}» исчезнет из каталога. Записанные результаты сохранятся.",
        "Архивировать", { confirm = false }) { confirm = false; diary.archive() }
}

package ru.fitlix.app.exercises

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.Diary
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.workouts.HistoryCount
import ru.fitlix.app.workouts.ReplacementDialog
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun CatalogHeading(enabled: Boolean, create: (() -> Unit)?) {
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val compact = maxWidth < 344.dp
        val showIcon = maxWidth >= 320.dp
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween,
            itemVerticalAlignment = Alignment.CenterVertically) {
            Text("Упражнения", Modifier.semantics { heading() }, style = if (compact) T.section else T.title)
            if (create != null) {
                TextButton(create, enabled = enabled, contentPadding = PaddingValues(4.dp)) {
                    if (showIcon) RhythmIcon(R.drawable.plus, Modifier.size(18.dp))
                    Text("Создать упражнение", style = T.small, color = if (enabled) C.ink else C.secondary)
                }
            }
        }
    }
}

@Composable
internal fun CatalogScreen(diary: Diary, profile: () -> Unit, initial: String) {
    val ui by diary.state.collectAsStateWithLifecycle()
    val catalog = ui.catalog
    val plan = diary.pickingPlan
    val filter = catalog.filter
    val selected = catalog.selected
    val enabled = !ui.loading
    val replacing = catalog.replacement != null
    val choice = selected.singleOrNull()
    val draft = when {
        plan -> diary.calendar.state.collectAsStateWithLifecycle().value.form?.draft
        catalog.picking -> ui.recorder?.state?.collectAsStateWithLifecycle()?.value?.draft
        else -> null
    }
    val blocks = draft?.blocks
    val current = catalog.replacement?.let { replacement ->
        blocks?.withIndex()?.find { it.value.id == replacement.blockId }
    }
    val results = remember(catalog.items, filter, current?.value?.exercise?.id) {
        catalog.items?.filter { it.id != current?.value?.exercise?.id && filter.matches(it) }
    }
    val counts = remember(blocks) { blocks?.groupingBy { it.exercise.id }?.eachCount().orEmpty() }
    val demos = rememberDemos()
    var demonstration by remember { mutableStateOf<Pair<String, Demo>?>(null) }
    fun create() {
        diary.edit(ExerciseForm(null, filter.query, filter.type == "cardio", filter.group))
    }
    val picker: @Composable ColumnScope.() -> Unit = {
        if (replacing) {
            Text("НОВОЕ УПРАЖНЕНИЕ", style = T.meta, color = C.secondary)
            Text(choice?.name ?: "Выберите из каталога", style = T.button, maxLines = 2, overflow = TextOverflow.Ellipsis)
            FitlixButton(if (current?.value?.hasInput == true) "Продолжить" else "Заменить",
                diary::addSelected, Modifier.fillMaxWidth(), enabled = enabled && choice != null && current != null)
        } else {
            val title = draft?.name?.takeIf { it.isNotBlank() } ?: if (plan) "План тренировки" else "Новая тренировка"
            val date = draft?.date?.takeIf { it.isNotEmpty() }?.displayDate("d MMM")?.trimEnd('.')
            ExerciseSelection(selected, listOfNotNull(title, date).joinToString(" · "), plan, enabled,
                diary::select, diary::addSelected)
        }
    }
    val picking = catalog.picking && results != null
    DiaryPage(navigationBar = picking, bottom = if (picking) picker else null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            if (picking) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween) {
                    Brand()
                    FitlixButton("Закрыть", diary::back, variant = ButtonVariant.Quiet)
                }
            } else {
                DiaryHeader(profile, initial, enabled) {
                    FitlixButton("Закрыть", diary::back, variant = ButtonVariant.Quiet)
                }
            }
            if (replacing) {
                Text("Выбор замены", style = T.title)
                if (current != null) DiaryCard(hero = true, inset = 16.dp, gap = 4.dp) {
                    Text("УПРАЖНЕНИЕ ${current.index + 1} ИЗ ${blocks.orEmpty().size}", style = T.meta, color = C.highlight)
                    Text(current.value.exercise.name, style = T.section)
                }
            } else {
                CatalogHeading(enabled, if (results != null) ::create else null)
            }
        }
        if (catalog.items?.isEmpty() != true) {
            CatalogFilters(filter, results?.isEmpty() == true, diary::filter)
        }
        if (catalog.form == null) when {
            ui.loading && results == null -> LoadingCard()
            ui.error != null && results == null && ui.canRetry -> LoadError("Не удалось загрузить упражнения", diary::retry)
            else -> Feedback(diary)
        }
        if (results == null) return@DiaryPage
        if (!catalog.picking && diary.hasDraft) {
            Text("Сохраните изменения тренировки перед правкой упражнений.", color = C.error, style = T.label)
        }
        if (results.isEmpty()) {
            val empty = catalog.items?.isEmpty() == true
            val favorites = !empty && filter.copy(query = filter.query.trim()) == Filter(favoritesOnly = true)
            val (title, hint) = when {
                empty -> "Каталог пока пуст" to "Здесь появятся силовые и кардиоупражнения для ваших тренировок."
                favorites && current != null && catalog.items.orEmpty().any { it.isFavorite } ->
                    "В избранном нет других упражнений" to "Выберите замену из полного каталога."
                favorites -> "В избранном пока пусто" to
                    "Нажмите на звёздочку рядом с упражнением, чтобы добавить его в избранное."
                filter.type == "cardio" && !filter.personal && !filter.favoritesOnly && filter.query.isNotBlank() ->
                    "Ничего не найдено" to "В кардио нет упражнений по запросу «${filter.query.trim()}»."
                else -> "Ничего не найдено" to "Измените запрос или сбросьте фильтры."
            }
            DiaryCard(inset = 20.dp) {
                Text(title, Modifier.fillMaxWidth(), style = T.section, textAlign = TextAlign.Center)
                Text(hint, Modifier.fillMaxWidth(), style = T.body, color = C.secondary, textAlign = TextAlign.Center)
                if (favorites) {
                    FitlixButton("Показать все упражнения", { diary.filter(Filter()) }, Modifier.fillMaxWidth())
                } else if (!empty && filter != Filter()) {
                    FitlixButton("Сбросить фильтры", { diary.filter(Filter()) },
                        Modifier.fillMaxWidth(), ButtonVariant.Secondary)
                }
            }
        }
        if (catalog.mode == CatalogMode.Add && catalog.recent.isNotEmpty() && filter.copy(query = filter.query.trim()) == Filter()) {
            val byId = remember(results) { results.associateBy { it.id } }
            CatalogCard { compact ->
                Row(Modifier.heightIn(min = 42.dp), verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text("Недавние", style = T.section, modifier = Modifier.semantics { heading() })
                    FitlixBadge(catalog.recent.size.toString())
                }
                for (recent in catalog.recent) {
                    val item = byId[recent.exerciseId] ?: continue
                    HorizontalDivider(color = C.subtle)
                    CatalogItem(diary, item, catalog, counts[item.id], compact, demos.demoFor(item), enabled, recent.date)
                }
            }
        }
        for (cardio in listOf(false, true)) {
            val items = results.filter { it.isCardio == cardio }
            if (items.isEmpty()) continue
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (!picking) Text(if (cardio) "Кардио" else "Силовые", style = T.section, modifier = Modifier.semantics { heading() })
                CatalogCard { compact ->
                    items.forEachIndexed { index, item ->
                        key(item.id) {
                            if (index > 0) HorizontalDivider(color = C.subtle)
                            val demo = demos.demoFor(item)
                            CatalogItem(diary, item, catalog, counts[item.id], compact, demo, enabled) {
                                if (demo != null) demonstration = item.name to demo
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
    if (catalog.replacement?.confirming == true && choice != null && current != null) {
        ReplacementDialog(current.value, choice.name, diary::back, diary::confirmReplacement)
    }
    catalog.form?.let { ExerciseEditor(diary, it) }
    demonstration?.let { (name, demo) -> DemoDialog(name, demo) { demonstration = null } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ExerciseSelection(
    selected: List<Exercise>, destination: String, plan: Boolean, enabled: Boolean,
    remove: (Exercise) -> Unit, confirm: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("Выбрано ${selected.size}", style = T.button, modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
            Spacer(Modifier.weight(1f))
            Text(destination, style = T.small, color = C.secondary, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (selected.isNotEmpty() && !WindowInsets.isImeVisible) {
            Column(Modifier.heightIn(max = 132.dp).verticalScroll(rememberScrollState())) {
                selected.forEachIndexed { index, item ->
                    key(item.id) {
                        Row(Modifier.fillMaxWidth().heightIn(min = 44.dp)
                            .clickable(enabled = enabled, role = Role.Button) { remove(item) }
                            .semantics { contentDescription = "Убрать «${item.name}» из выбора" },
                            verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Box(Modifier.size(24.dp).background(C.tint, S.check), contentAlignment = Alignment.Center) {
                                Text("${index + 1}", style = T.label, color = C.ink)
                            }
                            Text(item.name, Modifier.weight(1f), style = T.label)
                            Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) {
                                Icon(painterResource(R.drawable.remove_exercise), null, Modifier.size(16.dp), tint = C.secondary)
                            }
                        }
                    }
                }
            }
        }
        FitlixButton(if (plan) "Добавить в план" else "Добавить в тренировку",
            confirm, Modifier.fillMaxWidth(), enabled = enabled && selected.isNotEmpty())
    }
}

@Composable
private fun CatalogCard(content: @Composable (compact: Boolean) -> Unit) {
    BoxWithConstraints(Modifier.fillMaxWidth().background(C.surface, S.card).border(1.dp, C.subtle, S.card)) {
        val compact = maxWidth < 358.dp
        Column(Modifier.padding(horizontal = if (compact) 9.dp else 17.dp, vertical = 5.dp)) {
            content(compact)
        }
    }
}

@Composable
private fun CatalogItem(
    diary: Diary, item: Exercise, catalog: Catalog, count: Int?, compact: Boolean,
    demo: Demo?, enabled: Boolean, recentDate: String? = null, show: () -> Unit = {},
) {
    val chosen = catalog.selected.any { it.id == item.id }
    val choice = Modifier.heightIn(min = 44.dp).clickable(enabled = enabled, role = Role.Button) { diary.select(item) }
        .semantics {
            val action = if (chosen) "Снять выбор" else "Выбрать"
            contentDescription = if (recentDate == null) "$action: ${item.name}" else "$action из недавних: ${item.name}"
            selected = chosen
        }
    val plan = diary.pickingPlan
    val row = if (chosen) Modifier.background(C.tint, S.control) else Modifier
    Row(row, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        if (recentDate != null || plan || catalog.replacement != null) {
            Row(Modifier.weight(1f).then(choice).padding(vertical = if (recentDate == null) 12.dp else 8.dp),
                verticalAlignment = Alignment.CenterVertically) {
                if (recentDate != null) {
                    val size = Modifier.size(if (compact) 40.dp else 56.dp)
                    if (demo != null) PreviewImage(demo, size)
                    else Icon(painterResource(R.drawable.no_preview), null, size.background(C.soft, S.field), tint = C.secondary)
                    Spacer(Modifier.width(8.dp))
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(item.name, style = T.button)
                    if (item.isCardio) Text("Кардио", style = T.small, color = C.secondary) else ExerciseGroup(item)
                    if (item.isPersonal) FitlixBadge("Личное")
                    if (count != null) Text(if (plan) "В плане ×$count" else "В тренировке ×$count", style = T.small, color = C.secondary)
                }
                if (recentDate != null) Text(recentDate.displayDate("d MMM").trimEnd('.'),
                    Modifier.padding(horizontal = 8.dp), style = T.meta, color = C.secondary)
                Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { CheckMark(chosen) }
            }
        } else {
            val edit = if (catalog.picking || !item.isPersonal) Modifier else
                Modifier.clickable(enabled = enabled && !diary.hasDraft, role = Role.Button) {
                    diary.edit(ExerciseForm(item, item.name, item.isCardio, item.muscleGroup))
                }
            ExerciseRow(item, demo, compact, Modifier.weight(1f).then(edit), count = count, picking = catalog.picking, show = show)
            if (catalog.picking) {
                Box(choice.size(44.dp), contentAlignment = Alignment.Center) { CheckMark(chosen) }
            } else {
                Box(Modifier.heightIn(min = 44.dp).clickable(enabled = enabled) { diary.openHistory(item.id) }
                    .semantics { contentDescription = "История: ${item.name}" }, contentAlignment = Alignment.Center) {
                    Text("История", style = T.label, color = C.ink)
                }
            }
        }
        if (recentDate == null) FavoriteStar(item, enabled) { diary.setFavorite(item.id, it) }
    }
}

@Composable
private fun FavoriteStar(item: Exercise, enabled: Boolean, change: (Boolean) -> Unit) {
    val favorite = item.isFavorite
    Box(Modifier.size(48.dp)
        .toggleable(favorite, enabled = enabled, role = Role.Checkbox, onValueChange = change)
        .semantics { contentDescription = "Избранное: ${item.name}" }, contentAlignment = Alignment.Center) {
        Icon(painterResource(if (favorite) R.drawable.favorite_filled else R.drawable.favorite), null,
            Modifier.size(40.dp).then(if (favorite) Modifier.background(C.tint, CircleShape) else Modifier).padding(8.dp),
            tint = if (favorite) C.ink else C.secondary)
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
            val label = when {
                !picking -> "Показать в каталоге"
                ui.catalog.selected.isNotEmpty() -> "Выбрать упражнение"
                else -> "Добавить «${duplicate.name}»"
            }
            FitlixButton(label, {
                if (picking) diary.chooseCreated(duplicate) else {
                    diary.back()
                    diary.filter(Filter(query = duplicate.name))
                }
            }, Modifier.fillMaxWidth())
        } else {
            val label = when {
                !enabled -> "Сохраняем…"
                !creating -> "Сохранить"
                picking && ui.catalog.selected.isNotEmpty() -> "Создать и выбрать"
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

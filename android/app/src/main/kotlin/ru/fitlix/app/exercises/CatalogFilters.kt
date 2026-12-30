package ru.fitlix.app.exercises

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun CatalogFilters(filter: Filter, noMatches: Boolean, change: (Filter) -> Unit) {
    var open by remember { mutableStateOf(false) }
    val focus = LocalFocusManager.current
    val count = filter.activeCount
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterStart) {
                DiaryInput(filter.query, "Поиск по названию", Modifier.fillMaxWidth(), hint = "Поиск",
                    contentPadding = PaddingValues(start = 40.dp, end = 44.dp, top = 8.dp, bottom = 8.dp)) {
                    change(filter.copy(query = it))
                }
                Icon(painterResource(R.drawable.search), null, Modifier.padding(start = 12.dp), tint = C.secondary)
                if (filter.query.isNotEmpty()) IconButton(
                    { change(filter.copy(query = "")) }, Modifier.align(Alignment.CenterEnd).size(44.dp),
                ) {
                    Icon(painterResource(R.drawable.remove_exercise), "Очистить поиск", Modifier.size(16.dp), tint = C.secondary)
                }
            }
            FitlixButton("Фильтры", {
                focus.clearFocus()
                open = true
            }, Modifier.sizeIn(minWidth = 124.dp, minHeight = 48.dp), if (count == 0) ButtonVariant.Quiet else ButtonVariant.SecondaryCompact,
                trailingIcon = {
                    Box(Modifier.sizeIn(minWidth = 22.dp, minHeight = 22.dp)
                        .background(if (count == 0) C.surface else C.ink, S.check), contentAlignment = Alignment.Center) {
                        Text(count.toString(), style = T.caption, color = if (count == 0) C.secondary else C.surface)
                    }
                })
        }
        TypeFilter(filter.type) { change(filter.copy(type = it, group = null)) }
        if (count > 0 || (!noMatches && filter.query.isNotEmpty())) {
            AppliedFilters(filter.applied, !noMatches, change)
        }
    }
    if (open) FilterSheet(filter, change) { open = false }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun AppliedFilters(conditions: List<AppliedCondition>, showReset: Boolean, change: (Filter) -> Unit) {
    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp), itemVerticalAlignment = Alignment.CenterVertically) {
        for (condition in conditions) {
            Row(Modifier.heightIn(min = 36.dp).clip(S.pill).background(C.tint)
                .clickable(role = Role.Button) { change(condition.remove()) }
                .clearAndSetSemantics { contentDescription = "Снять фильтр «${condition.label}»" }
                .padding(horizontal = 16.dp, vertical = 4.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(condition.label, style = T.label, color = C.ink)
                Text("×", style = T.number, color = C.ink)
            }
        }
        if (showReset) {
            Box(Modifier.weight(1f), contentAlignment = Alignment.CenterEnd) {
                TextButton({ change(Filter()) }) { Text("Сбросить", style = T.label, color = C.ink) }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FilterSheet(filter: Filter, apply: (Filter) -> Unit, close: () -> Unit) {
    var draft by remember { mutableStateOf(filter) }
    ModalBottomSheet(
        onDismissRequest = close,
        sheetState = rememberBottomSheetState(initialValue = SheetValue.Hidden,
            enabledValues = setOf(SheetValue.Hidden, SheetValue.Expanded)),
        containerColor = C.surface,
        contentColor = C.primary,
    ) {
        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween) {
                Text("Фильтры", style = T.section)
                TextButton(onClick = close) { Text("Отмена", style = T.label, color = C.ink) }
            }
            if (draft.type != "cardio") {
                Text("Группа мышц", style = T.button)
                MuscleGroups(draft.group) { group ->
                    if (group != draft.group) draft = draft.copy(type = "strength", group = group)
                }
                HorizontalDivider(color = C.subtle)
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                CatalogCheck("Только мои", draft.personal) { draft = draft.copy(personal = it) }
                CatalogCheck("Избранное", draft.favoritesOnly) { draft = draft.copy(favoritesOnly = it) }
            }
            FitlixButton("Применить", {
                apply(draft)
                close()
            }, Modifier.fillMaxWidth().padding(bottom = 16.dp))
        }
    }
}

private val groupRows = (listOf(null to "Все группы") + groups.toList()).chunked(2)

@Composable
private fun MuscleGroups(selected: String?, choose: (String?) -> Unit) {
    Column(Modifier.fillMaxWidth().selectableGroup(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        for (pair in groupRows) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                for ((key, label) in pair) {
                    val current = selected == key
                    Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(S.field)
                        .background(if (current) C.tint else C.soft)
                        .then(if (current) Modifier.border(1.dp, C.ink, S.field) else Modifier)
                        .selectable(current, role = Role.RadioButton, onClick = { choose(key) }),
                        contentAlignment = Alignment.Center) {
                        Text(label, style = T.label, color = if (current) C.ink else C.primary)
                    }
                }
            }
        }
    }
}

@Composable
private fun RowScope.CatalogCheck(label: String, checked: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.weight(1f).heightIn(min = 48.dp).toggleable(checked, role = Role.Checkbox, onValueChange = change),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { CheckMark(checked) }
        Text(label, style = T.label, color = C.ink)
    }
}

@Composable
private fun TypeFilter(type: String?, choose: (String?) -> Unit) {
    Row(Modifier.fillMaxWidth().selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        for ((key, label) in exerciseTypes) {
            val current = type == key
            Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(S.field)
                .background(if (current) C.action else C.soft)
                .selectable(current, role = Role.RadioButton, onClick = { choose(key) }),
                contentAlignment = Alignment.Center) {
                Text(label, style = T.label, color = if (current) C.onAction else C.ink)
            }
        }
    }
}

@Composable
internal fun GroupPicker(
    group: String?, title: String, modifier: Modifier = Modifier, enabled: Boolean = true, choose: (String?) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    Box(modifier) {
        Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).background(C.editable, S.field)
            .border(1.dp, C.input, S.field).clickable(enabled = enabled) { open = true }
            .semantics { contentDescription = "Группа мышц" }.padding(start = 12.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically) {
            Text(groups[group] ?: title, Modifier.weight(1f), style = T.body)
            RhythmIcon(R.drawable.chevron_right, Modifier.rotate(90f))
        }
        DropdownMenu(open, { open = false }) {
            DropdownMenuItem(text = { Text(title) }, onClick = { open = false; choose(null) })
            for ((id, name) in groups) {
                DropdownMenuItem(text = { Text(name) }, onClick = { open = false; choose(id) })
            }
        }
    }
}

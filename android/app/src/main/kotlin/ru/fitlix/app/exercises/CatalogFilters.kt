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
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.*
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun CatalogFilters(filter: Filter, change: (Filter) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Box(contentAlignment = Alignment.CenterStart) {
            DiaryInput(filter.query, "Поиск по названию", Modifier.fillMaxWidth(), hint = "Поиск по названию",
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
        val pickType: (String?) -> Unit = { change(filter.copy(type = it, group = null)) }
        val pickGroup: (String?) -> Unit = { change(filter.copy(type = "strength", group = it)) }
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            // Mobile web wraps the 216 px switch and the 128 px select when they no longer fit.
            if (filter.type != "cardio" && maxWidth >= 352.dp * LocalDensity.current.fontScale) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    TypeFilter(filter.type, Modifier.weight(1.67f), pickType)
                    GroupPicker(filter.group, "Все группы", Modifier.weight(1f), choose = pickGroup)
                }
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    TypeFilter(filter.type, Modifier.fillMaxWidth(), pickType)
                    if (filter.type != "cardio") GroupPicker(filter.group, "Все группы", choose = pickGroup)
                }
            }
        }
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            CatalogCheck("Только мои", filter.personal) { change(filter.copy(personal = it)) }
            CatalogCheck("Избранное", filter.favoritesOnly) { change(filter.copy(favoritesOnly = it)) }
            if (filter != Filter()) FitlixButton("Сбросить", { change(Filter()) },
                Modifier.height(48.dp), ButtonVariant.Secondary)
        }
    }
}

@Composable
private fun CatalogCheck(label: String, checked: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.heightIn(min = 48.dp).toggleable(checked, role = Role.Checkbox, onValueChange = change),
        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(Modifier.size(44.dp), contentAlignment = Alignment.Center) { CheckMark(checked) }
        Text(label, style = T.label, color = C.ink)
    }
}

@Composable
private fun TypeFilter(type: String?, modifier: Modifier, choose: (String?) -> Unit) {
    Row(modifier.background(C.soft, S.control).padding(2.dp).selectableGroup()) {
        for ((key, label) in listOf(null to "Все", "strength" to "Силовые", "cardio" to "Кардио")) {
            val current = type == key
            Box(Modifier.weight(1f).heightIn(min = 44.dp).clip(S.control)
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

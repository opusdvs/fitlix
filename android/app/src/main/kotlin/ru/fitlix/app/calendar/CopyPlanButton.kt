package ru.fitlix.app.calendar

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.home.Diary
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import java.time.LocalDate
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun CopyPlanButton(
    diary: Diary, id: String, version: Int, name: String, date: LocalDate, planned: Boolean, enabled: Boolean,
) {
    var open by remember(id, version) { mutableStateOf(false) }
    FitlixButton("Копировать на дату", { open = true }, Modifier.fillMaxWidth(), ButtonVariant.Secondary, enabled)
    if (!open) return

    val today = calendarToday()
    var choice by remember { mutableStateOf(today) }
    val target = maxOf(choice, today)
    val source = if (planned) "план на" else "тренировка за"
    DiaryDialog("Дата копии", { open = false }, inset = 16.dp, gap = 12.dp) {
        Text("«${name.ifBlank { "Без названия" }}» · $source ${date.toString().displayDate()}",
            style = T.small, color = C.secondary)
        MonthGrid(target, today, enabled, select = { choice = it },
            stepMonth = { choice = maxOf(today, target.plusMonths(it.toLong())) }, earliest = today)
        Text(target.toString().displayDate("d MMMM, EEEE"), style = T.button)
        Text(if (planned) "В копии сохранятся упражнения и цели."
            else "Скопируются упражнения и подходы без результатов.", style = T.small, color = C.secondary)
        FitlixButton("Редактировать копию", {
            open = false
            diary.copyPlan(id, version, date, target)
        }, Modifier.fillMaxWidth(), enabled = enabled)
        FitlixButton("Отмена", { open = false }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

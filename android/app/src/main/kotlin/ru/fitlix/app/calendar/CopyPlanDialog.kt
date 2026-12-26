package ru.fitlix.app.calendar

import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.home.Diary
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import java.time.LocalDate
import java.time.YearMonth
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

internal data class CopyChoice(
    val id: String, val version: Int, val name: String, val date: LocalDate, val planned: Boolean,
    val target: LocalDate = LocalDate.now(), private val preferredDay: Int = target.dayOfMonth,
) {
    fun select(day: LocalDate) = copy(target = day, preferredDay = day.dayOfMonth)

    fun stepMonth(delta: Int, today: LocalDate): CopyChoice {
        val month = YearMonth.from(target).plusMonths(delta.toLong())
        val day = month.atDay(minOf(preferredDay, month.lengthOfMonth()))
        return if (day < today) select(today) else copy(target = day)
    }
}

@Composable
internal fun CopyPlanDialog(diary: Diary, choice: CopyChoice) {
    val today = calendarToday()
    val current = if (choice.target < today) choice.select(today) else choice
    val source = if (choice.planned) "план на" else "тренировка за"
    val dismiss = { diary.chooseCopy(null) }
    DiaryDialog("Дата копии", dismiss, inset = 16.dp, gap = 12.dp) {
        Text("«${choice.name.ifBlank { "Без названия" }}» · $source ${choice.date.toString().displayDate()}",
            style = T.small, color = C.secondary)
        MonthGrid(current.target, today, enabled = true, select = { diary.chooseCopy(current.select(it)) },
            stepMonth = { diary.chooseCopy(current.stepMonth(it, today)) }, earliest = today)
        Text(current.target.toString().displayDate("d MMMM, EEEE"), style = T.button)
        Text(if (choice.planned) "В копии сохранятся упражнения и цели."
            else "Скопируются упражнения и подходы без результатов.", style = T.small, color = C.secondary)
        FitlixButton("Редактировать копию", { diary.copyPlan(current) }, Modifier.fillMaxWidth())
        FitlixButton("Отмена", dismiss, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

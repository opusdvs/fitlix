package ru.fitlix.app.workouts

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.ui.components.DiaryInput
import ru.fitlix.app.ui.components.FieldGroup
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun WorkoutFields(
    draft: Draft,
    enabled: Boolean,
    chooseDate: () -> Unit,
    change: (Draft.() -> Draft) -> Unit,
    onBlur: () -> Unit = {},
    dateLabel: String = "Дата",
    dateHint: @Composable () -> Unit = {},
    editingRecord: Boolean = false,
    action: @Composable () -> Unit = {},
) {
    DiaryCard {
        val nameLabel = if (editingRecord) "Название" else "Название тренировки"
        FieldGroup(nameLabel) {
            DiaryInput(draft.name, nameLabel, Modifier.fillMaxWidth(), hint = if (editingRecord) "" else "Например, грудь и кардио",
                enabled = enabled, invalid = !draft.validName, focus = { if (!it) onBlur() }) { change { copy(name = it) } }
            if (!draft.validName) Text("Одна строка, не больше 100 символов.", style = T.label, color = C.error)
        }
        FieldGroup(dateLabel) {
            Text(draft.date.displayDate("d MMMM yyyy"), Modifier.fillMaxWidth().border(1.dp, C.input, S.field)
                .clickable(enabled = enabled, onClick = chooseDate).padding(12.dp), style = T.body)
            dateHint()
        }
        FieldGroup("Заметки") {
            DiaryInput(draft.notes, "Заметки", Modifier.fillMaxWidth(), hint = if (editingRecord) "" else "По желанию", enabled = enabled,
                invalid = !draft.validNotes, multiline = true, focus = { if (!it) onBlur() }) { change { copy(notes = it) } }
            if (!draft.validNotes) Text("Проверьте заметки. Максимум 2000 символов.", style = T.label, color = C.error)
        }
        action()
    }
}

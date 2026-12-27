package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ReplacementDialog(block: EditableBlock, replacement: String, cancel: () -> Unit, confirm: () -> Unit) {
    DiaryDialog("Заменить упражнение?", cancel) {
        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("СЕЙЧАС", style = T.meta, color = C.secondary)
            Text(block.exercise.name, style = T.button)
            Text("ЗАМЕНА", style = T.meta, color = C.secondary)
            Text(replacement, style = T.button, color = C.ink)
        }
        Column(Modifier.fillMaxWidth().background(C.errorBackground, S.control).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (block.cardio) "Результат кардио будет удалён" else "Результаты подходов будут удалены",
                style = T.button, color = C.error)
            block.lines.filter { it.hasInput }.forEach { Text(it.describe(block.cardio), style = T.label) }
        }
        Text("Результаты не перенесутся. Остальные упражнения останутся на месте.", style = T.body, color = C.secondary)
        FitlixButton(if (block.cardio) "Заменить и удалить результат" else "Заменить и удалить подходы",
            confirm, Modifier.fillMaxWidth(), ButtonVariant.Danger)
        FitlixButton("Отмена", cancel, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
    }
}

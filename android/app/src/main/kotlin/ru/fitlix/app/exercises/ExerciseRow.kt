package ru.fitlix.app.exercises

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.ui.components.BadgeTone
import ru.fitlix.app.ui.components.FitlixBadge
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

private fun Exercise.showBadge(workout: Boolean) = workout && (isCardio || isBodyweight)

@Composable
internal fun ExerciseRow(
    item: Exercise, demo: Demo?, compact: Boolean, modifier: Modifier = Modifier,
    count: Int? = null, picking: Boolean = false, show: () -> Unit,
) {
    val size = if (compact) 40.dp else 56.dp
    val gap = if (compact) 8.dp else 12.dp
    val action = if (demo == null) Modifier else Modifier.clickable(role = Role.Button, onClick = show)
    Row(modifier.then(action).padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(gap)) {
        Box {
            if (demo != null) PreviewImage(demo, Modifier.size(size))
            else Icon(painterResource(R.drawable.no_preview), null, Modifier.size(size).background(C.soft, S.field), tint = C.secondary)
            if (demo != null || (item.isPersonal && !picking)) {
                Icon(painterResource(if (demo != null) R.drawable.play_technique else R.drawable.pencil),
                    if (demo != null) "Показать технику упражнения «${item.name}»" else "Изменить упражнение «${item.name}»",
                    Modifier.align(Alignment.BottomEnd).offset(4.dp, 4.dp).size(24.dp)
                        .background(C.surface, CircleShape).padding(2.dp).background(C.tint, CircleShape).padding(2.dp),
                    tint = C.ink)
            }
        }
        ExerciseLabel(item, Modifier.weight(1f), workout = false, completed = false, count = count, picking = picking)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ExerciseLabel(
    item: Exercise, modifier: Modifier, workout: Boolean, completed: Boolean,
    count: Int? = null, picking: Boolean = false,
) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(2.dp)) {
        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(item.name, style = T.button, modifier = Modifier.align(Alignment.CenterVertically))
            if (item.showBadge(workout)) when {
                item.isBodyweight -> FitlixBadge("Свой вес", tone = BadgeTone.Success)
                completed -> FitlixBadge("Готово", tone = BadgeTone.Success)
                else -> FitlixBadge("Кардио")
            }
        }
        if (picking && item.isCardio) Text("Кардио", style = T.small, color = C.secondary)
        if (count != null) Text("В тренировке ×$count", style = T.small, color = C.secondary)
        if (item.isPersonal) FitlixBadge("Личное")
        ExerciseGroup(item, showBodyweight = !workout)
    }
}

@Composable
internal fun ExerciseGroup(item: Exercise, showBodyweight: Boolean = true) {
    val group = groups[item.muscleGroup] ?: return
    val label = if (showBodyweight && item.isBodyweight) "Свой вес · $group" else group
    Text(label, color = C.secondary, style = T.small)
}

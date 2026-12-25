package ru.fitlix.app.calendar

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import ru.fitlix.app.R
import ru.fitlix.app.exercises.Demo
import ru.fitlix.app.exercises.DemoDialog
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.exercises.PlanExerciseIcon
import ru.fitlix.app.home.cardioText
import ru.fitlix.app.home.count
import ru.fitlix.app.ui.components.FitlixBadge
import ru.fitlix.app.workouts.Cardio
import ru.fitlix.app.workouts.Lift
import ru.fitlix.app.workouts.formatAmount
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

internal fun planGoal(cardio: Cardio?, sets: List<Lift>, extraWeight: Boolean): String {
    if (cardio != null) return cardioText(cardio.durationMinutes, cardio.distanceMeters)
    if (sets.isEmpty()) return ""
    if (sets.size > 1) return count(sets.size, "подход", "подхода", "подходов")
    val set = sets.single()
    return listOfNotNull(
        set.weightGrams?.let { (if (extraWeight) "+" else "") + formatAmount(it) + " кг" },
        set.reps?.let { count(it, "повторение", "повторения", "повторений") },
    ).joinToString(" · ")
}

@Composable
internal fun PlanTechnique(
    item: Exercise, demo: Demo?, modifier: Modifier, editing: Boolean = false, goal: () -> String,
) {
    var open by remember(item.id) { mutableStateOf(false) }
    val action = if (demo == null) Modifier else Modifier.clickable(role = Role.Button) { open = true }
    val play = "Показать технику упражнения «${item.name}»"
    val category = when {
        item.isCardio -> "Кардио"
        item.isBodyweight -> "Свой вес"
        else -> "Силовое"
    }
    Row(modifier.then(action), verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(if (editing) 8.dp else 12.dp)) {
        Box {
            PlanExerciseIcon(demo, Modifier.size(if (editing) 48.dp else 56.dp))
            if (editing && demo != null) Icon(painterResource(R.drawable.play_technique), play,
                Modifier.align(Alignment.BottomEnd).offset(4.dp, 4.dp).size(22.dp)
                    .background(C.tint, CircleShape), tint = C.action)
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(item.name, style = if (editing) T.section else T.button)
            if (editing) FitlixBadge(category)
        }
        if (!editing && demo != null) Icon(painterResource(R.drawable.play_technique), play,
            Modifier.size(44.dp).background(C.tint, CircleShape).padding(10.dp), tint = C.action)
    }
    if (open && demo != null) DemoDialog(item.name, demo, goal(), category) { open = false }
}

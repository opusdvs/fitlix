package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import ru.fitlix.app.*
import ru.fitlix.app.R
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ResultTitle(name: String, badge: String, onHistory: (() -> Unit)? = null) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val action = if (onHistory == null) Modifier else Modifier.clickable(
            onClickLabel = "Открыть историю упражнения", onClick = onHistory,
        )
        Row(Modifier.weight(1f).then(action), verticalAlignment = Alignment.CenterVertically) {
            Text(name, Modifier.weight(1f, fill = false), style = T.section)
            if (onHistory != null) RhythmIcon(R.drawable.chevron_right, Modifier.size(16.dp))
        }
        FitlixBadge(badge)
    }
}

internal fun resultKind(cardio: Boolean, bodyweight: Boolean) = when {
    cardio -> "Кардио"
    bodyweight -> "Свой вес"
    else -> "Силовое"
}

@Composable
internal fun ResultMetrics(result: BlockResult, bodyweight: Boolean, records: ExerciseRecords? = null) {
    val cardio = result.cardio
    if (cardio != null) {
        cardio.durationMinutes?.let { Metric("Длительность", count(it, "минута", "минуты", "минут")) }
        cardio.distanceMeters?.let { Metric("Дистанция", formatAmount(it) + " км") }
    } else {
        SetRow("Подход", if (bodyweight) "Доп. вес, кг" else "Вес, кг", "Повторы", heading = true)
        HorizontalDivider(color = C.subtle)
        result.sets.forEach { set ->
            SetRow(set.number.toString(), formatAmount(set.weightGrams).ifEmpty { "—" }, set.reps.toString(),
                description = "Подход ${set.number}, ${set.display(bodyweight, units = true)}")
            RecordMarks(records, result.position, set.number)
        }
    }
}

@Composable
private fun Metric(label: String, value: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, Modifier.weight(1f), style = T.label)
        Text(value, style = T.label, color = C.secondary)
    }
}

@Composable
private fun SetRow(number: String, weight: String, reps: String, heading: Boolean = false, description: String? = null) {
    val row = if (description == null) Modifier else Modifier.clearAndSetSemantics { contentDescription = description }
    Row(row.heightIn(min = if (heading) 20.dp else 28.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(number, Modifier.width(60.dp), style = if (heading) T.caption else T.label, color = C.secondary)
        listOf(weight, reps).forEach {
            Text(it, Modifier.weight(1f), style = if (heading) T.caption else T.button,
                color = if (heading) C.secondary else C.primary, textAlign = TextAlign.End)
        }
    }
}

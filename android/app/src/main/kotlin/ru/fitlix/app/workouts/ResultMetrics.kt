package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.text.style.TextAlign
import ru.fitlix.app.*
import ru.fitlix.app.home.*
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ResultTitle(name: String, badge: String, modifier: Modifier = Modifier) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(name, Modifier.weight(1f).then(modifier), style = T.section)
        FitlixBadge(badge)
    }
}

internal fun resultKind(cardio: Boolean, bodyweight: Boolean) = when {
    cardio -> "Кардио"
    bodyweight -> "Свой вес"
    else -> "Силовое"
}

@Composable
internal fun ResultMetrics(result: BlockResult, bodyweight: Boolean) {
    val cardio = result.cardio
    if (cardio != null) {
        cardio.durationMinutes?.let { Metric("Длительность", count(it, "минута", "минуты", "минут")) }
        cardio.distanceMeters?.let { Metric("Дистанция", formatAmount(it) + " км") }
    } else {
        SetRow("Подход", if (bodyweight) "+ кг" else "Вес, кг", "Повторы", heading = true)
        HorizontalDivider(color = C.subtle)
        result.sets.forEach { set ->
            SetRow(set.number.toString(), formatAmount(set.weightGrams).ifEmpty { "—" }, set.reps.toString())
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
private fun SetRow(number: String, weight: String, reps: String, heading: Boolean = false) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(number, Modifier.weight(.72f), style = if (heading) T.caption else T.label, color = C.secondary)
        listOf(weight, reps).forEach {
            Text(it, Modifier.weight(1f), style = if (heading) T.caption else T.number,
                color = if (heading) C.secondary else C.primary, textAlign = TextAlign.End)
        }
    }
}

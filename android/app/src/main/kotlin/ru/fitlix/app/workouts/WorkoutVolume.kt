package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.home.cardioText
import ru.fitlix.app.home.count
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.home.plural
import java.text.NumberFormat
import java.util.Locale
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

private fun kilograms(grams: String): String {
    val number = NumberFormat.getNumberInstance(Locale.forLanguageTag("ru-RU"))
    return number.format(grams.toBigDecimal().movePointLeft(3)) + " кг"
}

internal fun VolumeComparison.volumeChange(): MetricChange? = when {
    deltaGrams == null -> null
    deltaGrams == "0" -> unchanged
    else -> signedChange(kilograms(deltaGrams.removePrefix("-")), increase = !deltaGrams.startsWith("-"))
}

@Composable
private fun changeBackground(direction: ChangeDirection, hero: Boolean) = when (direction) {
    ChangeDirection.Increase -> if (hero) C.highlight else C.successBackground
    ChangeDirection.Decrease -> C.errorBackground
    ChangeDirection.Neutral -> C.soft
}

private fun WorkoutVolume.countLabel(summary: Summary): String {
    if (completedSets == 0) return "Объём считаем по силовым подходам."
    if (countedSets == 0) {
        val reps = summary.exercises.sumOf { block -> block.sets.sumOf { it.reps.toLong() } }
        val unit = plural((reps % 100).toInt(), "повтор", "повтора", "повторов")
        return count(completedSets, "подход", "подхода", "подходов") + " · $reps $unit"
    }
    val total = completedSets + skippedSets
    val verb = plural(countedSets, "Учтён", "Учтено", "Учтено")
    val sets = if (countedSets == total) count(total, "подход", "подхода", "подходов")
        else "$countedSets из " + count(total, "подхода", "подходов", "подходов")
    return "$verb $sets"
}

private fun VolumeComparison.fullDate(current: String) =
    date.displayDate(if (date.take(4) == current.take(4)) "d MMMM" else "d MMMM yyyy")

private fun WorkoutVolume.note(current: String): String? {
    if (completedSets == 0) return null
    if (countedSets in 1 until completedSets) return "Неполный объём. Вес указан не во всех подходах."
    val previous = comparison ?: return if (grams == null) null else "Предыдущих тренировок пока нет."
    val date = previous.fullDate(current)
    return when {
        previous.completedSets == 0 -> "$date было только кардио."
        previous.grams == null -> "$date вы записали только повторы."
        previous.countedSets < previous.completedSets -> "$date вес указан не во всех подходах."
        grams == null -> "$date — ${kilograms(previous.grams)}. Сравнить объём нельзя."
        else -> null
    }
}

@Composable
private fun VolumeRow(label: String, grams: String, maximum: Double, current: Boolean) {
    val color = if (current) C.highlight else C.meta
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(label, Modifier.widthIn(min = 46.dp), style = T.small, color = if (current) C.onHero else C.meta)
        Box(Modifier.weight(1f).height(8.dp).background(C.meta.copy(alpha = .2f), S.pill)) {
            Box(Modifier.fillMaxHeight().fillMaxWidth((grams.toDouble() / maximum).toFloat()).background(color, S.pill))
        }
        Box(Modifier.widthIn(min = 110.dp), contentAlignment = Alignment.CenterEnd) {
            Text(kilograms(grams), style = if (current) T.title else T.button, color = color)
        }
    }
}

@Composable
internal fun VolumeHeader(summary: Summary, volume: WorkoutVolume, expanded: Boolean, toggle: () -> Unit) {
    val previous = volume.comparison
    val delta = previous?.volumeChange()
    HorizontalDivider(color = C.meta.copy(alpha = .25f))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Тренировочный объём", Modifier.weight(1f), style = T.button)
        if (delta != null) {
            val background = changeBackground(delta.direction, hero = true)
            val foreground = if (delta.direction == ChangeDirection.Increase) C.onHighlight else C.changeColor(delta.direction)
            Text(delta.text, Modifier.background(background, S.pill).padding(horizontal = 10.dp, vertical = 4.dp),
                style = T.label, color = foreground)
        }
    }
    if (delta != null && previous.grams != null && volume.grams != null) {
        val maximum = maxOf(1.0, volume.grams.toDouble(), previous.grams.toDouble())
        val sameDay = summary.date == previous.date
        val year = summary.date.take(4) != previous.date.take(4)
        fun label(day: String) = day.displayDate(if (year) "d MMM yyyy" else "d MMM").trimEnd('.')
        VolumeRow(if (sameDay) "Сейчас" else label(summary.date), volume.grams, maximum, true)
        VolumeRow(if (sameDay) "Ранее" else label(previous.date), previous.grams, maximum, false)
    } else if (volume.grams != null) Text(kilograms(volume.grams), style = T.title, color = C.highlight)
    else Text(if (volume.completedSets == 0) "Только кардио" else "Нет данных о весе", style = T.section)
    volume.note(summary.date)?.let { Text(it, style = T.small, color = C.meta) }
    if (summary.exercises.any { it.isBodyweight }) {
        Text("Для упражнений со своим весом учтено только отягощение.", style = T.small, color = C.meta)
    }
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(volume.countLabel(summary), Modifier.weight(1f), style = T.small, color = C.meta)
        TextButton(onClick = toggle, contentPadding = PaddingValues(0.dp)) {
            Text(if (expanded) "Скрыть расчёт" else "Как считали", style = T.label,
                color = C.highlight, textDecoration = TextDecoration.Underline)
        }
    }
}

@Composable
internal fun VolumeBreakdown(summary: Summary, volume: WorkoutVolume) {
    DiaryCard {
        Text("Расчёт объёма", style = T.section)
        summary.exercises.forEach { block ->
            val cardio = block.cardio
            if (cardio != null) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(block.name + " · " + cardioText(cardio.durationMinutes, cardio.distanceMeters),
                        Modifier.weight(1f), style = T.label, color = C.secondary)
                    Text("Не входит", style = T.label, color = C.secondary)
                }
            } else {
                Text(block.name, style = T.button, color = C.ink)
                block.sets.forEach { set ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("№ ${set.number}", style = T.label, color = C.secondary)
                        Text(set.display(bodyweight = false, units = true), Modifier.weight(1f), style = T.label)
                        val contribution = block.volumeGramsBySet[set.number]?.let(::kilograms) ?: "Вес не указан"
                        Text(contribution, style = T.button)
                    }
                }
            }
        }
        if (volume.skippedSets > 0) Text("Пропущено подходов — ${volume.skippedSets}", style = T.label, color = C.secondary)
        HorizontalDivider(color = C.subtle)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(if (volume.countedSets in 1 until volume.completedSets) "Неполный объём" else "Итого",
                Modifier.weight(1f), style = T.button)
            val total = volume.grams?.let(::kilograms) ?: if (volume.completedSets == 0) "Не рассчитывается" else "Нет данных"
            Text(total, style = T.section, color = C.ink)
        }
        val previous = volume.comparison
        val delta = previous?.volumeChange()
        if (delta != null && previous.grams != null) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(previous.fullDate(summary.date), Modifier.weight(1f), style = T.label, color = C.secondary)
                Text(kilograms(previous.grams), style = T.button, color = C.secondary)
            }
            val background = changeBackground(delta.direction, hero = false)
            val color = C.changeColor(delta.direction)
            Row(Modifier.background(background, S.field).padding(12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Text("Разница", Modifier.weight(1f), style = T.label, color = color)
                Text(delta.text, style = T.button, color = color)
            }
        }
    }
}

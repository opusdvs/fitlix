package ru.fitlix.app.workouts

import ru.fitlix.app.home.cardioText
import ru.fitlix.app.home.count
import ru.fitlix.app.home.plural
import kotlin.math.roundToInt

private val EditableBlock.completed get() = lines.isNotEmpty() && lines.all { it.done }

internal class ExerciseProgress(blocks: List<EditableBlock>) {
    val marks = blocks.map { it.completed }
    val total = marks.size
    val completed = marks.count { it }
    val percent = if (total == 0) 0 else (completed * 100.0 / total).roundToInt()
}

internal fun EditableBlock.completedResult(): String? {
    if (!completed || lines.any { !it.ready(cardio) }) return null
    if (cardio) return lines.single().cardio().let { cardioText(it.durationMinutes, it.distanceMeters) }
    val sets = lines.map { it.lift() }
    val weights = sets.mapNotNull { it.weightGrams }
    val reps = sets.sumOf { checkNotNull(it.reps).toLong() }
    return buildList {
        add(count(sets.size, "подход", "подхода", "подходов"))
        if (weights.isNotEmpty()) {
            val unweighted = exercise.isBodyweight && weights.size < sets.size
            val min = formatAmount(if (unweighted) 0 else weights.min())
            val max = formatAmount(weights.max())
            val weight = if (min == max) min else "$min–$max"
            add((if (exercise.isBodyweight) "+" else "") + "$weight кг")
        }
        add("$reps " + plural((reps % 100).toInt(), "повтор", "повтора", "повторов"))
    }.joinToString(" · ")
}

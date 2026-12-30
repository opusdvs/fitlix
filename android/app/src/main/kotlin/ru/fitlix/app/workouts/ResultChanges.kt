package ru.fitlix.app.workouts

import kotlin.math.abs
import ru.fitlix.app.home.count
import ru.fitlix.app.home.displayDate
import ru.fitlix.app.home.plural

internal enum class ChangeDirection { Increase, Decrease, Neutral }
internal data class MetricChange(val text: String, val direction: ChangeDirection = ChangeDirection.Neutral)
internal data class ComparisonRow(
    val label: String, val previous: String, val current: String, val differences: List<MetricChange>,
)

internal fun ResultSet.display(bodyweight: Boolean, units: Boolean = false): String {
    val kg = weightGrams?.let {
        (if (bodyweight) "+" else "") + formatAmount(it) + if (units) " кг" else ""
    } ?: "—"
    return "$kg × $reps"
}

private val missing = MetricChange("—")
internal val unchanged = MetricChange("Без изменений")

internal fun signedChange(amount: String, increase: Boolean) =
    if (increase) MetricChange("+$amount", ChangeDirection.Increase)
    else MetricChange("−$amount", ChangeDirection.Decrease)

private fun signed(delta: Int?, unit: String, scaled: Boolean = false): MetricChange = when (delta) {
    null -> missing
    0 -> unchanged
    else -> {
        val value = if (scaled) formatAmount(abs(delta)) else abs(delta).toString()
        signedChange("$value $unit", increase = delta > 0)
    }
}

private fun SetChange.differences(current: ResultSet) = buildList {
    if (weightGramsDelta != null && weightGramsDelta != 0) add(signed(weightGramsDelta, "кг", scaled = true))
    if (repsDelta != 0) add(signed(repsDelta, plural(abs(repsDelta), "повтор", "повтора", "повторов")))
    if (isEmpty()) add(if (previous.weightGrams == current.weightGrams) unchanged else missing)
}

internal fun ResultBlock.comparisonRows(): List<ComparisonRow> {
    val changes = comparison ?: return emptyList()
    if (cardio != null) {
        val change = changes.cardio ?: return emptyList()
        val previous = change.previous
        return buildList {
            add(ComparisonRow("Время", "${previous.durationMinutes} мин", "${cardio.durationMinutes} мин",
                listOf(signed(change.durationMinutesDelta, "мин"))))
            if (previous.distanceMeters != null || cardio.distanceMeters != null) {
                fun distance(meters: Int?) = meters?.let { formatAmount(it) + " км" } ?: "—"
                add(ComparisonRow("Дистанция", distance(previous.distanceMeters), distance(cardio.distanceMeters),
                    listOf(signed(change.distanceMetersDelta, "км", scaled = true))))
            }
        }
    }
    val byNumber = changes.sets.associateBy { it.previous.number }
    return sets.map { current ->
        val change = byNumber[current.number]
        ComparisonRow(current.number.toString(), change?.previous?.display(isBodyweight) ?: "—",
            current.display(isBodyweight), change?.differences(current) ?: listOf(missing))
    }
}

internal fun ResultBlock.distanceNote(date: String): String? {
    val earlier = comparison?.date ?: return null
    val before = comparison.cardio?.previous ?: return null
    val current = cardio ?: return null
    val missingBefore = before.distanceMeters == null
    if (missingBefore == (current.distanceMeters == null)) return null
    if (earlier == date) {
        return if (missingBefore) "В прошлой тренировке дистанция не указана."
        else "В этой тренировке дистанция не указана."
    }
    val day = if (missingBefore) earlier else date
    val label = day.displayDate(if (earlier.take(4) == date.take(4)) "d MMMM" else "d MMMM yyyy")
    return "Дистанция за $label не указана."
}

private fun minutes(n: Int) = count(n, "минуту", "минуты", "минут")
private fun direction(n: Int) = if (n > 0) "больше" else "меньше"

private fun ResultBlock.cardioExample(change: CardioChange): String? {
    val time = change.durationMinutesDelta
    val meters = change.distanceMetersDelta ?: 0
    val duration = when {
        time > 0 -> "время увеличилось на ${minutes(time)}"
        time < 0 -> "время сократилось на ${minutes(abs(time))}"
        else -> null
    }
    if (meters == 0) return duration
    val distance = if (abs(meters) < 1000) "${abs(meters)} м" else "${formatAmount(abs(meters))} км"
    if (duration != null) {
        val verb = if (meters > 0) "выросла" else "сократилась"
        return "$duration, а дистанция $verb на $distance"
    }
    val period = minutes(change.previous.durationMinutes ?: return null)
    return if (name == "Бег" && meters > 0) "за $period пробежали на $distance дальше"
    else "за $period вы преодолели на $distance ${direction(meters)}"
}

private val ordinals = listOf("первом", "втором", "третьем", "четвёртом", "пятом")

private fun setRange(first: Int, last: Int): String {
    val start = ordinals.getOrNull(first - 1)
    val end = ordinals.getOrNull(last - 1)
    val preposition = if (first == 2) "во" else "в"
    return when {
        first == last && start != null -> "$preposition $start подходе"
        first == last -> "в подходе $first"
        last == first + 1 && start != null && end != null -> "$preposition $start и $end подходах"
        else -> "в подходах $first–$last"
    }
}

private fun ResultBlock.setChange(place: String, weight: Int?, reps: Int): String {
    val n = count(abs(reps), "повтор", "повтора", "повторов")
    val repetitions = "вы сделали на $n ${direction(reps)}"
    if (weight == null) return "$place $repetitions"
    if (weight == 0) {
        val same = if (isBodyweight) "при том же дополнительном весе" else "при том же весе"
        return "$same $place $repetitions"
    }
    val label = if (isBodyweight) "дополнительный вес" else "вес"
    val verb = if (weight > 0) "вырос" else "снизился"
    val change = "$place $label $verb на ${formatAmount(abs(weight))} кг"
    if (reps == 0) return change
    val link = if ((weight > 0) == (reps > 0)) " и " else ", а "
    return change + link + repetitions
}

private fun ResultBlock.strengthExamples(sets: List<SetChange>) = buildList {
    var i = 0
    while (i < sets.size && size < 2) {
        val (previous, weight, reps) = sets[i++]
        if (reps == 0 && (weight ?: 0) == 0) continue
        var last = previous.number
        while (i < sets.size && sets[i].previous.number == last + 1 &&
            sets[i].weightGramsDelta == weight && sets[i].repsDelta == reps) {
            last++
            i++
        }
        add(setChange(setRange(previous.number, last), weight, reps))
    }
}

internal fun describeChanges(blocks: List<ResultBlock>): String? {
    if (blocks.none { it.comparison != null }) return null
    val examples = blocks.flatMap { block ->
        val changes = block.comparison ?: return@flatMap emptyList()
        val phrases = changes.cardio?.let { listOfNotNull(block.cardioExample(it)) }
            ?: block.strengthExamples(changes.sets)
        phrases.map { block to it }
    }
    val first = examples.firstOrNull() ?: return "Сопоставимые показатели не изменились."
    val other = examples.firstOrNull { (it.first.cardio == null) != (first.first.cardio == null) }
    return listOfNotNull(first, other ?: examples.getOrNull(1)).joinToString(" ") { (block, text) ->
        if (blocks.count { (it.cardio == null) == (block.cardio == null) } > 1) {
            val position = if (blocks.count { it.name == block.name } > 1) " (позиция ${block.position})" else ""
            "«${block.name}»$position — $text."
        } else text.replaceFirstChar { it.uppercase() } + "."
    }
}

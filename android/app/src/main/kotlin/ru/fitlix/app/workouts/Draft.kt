package ru.fitlix.app.workouts

import kotlinx.serialization.Serializable
import ru.fitlix.app.exercises.Exercise
import java.math.BigDecimal
import java.util.UUID

internal fun formatAmount(value: Int?): String = value?.let { formatAmount(it.toLong()) }.orEmpty()

internal fun formatAmount(value: Long): String =
    BigDecimal.valueOf(value, 3).stripTrailingZeros().toPlainString().replace('.', ',')

internal fun workoutTitle(name: String, exercises: List<String>): String {
    if (name.isNotBlank()) return name.trim()
    if (exercises.isEmpty()) return "Активная тренировка"
    val second = exercises.getOrNull(1) ?: return exercises.first()
    val label = if (second.getOrNull(1)?.isLowerCase() == true) second.replaceFirstChar { it.lowercase() } else second
    val pair = "${exercises.first()}, $label"
    return if (exercises.size > 2) "$pair и ещё ${exercises.size - 2}" else pair
}

private val decimal = Regex("[0-9]+([.,][0-9]{1,3})?")
private val whole = Regex("[0-9]+")
private fun String.amount(): Int? {
    if (!matches(decimal)) return null
    return try {
        BigDecimal(replace(',', '.')).movePointRight(3).intValueExact()
    } catch (_: ArithmeticException) {
        null
    }
}
private fun String.positive() = takeIf { matches(whole) }?.toIntOrNull()?.takeIf { it > 0 }

// Keep exact input (including incomplete decimals) separate from the last accepted numbers.
@Serializable
internal data class Line(
    val id: String = UUID.randomUUID().toString(),
    val first: String = "",
    val second: String = "",
    val done: Boolean = false,
) {
    val hasInput get() = first.isNotEmpty() || second.isNotEmpty()

    fun input(left: Boolean, text: String, cardio: Boolean = false): Line {
        val updated = if (left) copy(first = text) else copy(second = text)
        return if (left == cardio && text.isEmpty()) updated.copy(done = false) else updated
    }

    fun firstValid(cardio: Boolean) = first.isEmpty() || if (cardio) first.positive() != null else first.amount() != null
    fun secondValid(cardio: Boolean) = second.isEmpty() || if (cardio) (second.amount() ?: 0) > 0 else second.positive() != null
    fun valid(cardio: Boolean) = firstValid(cardio) && secondValid(cardio)
    fun ready(cardio: Boolean) = valid(cardio) && (if (cardio) first else second).isNotEmpty()
    fun lift() = Lift(id, first.amount(), second.positive(), done)
    fun cardio() = Cardio(first.positive(), second.amount(), done)
}

@Serializable
internal data class EditableBlock(val id: String, val exercise: Exercise, val lines: List<Line>) {
    val cardio get() = exercise.isCardio
    val hasInput get() = lines.any { it.hasInput }
    fun result() = if (cardio) Block(id, exercise, emptyList(), lines.single().cardio())
        else Block(id, exercise, lines.map { it.lift() })

    fun replace(line: Line) = copy(lines = lines.map { if (it.id == line.id) line else it })

    fun applyPrevious(lineId: String, previous: Hint): EditableBlock {
        if (previous.blockId != id) return this
        val line = lines.find { it.id == lineId } ?: return this
        val result = if (cardio) previous.cardio?.toLine(id)
            else previous.sets.find { it.id == lineId }?.toLine()
        return if (result == null) this else replace(result.copy(done = line.done))
    }

    fun copySet(lineId: String): EditableBlock {
        val index = lines.indexOfFirst { it.id == lineId }
        if (cardio || index < 0) return this
        val source = lines[index]
        val duplicate = Line(first = source.first, second = source.second)
        return copy(lines = lines.toMutableList().apply { add(index + 1, duplicate) })
    }
}

@Serializable
internal data class Draft(val name: String, val date: String, val notes: String, val blocks: List<EditableBlock>) {
    val validName get() = name.codePointCount(0, name.length) <= 100 && !name.any(Char::isISOControl)
    val validNotes get() = notes.codePointCount(0, notes.length) <= 2000 && '\u0000' !in notes
    val validDetails get() = validName && validNotes
    val validResults get() = blocks.all { block ->
        block.lines.all { it.valid(block.cardio) && (!it.done || it.ready(block.cardio)) }
    }
    val canFinish get() = validDetails && validResults && blocks.any { block -> block.lines.any { it.done } }

    fun add(exercise: Exercise) = addAll(listOf(exercise))

    fun addAll(exercises: List<Exercise>, initialSets: Int = 0) =
        copy(blocks = blocks + exercises.map { newBlock(it, initialSets) })

    fun replaceExercise(id: String, exercise: Exercise) = change(id) { block ->
        if (block.exercise.id == exercise.id) block else newBlock(exercise, 1)
    }

    private fun newBlock(exercise: Exercise, initialSets: Int): EditableBlock {
        val id = UUID.randomUUID().toString()
        val rows = if (exercise.isCardio) listOf(Line(id)) else List(initialSets) { Line() }
        return EditableBlock(id, exercise, rows)
    }

    fun change(id: String, edit: (EditableBlock) -> EditableBlock) =
        copy(blocks = blocks.map { if (it.id == id) edit(it) else it })

    fun move(id: String, delta: Int): Draft {
        val i = blocks.indexOfFirst { it.id == id }
        if (i < 0 || i + delta !in blocks.indices) return this
        return copy(blocks = blocks.toMutableList().apply { add(i + delta, removeAt(i)) })
    }
}

private fun Lift.toLine() = Line(id, formatAmount(weightGrams), reps?.toString().orEmpty(), completed)

private fun Cardio.toLine(id: String) =
    Line(id, durationMinutes?.toString().orEmpty(), formatAmount(distanceMeters), completed)

internal fun Workout.draft() = Draft(name, date, notes, exercises.map { block ->
    val lines = block.cardio?.let { listOf(it.toLine(block.id)) } ?: block.sets.map { it.toLine() }
    EditableBlock(block.id, block.exercise, lines)
})

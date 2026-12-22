package ru.fitlix.app.workouts

import ru.fitlix.app.exercises.Exercise
import java.time.LocalDate

// Completed results keep their original numbers even if some sets were skipped.
internal fun Summary.form() = Draft(name, date, notes, exercises.map { block ->
    val id = block.position.toString()
    val exercise = Exercise(block.exerciseId, block.name, if (block.cardio == null) "strength" else "cardio",
        isPersonal = false, isBodyweight = block.isBodyweight)
    val lines = block.cardio?.let {
        listOf(Line(id, it.durationMinutes.toString(), formatAmount(it.distanceMeters)))
    } ?: block.sets.map { Line(it.number.toString(), formatAmount(it.weightGrams), it.reps.toString()) }
    EditableBlock(id, exercise, lines)
})

internal val Draft.validRecord get() = validDetails && LocalDate.parse(date) <= LocalDate.now() &&
    blocks.all { block -> block.lines.all { it.ready(block.cardio) } }

internal fun Summary.edited(form: Draft) = copy(
    date = form.date, name = form.name, notes = form.notes,
    exercises = exercises.zip(form.blocks) { block, entry ->
        if (entry.cardio) block.copy(cardio = entry.lines.single().cardio())
        else block.copy(sets = block.sets.zip(entry.lines) { set, line ->
            val lift = line.lift()
            set.copy(weightGrams = lift.weightGrams, reps = requireNotNull(lift.reps))
        })
    },
)

// Catalog names and computed comparisons can change independently of this edit.
internal fun Summary.confirms(sent: Summary) =
    id == sent.id && version == sent.version + 1 && name == sent.name && notes == sent.notes && date == sent.date &&
        exercises.map { it.result() } == sent.exercises.map { it.result() }

package ru.fitlix.app.calendar

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.*
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.workouts.*
import java.time.LocalDate
import java.util.UUID

@Serializable
internal data class WorkoutPlan(
    val id: String, val version: Int, val name: String, val date: String, val notes: String,
    val exercises: List<PlanExercise>,
) {
    fun edit() = PlanForm(Draft(name, date, notes, exercises.map { it.edit() }), this)
}

@Serializable
internal data class PlanCopy(val name: String, val version: Int, val exercises: List<PlanExercise>) {
    fun onDate(choice: CopyChoice) = PlanForm(
        Draft(name, choice.target.toString(), "", exercises.map { it.edit() }), copyFrom = choice.id,
    )
}

@Serializable
internal data class PlanExercise(
    val id: String, val exerciseId: String, val name: String, val isBodyweight: Boolean,
    val sets: List<Lift> = emptyList(), val cardio: Cardio? = null, val isPersonal: Boolean = false,
) {
    val exercise get() = Exercise(exerciseId, name, if (cardio == null) "strength" else "cardio",
        isPersonal, isBodyweight = isBodyweight)

    fun edit(): EditableBlock {
        val rows = cardio?.let {
            listOf(Line(id, it.durationMinutes?.toString().orEmpty(), formatAmount(it.distanceMeters)))
        } ?: sets.map { Line(it.id, formatAmount(it.weightGrams), it.reps?.toString().orEmpty()) }
        return EditableBlock(id, exercise, rows)
    }
}

internal data class PlanForm(
    val draft: Draft,
    val original: WorkoutPlan? = null,
    val requestId: String = UUID.randomUUID().toString(),
    val copyFrom: String? = null,
) {
    fun earliestDate(today: LocalDate = LocalDate.now()): LocalDate = if (original == null) today else today.plusDays(1)

    fun canMoveTo(target: LocalDate, today: LocalDate = LocalDate.now()) =
        target >= earliestDate(today) && target.toString() != draft.date

    fun body(offset: Int) = buildJsonObject {
        if (original == null) put("requestId", requestId) else put("version", original.version)
        copyFrom?.let { put("copyFrom", it) }
        put("date", draft.date)
        put("utcOffsetMinutes", offset)
        put("name", draft.name)
        put("notes", draft.notes)
        putJsonArray("exercises") {
            draft.blocks.forEach { block ->
                addJsonObject {
                    put("id", block.id)
                    put("exerciseId", block.exercise.id)
                    if (block.cardio) putJsonObject("cardio") {
                        val goal = block.lines.single().cardio()
                        put("durationMinutes", goal.durationMinutes)
                        put("distanceMeters", goal.distanceMeters)
                    } else putJsonArray("sets") {
                        block.lines.forEach { line ->
                            val goal = line.lift()
                            addJsonObject {
                                put("id", goal.id)
                                put("weightGrams", goal.weightGrams)
                                put("reps", goal.reps)
                            }
                        }
                    }
                }
            }
        }
    }
}

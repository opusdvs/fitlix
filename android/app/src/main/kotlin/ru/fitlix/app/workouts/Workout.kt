package ru.fitlix.app.workouts

import kotlinx.serialization.Serializable
import ru.fitlix.app.exercises.Exercise

@Serializable
internal data class Workout(
    val id: String,
    val version: Int,
    val name: String,
    val date: String,
    val notes: String,
    val startedAt: String,
    val exercises: List<Block>,
    val sourcePlan: Plan? = null,
    val planGoals: List<Hint> = emptyList(),
    val previousResults: List<Hint> = emptyList(),
    val sourceWorkout: SourceWorkout? = null,
)

@Serializable internal data class SourceWorkout(val id: String, val version: Int, val date: String)
@Serializable internal data class Plan(val name: String, val date: String)

@Serializable
internal data class Hint(
    val id: String? = null,
    val blockId: String? = null,
    val date: String? = null,
    val sets: List<Lift> = emptyList(),
    val cardio: Cardio? = null,
)

@Serializable
internal data class Block(
    val id: String,
    val exercise: Exercise,
    val sets: List<Lift>,
    val cardio: Cardio? = null,
)

@Serializable
internal data class Lift(val id: String, val weightGrams: Int?, val reps: Int?, val completed: Boolean = false)

@Serializable
internal data class Cardio(val durationMinutes: Int?, val distanceMeters: Int?, val completed: Boolean = false)

@Serializable
internal data class Summary(
    val id: String, val name: String, val date: String, val notes: String,
    val exercises: List<ResultBlock>, val isFirstWorkout: Boolean,
)

@Serializable
internal data class ResultBlock(
    val name: String, val position: Int, val isBodyweight: Boolean = false,
    val sets: List<ResultSet> = emptyList(), val cardio: Cardio? = null,
)

@Serializable internal data class ResultSet(val number: Int, val weightGrams: Int?, val reps: Int)

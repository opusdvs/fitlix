package ru.fitlix.app.workouts

import kotlinx.serialization.Serializable
import ru.fitlix.app.exercises.Exercise

@Serializable
internal data class Summary(
    val id: String, val name: String, val date: String, val notes: String,
    val exercises: List<ResultBlock>, val isFirstWorkout: Boolean, val version: Int = 1,
    val startedAt: String? = null, val durationSeconds: Long? = null,
    val volume: WorkoutVolume? = null,
    val personalRecords: Map<String, ExerciseRecords> = emptyMap(),
)

@Serializable
internal data class ExerciseRecords(val reps: PersonalRecord, val weightGrams: PersonalRecord? = null)

@Serializable
internal data class PersonalRecord(val previousValue: Int, val previousDate: String, val improvement: RecordSet? = null)

@Serializable
internal data class RecordSet(val position: Int, val number: Int, val value: Int)

@Serializable
internal data class WorkoutVolume(
    val grams: String?, val countedSets: Int, val completedSets: Int, val skippedSets: Int,
    val comparison: VolumeComparison? = null,
)

@Serializable
internal data class VolumeComparison(
    val date: String, val grams: String?, val countedSets: Int, val completedSets: Int, val deltaGrams: String?,
)

@Serializable
internal data class ResultBlock(
    val name: String, val position: Int, val isBodyweight: Boolean = false,
    val sets: List<ResultSet> = emptyList(), val cardio: Cardio? = null,
    val exerciseId: String = "", val comparison: ResultComparison? = null,
    val volumeGramsBySet: Map<Int, String> = emptyMap(),
)

@Serializable internal data class ResultSet(val number: Int, val weightGrams: Int?, val reps: Int)

@Serializable
internal data class ResultComparison(
    val date: String,
    val sets: List<SetChange> = emptyList(),
    val cardio: CardioChange? = null,
)

@Serializable internal data class SetChange(val previous: ResultSet, val weightGramsDelta: Int?, val repsDelta: Int)
@Serializable internal data class CardioChange(val previous: Cardio, val durationMinutesDelta: Int, val distanceMetersDelta: Int?)

// Writable portion of an exercise result, also returned by exercise history.
@Serializable
internal data class BlockResult(
    val position: Int, val sets: List<ResultSet> = emptyList(), val cardio: Cardio? = null,
)

internal fun ResultBlock.result() = BlockResult(position, sets, cardio)

@Serializable
internal data class ExerciseHistory(
    val exercise: Exercise, val workoutCount: Int, val workouts: List<HistoryWorkout> = emptyList(),
)

@Serializable
internal data class HistoryWorkout(val id: String, val date: String, val name: String, val results: List<BlockResult>)

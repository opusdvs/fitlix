package ru.fitlix.app.home

import kotlinx.serialization.Serializable

@Serializable
internal data class Overview(
    val date: String,
    val week: Week,
    val plans: List<Entry>,
    val activeWorkout: Entry?,
    val lastCompleted: Entry?,
)

@Serializable
internal data class Week(val completedCount: Int, val plannedCount: Int, val days: List<Day>)

@Serializable
internal data class Day(val date: String, val completedCount: Int, val plannedCount: Int)

@Serializable
internal data class Entry(
    val id: String,
    val version: Int,
    val name: String,
    val exercises: List<Preview>,
    val date: String? = null,
    val startedAt: String? = null,
)

@Serializable
internal data class Preview(
    val name: String,
    val setCount: Int,
    val durationMinutes: Int? = null,
    val distanceMeters: Int? = null,
    val completedSetCount: Int? = null,
    val cardioCompleted: Boolean = false,
    val type: String? = null,
)

package ru.fitlix.app.workouts

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow

internal data class RestSettings(val seconds: Int = 60, val enabled: Boolean = false) {
    companion object {
        val durations = listOf(30, 60, 90, 120, 180, 300)
    }
}

internal data class Rest(
    val workoutId: String,
    val blockId: String,
    val setId: String,
    val duration: Int,
    val endsAt: Long,
    val pausedAt: Long? = null,
    val finished: Boolean = false,
) {
    fun remainingSeconds(now: Long) = (((endsAt - (pausedAt ?: now)).coerceAtLeast(0) + 999) / 1000).toInt()
}

internal class RestTimer(
    initial: RestSettings = RestSettings(),
    private val save: (RestSettings) -> Unit = {},
) {
    var settings = initial
        private set
    private val mutable = MutableStateFlow<Rest?>(null)
    val timer = mutable.asStateFlow()

    fun configure(next: RestSettings) {
        settings = next
        if (!next.enabled) stop()
        save(next)
    }

    fun marked(workoutId: String, blockId: String, setId: String, completed: Boolean, now: Long) {
        if (!completed) {
            val current = mutable.value
            if (current?.workoutId == workoutId && current.blockId == blockId && current.setId == setId) stop()
        } else if (settings.enabled) {
            mutable.value = Rest(workoutId, blockId, setId, settings.seconds, now + settings.seconds * 1000L)
        }
    }

    fun togglePause(now: Long) {
        val rest = mutable.value ?: return
        if (rest.finished || rest.remainingSeconds(now) == 0) return
        mutable.value = if (rest.pausedAt == null) rest.copy(pausedAt = now)
            else rest.copy(pausedAt = null, endsAt = rest.endsAt + (now - rest.pausedAt))
    }

    fun extend(now: Long) {
        val rest = mutable.value ?: return
        if (rest.finished || rest.remainingSeconds(now) == 0) return
        mutable.value = rest.copy(duration = rest.duration + 30, endsAt = rest.endsAt + 30_000)
    }

    fun finish(expected: Rest, now: Long): Boolean {
        if (expected.finished || expected.pausedAt != null || now < expected.endsAt) return false
        return mutable.compareAndSet(expected, expected.copy(finished = true))
    }

    fun stop() { mutable.value = null }
}

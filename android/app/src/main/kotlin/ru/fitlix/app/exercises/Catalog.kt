package ru.fitlix.app.exercises

internal data class ExerciseForm(
    val original: Exercise?,
    val name: String,
    val cardio: Boolean,
    val group: String?,
) {
    val typeChanged get() = original != null && original.isCardio != cardio
    val valid get() = validName && (cardio || group != null)
    val validName get() = name.normalizedName().let {
        it.codePointCount(0, it.length) in 1..100 && !name.any(Char::isISOControl)
    }
}

internal data class Catalog(
    val picking: Boolean,
    val items: List<Exercise>? = null,
    val filter: Filter = Filter(),
    val selected: List<Exercise> = emptyList(),
    val form: ExerciseForm? = null,
    val duplicate: Exercise? = null,
    val replaceId: String? = null,
    val confirmingReplacement: Boolean = false,
)

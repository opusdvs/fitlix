package ru.fitlix.app.exercises

import kotlinx.serialization.Serializable

@Serializable
internal data class ExerciseCatalog(
    val exercises: List<Exercise>,
    val recent: List<RecentExercise> = emptyList(),
)

@Serializable
internal data class RecentExercise(val exerciseId: String, val date: String)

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

internal sealed interface CatalogMode {
    data object Browse : CatalogMode
    data object Add : CatalogMode
    data class Replace(val blockId: String, val confirming: Boolean = false) : CatalogMode
}

internal data class Catalog(
    val mode: CatalogMode = CatalogMode.Browse,
    val data: ExerciseCatalog? = null,
    val filter: Filter = Filter(),
    val selected: List<Exercise> = emptyList(),
    val form: ExerciseForm? = null,
    val duplicate: Exercise? = null,
) {
    val items get() = data?.exercises
    val recent get() = data?.recent.orEmpty()
    val picking get() = mode != CatalogMode.Browse
    val replacement get() = mode as? CatalogMode.Replace
}

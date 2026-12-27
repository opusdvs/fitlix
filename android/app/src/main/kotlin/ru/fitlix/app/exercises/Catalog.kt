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

internal sealed interface CatalogMode {
    data object Browse : CatalogMode
    data object Add : CatalogMode
    data class Replace(val blockId: String, val confirming: Boolean = false) : CatalogMode
}

internal data class Catalog(
    val mode: CatalogMode = CatalogMode.Browse,
    val items: List<Exercise>? = null,
    val filter: Filter = Filter(),
    val selected: List<Exercise> = emptyList(),
    val form: ExerciseForm? = null,
    val duplicate: Exercise? = null,
) {
    val picking get() = mode != CatalogMode.Browse
    val replacement get() = mode as? CatalogMode.Replace
}

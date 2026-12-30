package ru.fitlix.app.exercises

import kotlinx.serialization.Serializable

@Serializable
internal data class Exercise(
    val id: String,
    val name: String,
    val type: String,
    val isPersonal: Boolean,
    val muscleGroup: String? = null,
    val isBodyweight: Boolean = false,
    val isFavorite: Boolean = false,
    val note: String? = null,
) {
    val isCardio get() = type == "cardio"
}

internal val exerciseTypes = mapOf(null to "Все", "strength" to "Силовые", "cardio" to "Кардио")

internal val groups = mapOf(
    "chest" to "Грудь", "back" to "Спина", "shoulders" to "Плечи", "arms" to "Руки",
    "legs" to "Ноги", "glutes" to "Ягодицы", "abs" to "Пресс",
)

internal fun String.normalizedName() = trim().replace(Regex("\\s+"), " ")
internal fun String.searchKey() = normalizedName().lowercase().replace('ё', 'е')

internal class AppliedCondition(val label: String, val remove: () -> Filter)

internal data class Filter(
    val query: String = "",
    val type: String? = null,
    val group: String? = null,
    val personal: Boolean = false,
    val favoritesOnly: Boolean = false,
) {
    val applied = buildList {
        if (type != null) {
            add(AppliedCondition(exerciseTypes.getValue(type)) {
                copy(type = null, group = null)
            })
        }
        if (group != null) add(AppliedCondition(groups.getValue(group)) { copy(group = null) })
        if (personal) add(AppliedCondition("Только мои") { copy(personal = false) })
        if (favoritesOnly) add(AppliedCondition("Избранное") { copy(favoritesOnly = false) })
    }
    val activeCount get() = applied.size
    private val words = query.searchKey().split(' ')

    fun matches(item: Exercise): Boolean {
        if (personal && !item.isPersonal || type != null && item.type != type) return false
        if (favoritesOnly && !item.isFavorite) return false
        if (group != null && item.muscleGroup != group) return false
        val title = item.name.searchKey()
        return words.all { it in title }
    }
}

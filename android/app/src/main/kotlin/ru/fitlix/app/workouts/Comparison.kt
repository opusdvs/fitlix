package ru.fitlix.app.workouts

import ru.fitlix.app.home.displayDate

internal data class Difference(val blockId: String?, val title: String, val phone: String, val server: String)

private fun Line.describe(cardio: Boolean, showMark: Boolean = true): String {
    val result = if (cardio) listOfNotNull(
        first.takeIf { it.isNotEmpty() }?.let { "$it мин" },
        second.takeIf { it.isNotEmpty() }?.let { "$it км" },
    ).joinToString(" · ").ifEmpty { "Нет данных" }
    else (if (first.isEmpty()) "—" else "$first кг") + " × " + second.ifEmpty { "—" }
    return result + when {
        !showMark -> ""
        done -> " · выполнено"
        else -> " · не отмечено"
    }
}

private fun EditableBlock?.describe(position: Int): String {
    if (this == null) return "Нет упражнения"
    val result = lines.joinToString("\n") { it.describe(cardio) }.ifEmpty { "Нет подходов" }
    return "Позиция $position · ${exercise.name}\n$result"
}

// Compare ranks among shared IDs. Removing one set must not flag every following set.
private fun moved(left: Set<String>, right: Set<String>): Set<String> =
    left.intersect(right).zip(right.intersect(left)).filter { it.first != it.second }.map { it.first }.toSet()

internal fun compare(phone: Draft, confirmed: Workout): List<Difference> = buildList {
    val server = confirmed.draft()
    fun detail(title: String, local: String, saved: String) {
        if (local != saved) add(Difference(null, title, local.ifEmpty { "—" }, saved.ifEmpty { "—" }))
    }
    detail("Название", phone.name, server.name)
    detail("Дата", phone.date.displayDate("d MMMM yyyy"), server.date.displayDate("d MMMM yyyy"))
    detail("Заметки", phone.notes, server.notes)
    val left = phone.blocks.withIndex().associateBy { it.value.id }
    val right = server.blocks.withIndex().associateBy { it.value.id }
    val reordered = moved(left.keys, right.keys)
    val ids = left.keys + right.keys
    val names = ids.associateWith { (left[it] ?: right.getValue(it)).value.exercise.name }
    val counts = names.values.groupingBy { it }.eachCount()
    for (id in ids) {
        val a = left[id]?.value
        val b = right[id]?.value
        val i = (left[id]?.index ?: -1) + 1
        val j = (right[id]?.index ?: -1) + 1
        val name = names.getValue(id)
        val title = if (counts.getValue(name) > 1) "$name (№${if (a != null) i else j})" else name
        if (a == null || b == null || a.exercise.id != b.exercise.id || a.cardio != b.cardio) {
            add(Difference(a?.id, title, a.describe(i), b.describe(j)))
            continue
        }
        if (id in reordered && i != j) add(Difference(id, title, "Позиция $i", "Позиция $j"))
        val local = a.lines.withIndex().associateBy { it.value.id }
        val saved = b.lines.withIndex().associateBy { it.value.id }
        val shifted = moved(local.keys, saved.keys)
        for (lineId in local.keys + saved.keys) {
            val x = local[lineId]
            val y = saved[lineId]
            val l = x?.value
            val r = y?.value
            val same = l != null && r != null && l.valid(a.cardio) &&
                (if (a.cardio) l.cardio() == r.cardio() else l.lift() == r.lift())
            if (same && lineId !in shifted) continue
            val showMark = l?.done != r?.done || l == null || r == null
            val number = (x ?: checkNotNull(y)).index + 1
            fun describe(row: IndexedValue<Line>?): String {
                if (row == null) return "Нет подхода"
                val prefix = if (lineId in shifted) "Подход ${row.index + 1} · " else ""
                return prefix + row.value.describe(a.cardio, showMark)
            }
            val label = if (a.cardio || lineId in shifted) title else "$title, подход $number"
            add(Difference(id, label, describe(x), describe(y)))
        }
    }
}

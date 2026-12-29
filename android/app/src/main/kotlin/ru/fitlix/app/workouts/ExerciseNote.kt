package ru.fitlix.app.workouts

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.R
import ru.fitlix.app.exercises.Exercise
import ru.fitlix.app.ui.components.ButtonVariant
import ru.fitlix.app.ui.components.DiaryInput
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun ExerciseNote(item: Exercise, enabled: Boolean, open: () -> Unit) {
    val note = item.note
    if (note == null) {
        FitlixButton("Добавить заметку", open, Modifier.fillMaxWidth().semantics {
            contentDescription = "Добавить заметку к упражнению «${item.name}»"
        }, ButtonVariant.Quiet, enabled) { Icon(painterResource(R.drawable.add_set), null) }
        return
    }
    Row(Modifier.fillMaxWidth().background(C.tint, S.field).padding(start = 12.dp, end = 4.dp, top = 8.dp, bottom = 8.dp)) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("МОЯ ЗАМЕТКА", style = T.meta, color = C.ink)
            Text(note, style = T.body, color = C.primary)
        }
        TextButton(onClick = open, enabled = enabled, modifier = Modifier.semantics {
            contentDescription = "Изменить заметку к упражнению «${item.name}»"
        }) { Text("Изменить", style = T.label, color = C.ink) }
    }
}

@Composable
internal fun ExerciseNoteDialog(item: Exercise, close: () -> Unit, save: suspend (String?) -> Boolean) {
    val scope = rememberCoroutineScope()
    var text by remember { mutableStateOf(item.note.orEmpty()) }
    var deleting by remember { mutableStateOf(false) }
    var saving by remember { mutableStateOf(false) }
    var failed by remember { mutableStateOf(false) }
    val invalid = text.codePointCount(0, text.length) > 2000 || '\u0000' in text
    val title = when {
        deleting -> "Удалить заметку?"
        item.note != null -> "Изменить заметку"
        else -> "Новая заметка"
    }

    fun cancel() {
        if (saving) return
        if (!deleting) return close()
        deleting = false
        failed = false
    }

    fun submit() {
        if (saving) return
        saving = true
        failed = false
        scope.launch {
            if (save(if (deleting) null else text)) close()
            else {
                saving = false
                failed = true
            }
        }
    }

    DiaryDialog(title, ::cancel, inset = 20.dp, overline = item.name.uppercase()) {
        if (deleting) {
            Text("Подсказка к упражнению исчезнет. Подходы и заметки к тренировке сохранятся.",
                style = T.body, color = C.secondary)
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                DiaryInput(text, "Текст заметки", Modifier.fillMaxWidth().heightIn(min = 92.dp, max = 200.dp),
                    hint = "Например, высота сиденья", enabled = !saving, invalid = invalid, multiline = true) {
                    text = it
                    failed = false
                }
                if (invalid) Text("Проверьте заметку. Максимум 2 000 символов.", style = T.label, color = C.error)
                Text("Заметку видите только вы. Она появится и на следующих тренировках.", style = T.small, color = C.secondary)
            }
        }
        if (failed) Text(
            if (deleting) "Не удалось удалить заметку. Попробуйте ещё раз."
            else "Не удалось сохранить заметку. Попробуйте ещё раз.",
            style = T.label, color = C.error,
        )
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FitlixButton("Отмена", ::cancel, Modifier.weight(0.8f), ButtonVariant.Secondary, !saving)
            FitlixButton(if (deleting) "Удалить" else "Сохранить", ::submit, Modifier.weight(1.2f),
                if (deleting) ButtonVariant.Danger else ButtonVariant.Primary,
                !saving && (deleting || !invalid && text.isNotBlank()))
        }
        if (item.note != null && !deleting) {
            TextButton(onClick = { failed = false; deleting = true }, modifier = Modifier.fillMaxWidth(), enabled = !saving) {
                Text("Удалить заметку", style = T.label, color = C.error)
            }
        }
    }
}

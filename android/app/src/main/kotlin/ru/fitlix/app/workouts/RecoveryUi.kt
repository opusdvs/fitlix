package ru.fitlix.app.workouts

import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import ru.fitlix.app.DiaryCard
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Composable
internal fun RestoringWorkout() {
    FitlixScaffold(statusBarColor = C.hero, bottomAction = {}) {
        Column(Modifier.fillMaxWidth().background(C.hero).padding(20.dp)) {
            Text("Fitlix", style = T.section, color = C.highlight)
            Spacer(Modifier.height(32.dp))
            Text("Тренировка", style = T.title, color = C.surface)
        }
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            DiaryCard {
                repeat(3) {
                    Spacer(Modifier.fillMaxWidth(0.55f).height(24.dp).background(C.soft, S.pill))
                    Spacer(Modifier.fillMaxWidth().height(16.dp).background(C.soft, S.pill))
                    Spacer(Modifier.fillMaxWidth(0.72f).height(16.dp).background(C.soft, S.pill))
                }
            }
            Notice("Восстанавливаем тренировку", "Сверяем черновик на телефоне с последней записью в аккаунте.")
        }
    }
}

@Composable
private fun Notice(title: String, message: String, warning: Boolean = false) {
    Column(
        Modifier.fillMaxWidth().background(if (warning) C.errorBackground else C.tint, S.card).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        Text(title, style = T.button, color = if (warning) C.error else C.ink)
        Text(message, style = T.label, color = C.primary)
    }
}

@Composable
internal fun RecoveryNotice(state: Recording, next: String?) {
    if (state.localError) Notice("Не удалось сохранить черновик на телефоне",
        "Не закрывайте приложение до сохранения изменений в аккаунте.", true)
    when {
        state.conflict -> Notice("Запись изменена на другом устройстве",
            "Сверьте изменения перед сохранением.", true)
        state.failure != null -> Notice("Не удалось сохранить",
            if (state.localError) state.failure else "Правки на телефоне. ${state.failure}", true)
        state.restored -> Notice("Тренировка восстановлена", next ?: "Проверьте результаты и продолжайте запись.")
    }
}

private val amount = Regex("""[0-9]+([.,][0-9]*)?|—""")

@Composable
internal fun ComparisonCard(row: Difference) {
    DiaryCard {
        Text(row.title, style = T.button, color = C.primary)
        @Composable fun Value(label: String, value: String, other: String) {
            val text = buildAnnotatedString {
                append(value)
                if (row.blockId == null) return@buildAnnotatedString
                val numbers = amount.findAll(other).map { it.value }.toList()
                amount.findAll(value).forEachIndexed { index, match ->
                    if (numbers.getOrNull(index) != match.value) addStyle(
                        SpanStyle(color = C.primary, fontWeight = FontWeight.ExtraBold),
                        match.range.first, match.range.last + 1,
                    )
                }
            }
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(label, style = T.label)
                Text(text, Modifier.weight(1f), textAlign = TextAlign.End, color = C.secondary, style = T.label)
            }
        }
        Value("На телефоне", row.phone, row.server)
        Value("На сервере", row.server, row.phone)
    }
}

@Composable
internal fun ReviewChanges(rows: List<Difference>, valid: Boolean, dismiss: () -> Unit, resolve: (Boolean) -> Unit) {
    Dialog(onDismissRequest = dismiss) {
        Column(
            Modifier.fillMaxWidth().background(C.canvas, S.card).verticalScroll(rememberScrollState()).padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text("Сверить изменения", style = T.section, color = C.primary)
            Text("Выбор относится ко всей тренировке. Сохранится только выбранный вариант.", style = T.body)
            rows.forEach { ComparisonCard(it) }
            if (!valid) Text("Вернитесь к тренировке и исправьте ошибки ввода.", style = T.label, color = C.error)
            FitlixButton("Сохранить мои изменения", { resolve(true) }, Modifier.fillMaxWidth(), enabled = valid)
            FitlixButton("Загрузить из аккаунта", { resolve(false) }, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
            FitlixButton("Вернуться к тренировке", dismiss, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
        }
    }
}

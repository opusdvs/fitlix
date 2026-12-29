package ru.fitlix.app

import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.LocalActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.text.input.rememberTextFieldState
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.focus.focusTarget
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import ru.fitlix.app.ui.components.FitlixBadge
import ru.fitlix.app.ui.components.FitlixButton
import ru.fitlix.app.ui.components.FitlixCheckbox
import ru.fitlix.app.ui.components.FitlixNumberField
import ru.fitlix.app.ui.components.FitlixScaffold
import ru.fitlix.app.ui.components.FitlixTextField
import ru.fitlix.app.ui.components.NumberFieldStatus
import ru.fitlix.app.ui.theme.FitlixTheme
import ru.fitlix.app.ui.theme.RhythmColors as Colors
import ru.fitlix.app.ui.theme.RhythmShapes as Shapes
import ru.fitlix.app.ui.theme.RhythmSpace as Space
import ru.fitlix.app.ui.theme.RhythmType as Type

// Local sample for reviewing the controls on a device before the workout editor ships.
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun WorkoutDemo() {
    var sets by rememberSaveable { mutableStateOf(listOf(true, true, false)) }
    var extraExercises by rememberSaveable { mutableIntStateOf(0) }
    val typing = WindowInsets.isImeVisible
    // Android 8 can move focus to the first editable field when focus is cleared.
    val screen = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    LaunchedEffect(typing) {
        if (!typing) screen.requestFocus()
    }

    fun toggle(index: Int) {
        sets = sets.toMutableList().apply { this[index] = !this[index] }
    }

    FitlixScaffold(
        modifier = Modifier.focusRequester(screen).focusTarget(),
        statusBarColor = Colors.hero,
        bottomAction = {
            if (typing) {
                FitlixButton("Готово", { keyboard?.hide() }, Modifier.fillMaxWidth())
            } else {
                AddButton("Добавить упражнение") { extraExercises++ }
                Spacer(Modifier.height(Space.s12))
                val next = sets.indexOfFirst { !it }
                FitlixButton(
                    label = if (next >= 0) "Отметить подход ${next + 1}" else "Снять последнюю отметку",
                    onClick = { toggle(if (next >= 0) next else sets.lastIndex) },
                    modifier = Modifier.fillMaxWidth(),
                    icon = { Icon(painterResource(R.drawable.check), contentDescription = null) },
                )
            }
        },
    ) {
        WorkoutHeader(sets.count { it }, sets.size)
        Column(
            Modifier.padding(horizontal = Space.screen, vertical = Space.s12),
            verticalArrangement = Arrangement.spacedBy(Space.s12),
        ) {
            DemoCard("Жим штанги лёжа", "Силовое") {
                BoxWithConstraints {
                    // Give the inputs the empty history column on narrow displays.
                    val showHistory = maxWidth >= 300.dp * LocalDensity.current.fontScale
                    SetTable(sets, showHistory, ::toggle)
                }
                if (!typing) AddButton("Добавить подход") { sets = sets + false }
            }
            DemoCard("Бег", "Кардио") {
                Row(
                    horizontalArrangement = Arrangement.spacedBy(Space.s12),
                    verticalAlignment = Alignment.Bottom,
                ) {
                    FitlixTextField(
                        "Время, мин", rememberTextFieldState(), Modifier.weight(1f),
                        placeholder = "Минуты", keyboardType = KeyboardType.Number,
                    )
                    FitlixTextField(
                        "Дистанция, км", rememberTextFieldState(), Modifier.weight(1f),
                        placeholder = "По желанию", keyboardType = KeyboardType.Decimal,
                    )
                }
            }
            repeat(extraExercises) {
                DemoCard("Упражнение ${it + 3}", "Пример") {
                    FitlixTextField("Название", rememberTextFieldState())
                }
            }
        }
    }
}

@Composable
private fun WorkoutHeader(completed: Int, total: Int) {
    val activity = LocalActivity.current
    Column(
        Modifier.fillMaxWidth().background(Colors.hero).padding(horizontal = Space.s20, vertical = Space.s16),
        verticalArrangement = Arrangement.spacedBy(Space.s8),
    ) {
        Row(
            Modifier.fillMaxWidth().heightIn(min = 44.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Image(painterResource(R.drawable.fitlix_mark_on_hero), contentDescription = null)
            Spacer(Modifier.width(Space.s8))
            Text(
                stringResource(R.string.app_name), Modifier.weight(1f),
                style = Type.section.copy(fontSize = 22.sp), color = Colors.onHero,
            )
            Text(
                "Свернуть",
                Modifier.clickable(role = Role.Button) { activity?.moveTaskToBack(true) }.padding(Space.s12),
                style = Type.label, color = Colors.onHero,
            )
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(Space.s4)) {
                Text("ПТ, 18 ДЕКАБРЯ", style = Type.meta, color = Colors.highlight)
                Text("Грудь и кардио", style = Type.title, color = Colors.onHero)
                Text("Пример тренировки", style = Type.small, color = Colors.meta)
            }
            Spacer(Modifier.width(Space.s8))
            Box(
                Modifier.size(76.dp).clearAndSetSemantics {
                    contentDescription = "Выполнено подходов $completed из $total"
                },
                contentAlignment = Alignment.Center,
            ) {
                Image(painterResource(R.drawable.progress_track), contentDescription = null)
                if (completed == 2 && total == 3) {
                    Image(painterResource(R.drawable.progress_two), null, Modifier.align(Alignment.CenterEnd))
                } else {
                    CircularProgressIndicator(
                        progress = { completed.toFloat() / total },
                        modifier = Modifier.size(76.dp),
                        color = Colors.highlight,
                        trackColor = androidx.compose.ui.graphics.Color.Transparent,
                        strokeWidth = 3.dp,
                        strokeCap = StrokeCap.Butt,
                    )
                }
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text("$completed / $total", style = Type.number, color = Colors.onHero)
                    if (LocalDensity.current.fontScale <= 1.1f) {
                        Text("подходы", style = Type.caption, color = Colors.meta)
                    }
                }
            }
        }
    }
}

@Composable
private fun DemoCard(title: String, badge: String, content: @Composable ColumnScope.() -> Unit) {
    Column(
        Modifier.fillMaxWidth().background(Colors.surface, Shapes.card)
            .border(1.dp, Colors.subtle, Shapes.card).padding(Space.s16),
        verticalArrangement = Arrangement.spacedBy(Space.s8),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(title, Modifier.weight(1f), style = Type.section, color = Colors.primary)
            FitlixBadge(badge)
        }
        content()
    }
}

@Composable
private fun SetTable(sets: List<Boolean>, showHistory: Boolean, toggle: (Int) -> Unit) {
    val current = sets.indexOfFirst { !it }
    Column(verticalArrangement = Arrangement.spacedBy(Space.s8)) {
        Row(horizontalArrangement = Arrangement.spacedBy(Space.s8)) {
            listOf("№", "Ранее", "Кг", "Повт.", "Готов").forEachIndexed { index, label ->
                if (index == 1 && !showHistory) return@forEachIndexed
                val width = when (index) {
                    0 -> Modifier.width(Space.s20)
                    4 -> Modifier.width(44.dp)
                    else -> Modifier.weight(1f)
                }
                Text(label, width, color = Colors.secondary, style = Type.caption, textAlign = TextAlign.Center)
            }
        }
        sets.forEachIndexed { index, done ->
            val number = index + 1
            val status = when {
                done -> NumberFieldStatus.Done
                index == current -> NumberFieldStatus.Current
                else -> NumberFieldStatus.Default
            }
            val weight = rememberTextFieldState(listOf("60", "70", "80").getOrNull(index).orEmpty())
            val reps = rememberTextFieldState(listOf("12", "12", "10").getOrNull(index).orEmpty())
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(Space.s8),
            ) {
                Text("$number", Modifier.width(Space.s20), color = Colors.secondary,
                    style = Type.label, textAlign = TextAlign.Center)
                if (showHistory) {
                    Text("—", Modifier.weight(1f), color = Colors.secondary,
                        style = Type.small, textAlign = TextAlign.Center)
                }
                FitlixNumberField(
                    "Вес, кг, подход $number", weight, Modifier.weight(1f),
                    status = status,
                )
                FitlixNumberField(
                    "Повторения, подход $number", reps, Modifier.weight(1f),
                    status = status, decimal = false,
                )
                FitlixCheckbox("Подход $number выполнен", done, { toggle(index) })
            }
        }
    }
}

@Composable
private fun AddButton(label: String, onClick: () -> Unit) {
    Box(
        Modifier.fillMaxWidth().heightIn(min = 44.dp).background(Colors.soft, Shapes.control)
            .clickable(role = Role.Button, onClick = onClick).padding(Space.s8),
        contentAlignment = Alignment.Center,
    ) {
        Text("＋  $label", style = Type.label, color = Colors.action)
    }
}

@Preview(widthDp = 390, heightDp = 900)
@Preview(widthDp = 390, heightDp = 900, uiMode = Configuration.UI_MODE_NIGHT_YES)
@Preview(widthDp = 320, heightDp = 568, fontScale = 1.3f)
@Composable
private fun WorkoutPreview() = FitlixTheme { WorkoutDemo() }

// Keep device tests of the sample independent of the installed account.
class WorkoutDemoActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(Color.TRANSPARENT),
            navigationBarStyle = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT),
        )
        setContent { FitlixTheme { WorkoutDemo() } }
    }
}

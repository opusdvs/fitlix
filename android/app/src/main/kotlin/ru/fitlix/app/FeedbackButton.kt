package ru.fitlix.app

import android.content.ActivityNotFoundException
import android.content.Intent
import androidx.compose.foundation.text.selection.SelectionContainer
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.net.toUri
import ru.fitlix.app.ui.theme.RhythmType as Type

private const val feedbackAddress = "ktp211zdv@yandex.ru"

@Composable
internal fun FeedbackButton(enabled: Boolean = true) {
    val context = LocalContext.current
    var showAddress by remember { mutableStateOf(false) }
    LinkButton("Обратная связь", {
        val message = Intent(Intent.ACTION_SENDTO, "mailto:$feedbackAddress".toUri())
            .putExtra(Intent.EXTRA_SUBJECT, "Отзыв о Fitlix")
        try {
            context.startActivity(message)
        } catch (_: ActivityNotFoundException) {
            showAddress = true
        }
    }, enabled)
    if (showAddress) {
        val close = { showAddress = false }
        DiaryDialog("Не удалось открыть почту", close) {
            Text("Нажмите и удерживайте адрес, чтобы скопировать его и написать нам.", style = Type.body)
            SelectionContainer { Text(feedbackAddress, style = Type.button) }
            LinkButton("Закрыть", close, true)
        }
    }
}

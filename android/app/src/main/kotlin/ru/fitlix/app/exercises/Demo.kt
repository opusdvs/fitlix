package ru.fitlix.app.exercises

import android.animation.ValueAnimator
import android.graphics.BitmapFactory
import android.graphics.SurfaceTexture
import android.media.MediaPlayer
import android.view.Surface
import android.view.TextureView
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.onVisibilityChanged
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import ru.fitlix.app.DiaryDialog
import ru.fitlix.app.R
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Serializable internal data class Demo(val file: String, val description: String, val frameDurationMs: Long)

internal fun Map<String, Demo>.demoFor(exercise: Exercise): Demo? =
    if (exercise.isPersonal) null else this[exercise.name]

@Composable
internal fun rememberDemos(): Map<String, Demo> {
    val assets = LocalContext.current.assets
    return remember(assets) {
        assets.open("technique/index.json").bufferedReader().use { Json.decodeFromString(it.readText()) }
    }
}

@Composable
private fun rememberImage(file: String): ImageBitmap? {
    val assets = LocalContext.current.assets
    val image by produceState<ImageBitmap?>(null, file) {
        value = withContext(Dispatchers.IO) {
            assets.open("technique/$file.webp").use { BitmapFactory.decodeStream(it).asImageBitmap() }
        }
    }
    return image
}

@Composable
internal fun PreviewImage(demo: Demo, modifier: Modifier = Modifier) {
    val image = rememberImage(demo.file)
    Box(modifier.background(C.soft, S.field)) {
        image?.let { Image(it, null, Modifier.fillMaxSize()) }
    }
}

@Composable
internal fun PlanExerciseIcon(demo: Demo?, modifier: Modifier = Modifier) {
    val tile = modifier.background(C.soft, S.field)
    if (demo == null) {
        Icon(painterResource(R.drawable.no_preview), "Личное упражнение", tile, tint = C.secondary)
        return
    }
    var visible by remember { mutableStateOf(false) }
    Box(tile.onVisibilityChanged(minFractionVisible = 0.1f) { visible = it }) {
        if (!visible) return@Box
        if (!LocalWindowInfo.current.isWindowFocused || !ValueAnimator.areAnimatorsEnabled()) {
            PreviewImage(demo, Modifier.fillMaxSize())
            return@Box
        }
        val strip = rememberImage("${demo.file}.frames") ?: return@Box
        val side = strip.height
        val count = strip.width / side
        var frame by remember(strip) { mutableIntStateOf(0) }
        LaunchedEffect(strip) {
            while (true) {
                delay(demo.frameDurationMs)
                frame = (frame + 1) % count
            }
        }
        Canvas(Modifier.fillMaxSize()) {
            drawImage(strip, srcOffset = IntOffset(frame * side, 0), srcSize = IntSize(side, side),
                dstSize = IntSize(size.width.toInt(), size.height.toInt()))
        }
    }
}

@Composable
internal fun DemoDialog(name: String, demo: Demo, goal: String = "", category: String? = null, close: () -> Unit) {
    var playing by remember { mutableStateOf(ValueAnimator.areAnimatorsEnabled()) }
    var started by remember { mutableStateOf(playing) }
    var failed by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf<MediaPlayer?>(null) }
    var rendered by remember { mutableStateOf(false) }
    LaunchedEffect(ready, playing) {
        ready?.let { if (playing) it.start() else if (it.isPlaying) it.pause() }
    }
    DiaryDialog(name, close, inset = 20.dp, badge = category) {
        if (goal.isNotEmpty()) Text("Цель · $goal", style = T.label, color = C.secondary)
        Box(Modifier.fillMaxWidth().aspectRatio(1f).semantics { contentDescription = demo.description }) {
            if (started && !failed) AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { context ->
                    TextureView(context).apply {
                        surfaceTextureListener = object : TextureView.SurfaceTextureListener {
                            private var player: MediaPlayer? = null

                            override fun onSurfaceTextureAvailable(texture: SurfaceTexture, width: Int, height: Int) {
                                val video = MediaPlayer()
                                player = video
                                try {
                                    context.assets.openFd("technique/${demo.file}.mp4").use { video.setDataSource(it) }
                                    val surface = Surface(texture)
                                    video.setSurface(surface)
                                    surface.release()
                                    video.isLooping = true
                                    video.setOnPreparedListener { if (it === player) ready = it }
                                    video.setOnErrorListener { _, _, _ -> failed = true; true }
                                    video.prepareAsync()
                                } catch (_: java.io.IOException) {
                                    failed = true
                                }
                            }

                            override fun onSurfaceTextureDestroyed(texture: SurfaceTexture): Boolean {
                                ready = null
                                player?.release()
                                player = null
                                rendered = false
                                return true
                            }

                            override fun onSurfaceTextureUpdated(texture: SurfaceTexture) { rendered = true }
                            override fun onSurfaceTextureSizeChanged(texture: SurfaceTexture, width: Int, height: Int) {}
                        }
                    }
                },
            )
            if (!rendered || failed) PreviewImage(demo, Modifier.fillMaxSize())
        }
        if (failed) Text("Не удалось воспроизвести видео.", style = T.label, color = C.error)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (!failed) FitlixButton(
                if (!started) "Воспроизвести" else if (playing) "Пауза" else "Продолжить",
                { started = true; playing = !playing }, Modifier.weight(1f),
            )
            FitlixButton("Закрыть", close, Modifier.weight(1f), ButtonVariant.Secondary)
        }
    }
}

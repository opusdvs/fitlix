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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import ru.fitlix.app.ui.components.*
import ru.fitlix.app.ui.theme.RhythmColors as C
import ru.fitlix.app.ui.theme.RhythmShapes as S
import ru.fitlix.app.ui.theme.RhythmType as T

@Serializable internal data class Demo(val file: String, val description: String)

@Composable
internal fun rememberDemos(): Map<String, Demo> {
    val assets = LocalContext.current.assets
    return remember(assets) {
        assets.open("technique/index.json").bufferedReader().use { Json.decodeFromString(it.readText()) }
    }
}

@Composable
internal fun PreviewImage(demo: Demo, modifier: Modifier = Modifier) {
    val assets = LocalContext.current.assets
    val image by produceState<ImageBitmap?>(null, demo) {
        value = withContext(Dispatchers.IO) {
            assets.open("technique/${demo.file}.webp").use { BitmapFactory.decodeStream(it).asImageBitmap() }
        }
    }
    Box(modifier.background(C.soft, S.field)) {
        image?.let { Image(it, null, Modifier.fillMaxSize()) }
    }
}

@Composable
internal fun DemoDialog(demo: Demo, close: () -> Unit) {
    var playing by remember { mutableStateOf(ValueAnimator.areAnimatorsEnabled()) }
    var started by remember { mutableStateOf(playing) }
    var failed by remember { mutableStateOf(false) }
    var ready by remember { mutableStateOf<MediaPlayer?>(null) }
    var rendered by remember { mutableStateOf(false) }
    LaunchedEffect(ready, playing) {
        ready?.let { if (playing) it.start() else if (it.isPlaying) it.pause() }
    }
    Dialog(onDismissRequest = close) {
        Column(Modifier.verticalScroll(rememberScrollState())) {
            Column(
                Modifier.fillMaxWidth().background(C.surface, S.card).padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Box(Modifier.fillMaxWidth().aspectRatio(1f)) {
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
                Text(demo.description, style = T.body, color = C.primary)
                if (failed) Text("Не удалось воспроизвести видео.", style = T.label, color = C.error)
                else FitlixButton(
                    if (!started) "Воспроизвести" else if (playing) "Пауза" else "Продолжить",
                    { started = true; playing = !playing }, Modifier.fillMaxWidth(),
                )
                FitlixButton("Закрыть", close, Modifier.fillMaxWidth(), ButtonVariant.Quiet)
            }
        }
    }
}

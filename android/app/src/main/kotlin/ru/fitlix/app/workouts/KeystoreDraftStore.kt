package ru.fitlix.app.workouts

import android.content.Context
import java.security.MessageDigest
import java.time.LocalDate
import java.time.OffsetDateTime
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.json.Json
import ru.fitlix.app.BuildConfig
import ru.fitlix.app.identity.EncryptedFile

internal class KeystoreDraftStore(context: Context, owner: String) : WorkoutDraftStore {
    private val binding = "${BuildConfig.ORIGIN}/workout-draft/$owner"
    private val name = MessageDigest.getInstance("SHA-256").digest(binding.toByteArray()).joinToString("") { "%02x".format(it) }
    private val file = EncryptedFile(context, "fitlix-draft-$name", binding, "fitlix-drafts")
    private val json = Json { encodeDefaults = true }

    // Acquire before switching dispatchers. Old editors may still be writing when a new one opens.
    private companion object {
        val mutex = Mutex()
    }

    override suspend fun read(): DraftSnapshot? = mutex.withLock {
        withContext(Dispatchers.IO) {
            val bytes = file.read() ?: return@withContext null
            val snapshot = try {
                json.decodeFromString<DraftSnapshot>(bytes.decodeToString()).takeIf { it.usable() }
            } catch (_: IllegalArgumentException) {
                null
            } catch (_: java.time.DateTimeException) {
                null
            }
            if (snapshot == null) file.write(null)
            snapshot
        }
    }

    override suspend fun write(snapshot: DraftSnapshot?) = withContext(NonCancellable) {
        mutex.withLock {
            withContext(Dispatchers.IO) {
                file.write(snapshot?.let { json.encodeToString(it).toByteArray() })
            }
        }
    }

    private fun DraftSnapshot.usable(): Boolean {
        if (format != 1 || confirmed.id.isBlank() || sent != null && sent.id != confirmed.id) return false
        LocalDate.parse(draft.date)
        OffsetDateTime.parse(confirmed.startedAt)
        return draft.blocks.distinctBy { it.id }.size == draft.blocks.size && draft.blocks.all { block ->
            (!block.cardio || block.lines.size == 1) && block.lines.distinctBy { it.id }.size == block.lines.size
        }
    }
}

package ru.fitlix.app.identity

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.AtomicFile
import java.io.File
import java.io.IOException
import java.nio.ByteBuffer
import java.security.GeneralSecurityException
import java.security.KeyStore
import java.security.ProviderException
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import ru.fitlix.app.BuildConfig

internal class KeystoreSessionStore(context: Context, alias: String = "fitlix-session") : SessionStore {
    private val file = EncryptedFile(context, alias, BuildConfig.ORIGIN, alias)

    override fun read(): SessionCookie? {
        val plain = file.read() ?: return null
        if (plain.size <= Long.SIZE_BYTES) return null
        return SessionCookie(plain.decodeToString(Long.SIZE_BYTES), ByteBuffer.wrap(plain).long)
    }

    override fun write(cookie: SessionCookie?) = file.write(cookie?.let {
        val value = it.value.toByteArray()
        ByteBuffer.allocate(Long.SIZE_BYTES + value.size).putLong(it.expiresAt).put(value).array()
    })
}

internal class EncryptedFile(context: Context, name: String, private val binding: String, private val alias: String) {
    private val file = AtomicFile(File(context.noBackupFilesDir, name))
    private val keystore get() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    fun read(): ByteArray? = access {
        val bytes = try {
            file.readFully()
        } catch (_: java.io.FileNotFoundException) {
            return@access null
        }
        val key = keystore.getKey(alias, null) as? SecretKey
        if (key == null || bytes.size <= IV_SIZE + 16) return@access discard()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, IV_SIZE))
        cipher.updateAAD(binding.toByteArray())
        try {
            cipher.doFinal(bytes, IV_SIZE, bytes.size - IV_SIZE)
        } catch (_: AEADBadTagException) {
            return@access discard()
        }
    }

    fun write(plain: ByteArray?) {
        if (plain == null) {
            discard()
            return
        }
        access {
            val key = keystore.getKey(alias, null) as? SecretKey ?: generateKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            cipher.updateAAD(binding.toByteArray())
            val encrypted = cipher.iv + cipher.doFinal(plain)
            val out = file.startWrite()
            try {
                out.write(encrypted)
                file.finishWrite(out)
            } catch (e: IOException) {
                file.failWrite(out)
                throw e
            }
        }
    }

    private fun discard(): ByteArray? {
        file.delete()
        return null
    }

    private fun generateKey(): SecretKey {
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .build(),
        )
        return generator.generateKey()
    }

    private inline fun <T> access(block: () -> T): T = try {
        block()
    } catch (e: GeneralSecurityException) {
        throw IOException(e)
    } catch (e: ProviderException) {
        throw IOException(e)
    }

    private companion object {
        const val IV_SIZE = 12
        const val TRANSFORMATION = "AES/GCM/NoPadding"
    }
}

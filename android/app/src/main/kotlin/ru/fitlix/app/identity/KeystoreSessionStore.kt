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

internal class KeystoreSessionStore(context: Context, private val alias: String = "fitlix-session") : SessionStore {
    private val file = AtomicFile(File(context.noBackupFilesDir, alias))
    private val keystore get() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }

    override fun read(): SessionCookie? = access {
        if (!file.baseFile.exists()) return@access null
        val bytes = file.readFully()
        val key = keystore.getKey(alias, null) as? SecretKey
        if (key == null || bytes.size <= IV_SIZE + Long.SIZE_BYTES + 16) return@access discard()
        val cipher = Cipher.getInstance(TRANSFORMATION)
        cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, bytes, 0, IV_SIZE))
        cipher.updateAAD(BuildConfig.ORIGIN.toByteArray())
        val plain = try {
            cipher.doFinal(bytes, IV_SIZE, bytes.size - IV_SIZE)
        } catch (_: AEADBadTagException) {
            return@access discard()
        }
        SessionCookie(plain.decodeToString(Long.SIZE_BYTES), ByteBuffer.wrap(plain).long)
    }

    override fun write(cookie: SessionCookie?) {
        if (cookie == null) {
            discard()
            return
        }
        access {
            val key = keystore.getKey(alias, null) as? SecretKey ?: generateKey()
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, key)
            cipher.updateAAD(BuildConfig.ORIGIN.toByteArray())
            val value = cookie.value.toByteArray()
            val plain = ByteBuffer.allocate(Long.SIZE_BYTES + value.size).putLong(cookie.expiresAt).put(value)
            val encrypted = cipher.iv + cipher.doFinal(plain.array())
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

    private fun discard(): SessionCookie? {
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

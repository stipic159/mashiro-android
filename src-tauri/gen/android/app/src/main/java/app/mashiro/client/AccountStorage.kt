package app.mashiro.client

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import java.security.KeyStore
import java.util.concurrent.Executors
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

internal object AccountStorage {
    private const val alias = "mashiro.accounts.v1"
    private val worker = Executors.newSingleThreadExecutor()

    private fun key(): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(alias, null) as? SecretKey)?.let { return it }
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build())
        return generator.generateKey()
    }

    fun submit(context: Context, name: String, value: String?, invoke: Invoke) {
        worker.execute {
            runCatching {
                val prefs = context.getSharedPreferences("accounts", Context.MODE_PRIVATE)
                val result = JSObject()
                if (value == null) {
                    val raw = prefs.getString(name, null)
                    if (raw != null) {
                        val bytes = Base64.decode(raw, Base64.NO_WRAP)
                        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                        cipher.init(Cipher.DECRYPT_MODE, key(), GCMParameterSpec(128, bytes, 0, 12))
                        cipher.updateAAD(name.toByteArray())
                        result.put("value", String(cipher.doFinal(bytes, 12, bytes.size - 12), Charsets.UTF_8))
                    }
                } else if (value.isEmpty()) {
                    check(prefs.edit().remove(name).commit())
                } else {
                    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                    cipher.init(Cipher.ENCRYPT_MODE, key())
                    cipher.updateAAD(name.toByteArray())
                    val packed = cipher.iv + cipher.doFinal(value.toByteArray())
                    check(prefs.edit().putString(name, Base64.encodeToString(packed, Base64.NO_WRAP)).commit())
                }
                result
            }.onSuccess { invoke.resolve(it) }
             .onFailure { invoke.reject("Не удалось открыть хранилище Android") }
        }
    }
}

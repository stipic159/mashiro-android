package app.mashiro.client

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.media.audiofx.AudioEffect
import android.os.Build
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.Log
import android.view.HapticFeedbackConstants
import androidx.core.content.ContextCompat
import androidx.media3.common.C
import app.tauri.annotation.Command
import app.tauri.annotation.InvokeArg
import app.tauri.annotation.TauriPlugin
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import app.tauri.plugin.Plugin
import org.json.JSONObject

@InvokeArg
class PlayPayload {
    var id: String = ""
    var title: String = ""
    var artist: String = ""
    var album: String? = null
    var coverUrl: String? = null
    var streamUrl: String = ""
    var startPositionMs: Long? = 0L
}

@InvokeArg
class SeekPayload {
    var positionMs: Long = 0L
}

@InvokeArg
class VolumePayload {
    var volume: Float = 1.0f
}

@InvokeArg
class RatePayload {
    var rate: Float = 1.0f
}

@InvokeArg
class RepeatPayload {
    var mode: String = "off"
}

@InvokeArg
class FullscreenPayload {
    var open: Boolean = false
}

@InvokeArg
class HapticPayload {
    var type: String = "light"
}

@TauriPlugin
class MediaPlugin(private val activity: Activity) : Plugin(activity), MashiroMediaService.Companion.MediaEventListener {

    private var mWebView: android.webkit.WebView? = null

    override fun load(webView: android.webkit.WebView) {
        super.load(webView)
        this.mWebView = webView
    }

    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun onDestroy() {
        if (MashiroMediaService.listener === this) {
            MashiroMediaService.listener = null
        }
        if (instance === this) {
            instance = null
        }
        Spectrum.enabled = false
        mWebView = null
        super.onDestroy()
    }

    fun emitEvent(eventName: String, data: JSObject) {
        if (activity.isFinishing || activity.isDestroyed) return
        trigger(eventName, data)
        val json = data.toString()
        activity.runOnUiThread {
            if (activity.isFinishing || activity.isDestroyed) return@runOnUiThread
            mWebView?.evaluateJavascript(
                "(function() { window.dispatchEvent(new CustomEvent('$eventName', { detail: $json })); })();",
                null
            )
        }
    }

    init {
        instance = this
        MashiroMediaService.listener = this
    }

    override fun onPlaybackStateChanged(isPlaying: Boolean, state: String) {
        val data = JSObject().apply {
            put("isPlaying", isPlaying)
            put("state", state)
        }
        emitEvent("media-playback-state", data)
    }

    override fun onProgress(positionMs: Long, durationMs: Long) {
        val data = JSObject().apply {
            put("positionMs", positionMs)
            put("durationMs", durationMs)
        }
        emitEvent("media-progress", data)
    }

    override fun onTrackEnded() {
        emitEvent("media-ended", JSObject())
    }

    override fun onMediaButtonAction(action: String) {
        val data = JSObject().apply {
            put("action", action)
        }
        emitEvent("media-action", data)
    }

    override fun onMediaItemTransition(mediaId: String, reason: Int) {
        val data = JSObject().apply {
            put("mediaId", mediaId)
            put("reason", reason)
        }
        emitEvent("media-transition", data)
    }

    private fun ensureServiceRunning() {
        if (MashiroMediaService.instance == null) {
            val intent = Intent(activity, MashiroMediaService::class.java)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(activity, intent)
            } else {
                activity.startService(intent)
            }
        }
    }

    @Command
    fun shareLink(invoke: Invoke) {
        val link = JSONObject(invoke.getRawArgs()).getString("url")
        activity.runOnUiThread {
            val send = Intent(Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(Intent.EXTRA_TEXT, link)
            }
            runCatching { activity.startActivity(Intent.createChooser(send, "Поделиться")) }
                .onSuccess { invoke.resolve() }
                .onFailure { invoke.reject("Не удалось открыть список приложений") }
        }
    }

    @Command
    fun accountSecret(invoke: Invoke) {
        val args = JSONObject(invoke.getRawArgs())
        val name = args.getString("name")
        val value = if (args.isNull("value")) null else args.getString("value")
        AccountStorage.submit(activity.applicationContext, name, value, invoke)
    }

    @Command
    fun audioFolders(invoke: Invoke) {
        val args = JSONObject(invoke.getRawArgs())
        if (args.optBoolean("add")) {
            activity.runOnUiThread { (activity as MainActivity).chooseAudioFolder(invoke) }
        } else {
            AudioFolders.scan(activity.applicationContext, invoke, args.optString("remove", "").takeIf { it.isNotEmpty() })
        }
    }

    @Command
    fun importAudio(invoke: Invoke) {
        val dir = java.io.File(JSONObject(invoke.getRawArgs()).getString("dir"))
        activity.runOnUiThread { (activity as MainActivity).importAudio(invoke, dir) }
    }

    @Command
    fun requestNetwork(invoke: Invoke) {
        activity.runOnUiThread { (activity as MainActivity).requestNetwork(invoke) }
    }

    @Command
    fun moveToBackground(invoke: Invoke) {
        activity.runOnUiThread {
            activity.moveTaskToBack(true)
            invoke.resolve()
        }
    }

    @Command
    fun batterySettings(invoke: Invoke) {
        activity.runOnUiThread {
            runCatching { (activity as MainActivity).openBatterySettings() }
                .onSuccess { invoke.resolve() }
                .onFailure { invoke.reject("Не удалось открыть настройки батареи") }
        }
    }

    @Command
    fun play(invoke: Invoke) {
        val raw = try { invoke.getRawArgs() } catch (_: Exception) { "{}" }
        var id = ""
        var title = ""
        var artist = ""
        var album: String? = null
        var coverUrl: String? = null
        var streamUrl = ""
        var startPositionMs = 0L

        try {
            val json = JSONObject(raw)
            id = json.optString("id", "")
            title = json.optString("title", "")
            artist = json.optString("artist", "")
            album = if (json.has("album") && !json.isNull("album")) json.getString("album") else null
            coverUrl = if (json.has("coverUrl") && !json.isNull("coverUrl")) json.getString("coverUrl") else null
            streamUrl = json.optString("streamUrl", "")
            startPositionMs = json.optLong("startPositionMs", 0L)
        } catch (_: Exception) {}

        if (id.isEmpty() || streamUrl.isEmpty()) {
            try {
                val parsed = invoke.parseArgs(PlayPayload::class.java)
                if (id.isEmpty()) id = parsed.id
                if (title.isEmpty()) title = parsed.title
                if (artist.isEmpty()) artist = parsed.artist
                if (album == null) album = parsed.album
                if (coverUrl == null) coverUrl = parsed.coverUrl
                if (streamUrl.isEmpty()) streamUrl = parsed.streamUrl
                if (startPositionMs == 0L) startPositionMs = parsed.startPositionMs ?: 0L
            } catch (_: Exception) {}
        }

        activity.runOnUiThread { (activity as MainActivity).suggestBackgroundPlayback() }
        ensureServiceRunning()

        MashiroMediaService.play(
            id = id,
            title = title,
            artist = artist,
            album = album,
            coverUrl = coverUrl,
            streamUrl = streamUrl,
            startPositionMs = startPositionMs
        )
        invoke.resolve()
    }

    @Command
    fun clearUpcoming(invoke: Invoke) {
        MashiroMediaService.clearUpcoming()
        invoke.resolve()
    }

    @Command
    fun setSpectrum(invoke: Invoke) {
        Spectrum.enabled = JSONObject(invoke.getRawArgs()).getBoolean("enabled")
        invoke.resolve()
    }

    @Command
    fun prepareNext(invoke: Invoke) {
        val raw = try { invoke.getRawArgs() } catch (_: Exception) { "{}" }
        var id = ""
        var title = ""
        var artist = ""
        var album: String? = null
        var coverUrl: String? = null
        var streamUrl = ""
        var ok = false

        try {
            val payload = invoke.parseArgs(PlayPayload::class.java)
            id = payload.id
            title = payload.title
            artist = payload.artist
            album = payload.album
            coverUrl = payload.coverUrl
            streamUrl = payload.streamUrl
            ok = true
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(raw)
                id = json.optString("id", "")
                title = json.optString("title", "")
                artist = json.optString("artist", "")
                album = if (json.has("album") && !json.isNull("album")) json.getString("album") else null
                coverUrl = if (json.has("coverUrl") && !json.isNull("coverUrl")) json.getString("coverUrl") else null
                streamUrl = json.optString("streamUrl", "")
            } catch (_: Exception) {}
        }

        if (id.isNotEmpty() && streamUrl.isNotEmpty()) {
            MashiroMediaService.prepareNext(
                id = id,
                title = title,
                artist = artist,
                album = album,
                coverUrl = coverUrl,
                streamUrl = streamUrl
            )
        }
        invoke.resolve()
    }

    @Command
    fun pause(invoke: Invoke) {
        MashiroMediaService.pause()
        invoke.resolve()
    }

    @Command
    fun resume(invoke: Invoke) {
        MashiroMediaService.resume()
        invoke.resolve()
    }

    @Command
    fun seek(invoke: Invoke) {
        val raw = try { invoke.getRawArgs() } catch (_: Exception) { "{}" }
        var pos = 0L
        try {
            val json = JSONObject(raw)
            if (json.has("positionMs")) {
                pos = json.optLong("positionMs", 0L)
            } else if (json.has("position")) {
                pos = json.optLong("position", 0L)
            }
        } catch (_: Exception) {}

        if (pos == 0L) {
            try {
                pos = invoke.parseArgs(SeekPayload::class.java).positionMs
            } catch (_: Exception) {}
        }

        Log.d("MediaPlugin", "seek -> positionMs=$pos (raw: $raw)")
        MashiroMediaService.seek(pos)
        invoke.resolve()
    }

    @Command
    fun setRepeat(invoke: Invoke) {
        var mode = "off"
        var ok = false
        try {
            mode = invoke.parseArgs(RepeatPayload::class.java).mode
            ok = true
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(invoke.getRawArgs())
                if (json.has("mode")) {
                    mode = json.getString("mode")
                }
            } catch (_: Exception) {}
        }
        MashiroMediaService.setRepeatMode(mode)
        invoke.resolve()
    }

    @Command
    fun setVolume(invoke: Invoke) {
        var volume = 1.0f
        var ok = false
        try {
            volume = invoke.parseArgs(VolumePayload::class.java).volume
            ok = true
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(invoke.getRawArgs())
                if (json.has("volume")) {
                    volume = json.getDouble("volume").toFloat()
                }
            } catch (_: Exception) {}
        }
        MashiroMediaService.setVolume(volume)
        invoke.resolve()
    }

    @Command
    fun setPlaybackRate(invoke: Invoke) {
        var rate = 1.0f
        var ok = false
        try {
            rate = invoke.parseArgs(RatePayload::class.java).rate
            ok = true
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(invoke.getRawArgs())
                if (json.has("rate")) {
                    rate = json.getDouble("rate").toFloat()
                }
            } catch (_: Exception) {}
        }
        MashiroMediaService.setPlaybackRate(rate)
        invoke.resolve()
    }

    @Command
    fun setFullscreen(invoke: Invoke) {
        var open = false
        var ok = false
        try {
            open = invoke.parseArgs(FullscreenPayload::class.java).open
            ok = true
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(invoke.getRawArgs())
                if (json.has("open")) {
                    open = json.getBoolean("open")
                }
            } catch (_: Exception) {}
        }
        isFullscreenOpen = open
        Log.d("MediaPlugin", "setFullscreen: open=$open, isFullscreenOpen=$isFullscreenOpen")
        invoke.resolve()
    }

    @Command
    fun getStatus(invoke: Invoke) {
        val data = JSObject().apply {
            put("isPlaying", MashiroMediaService.isPlaying())
            put("positionMs", MashiroMediaService.getCurrentPosition())
            put("durationMs", MashiroMediaService.getDuration())
        }
        invoke.resolve(data)
    }

    @Command
    fun openUrl(invoke: Invoke) {
        val raw = try { invoke.getRawArgs() } catch (_: Exception) { "{}" }
        val url = try {
            JSONObject(raw).optString("url", "")
        } catch (_: Exception) { "" }
        if (url.isNotEmpty()) {
            activity.runOnUiThread {
                try {
                    val intent = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply {
                        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                    }
                    activity.startActivity(intent)
                    invoke.resolve()
                } catch (e: Exception) {
                    try {
                        val fallbackIntent = Intent(Intent.ACTION_VIEW, android.net.Uri.parse(url)).apply {
                            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        }
                        activity.applicationContext.startActivity(fallbackIntent)
                        invoke.resolve()
                    } catch (e2: Exception) {
                        Log.e("MediaPlugin", "Failed to openUrl: $url", e2)
                        invoke.reject(e2.message ?: "Failed to open url")
                    }
                }
            }
            return
        }
        invoke.reject("Empty url")
    }

    @Command
    fun openSystemEqualizer(invoke: Invoke) {
        val audioSessionId = MashiroMediaService.getAudioSessionId()
        try {
            val intent = Intent(AudioEffect.ACTION_DISPLAY_AUDIO_EFFECT_CONTROL_PANEL).apply {
                if (audioSessionId != C.AUDIO_SESSION_ID_UNSET) {
                    putExtra(AudioEffect.EXTRA_AUDIO_SESSION, audioSessionId)
                }
                putExtra(AudioEffect.EXTRA_PACKAGE_NAME, activity.packageName)
                putExtra(AudioEffect.EXTRA_CONTENT_TYPE, AudioEffect.CONTENT_TYPE_MUSIC)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            if (intent.resolveActivity(activity.packageManager) != null) {
                activity.startActivity(intent)
                invoke.resolve()
            } else {
                // If direct control panel intent is not found, launch generic sound settings
                val fallbackIntent = Intent(android.provider.Settings.ACTION_SOUND_SETTINGS).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                activity.startActivity(fallbackIntent)
                invoke.resolve()
            }
        } catch (e: Exception) {
            Log.e("MediaPlugin", "openSystemEqualizer failed", e)
            invoke.reject(e.message ?: "Failed to open equalizer")
        }
    }

    @Command
    fun getCacheSize(invoke: Invoke) {
        val bytes = MashiroMediaService.getAudioCacheSizeBytes()
        val data = JSObject().apply {
            put("bytes", bytes)
            put("mb", bytes / (1024 * 1024))
        }
        invoke.resolve(data)
    }

    @Command
    fun clearCache(invoke: Invoke) {
        MashiroMediaService.clearAudioCache(activity)
        invoke.resolve()
    }

    @Command
    fun haptic(invoke: Invoke) {
        val raw = try { invoke.getRawArgs() } catch (_: Exception) { "{}" }
        var type = "light"
        var ok = false
        try {
            val payload = invoke.parseArgs(HapticPayload::class.java)
            if (payload.type.isNotEmpty()) {
                type = payload.type
                ok = true
            }
        } catch (_: Exception) {}

        if (!ok) {
            try {
                val json = JSONObject(raw)
                if (json.has("type")) {
                    type = json.optString("type", "light")
                }
            } catch (_: Exception) {}
        }

        triggerHapticFeedback(type)
        invoke.resolve()
    }

    private fun triggerHapticFeedback(type: String) {
        activity.runOnUiThread {
            try {
                val view = mWebView ?: activity.window.decorView
                view.isHapticFeedbackEnabled = true

                val flags = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING or HapticFeedbackConstants.FLAG_IGNORE_VIEW_SETTING
                } else {
                    HapticFeedbackConstants.FLAG_IGNORE_GLOBAL_SETTING
                }

                var performed = false
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                    when (type) {
                        "tick", "selection", "clock" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK, flags)
                        }
                        "confirm", "success", "like" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.CONFIRM, flags)
                        }
                        "reject", "error", "dislike" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.REJECT, flags)
                        }
                        "gesture" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.GESTURE_START, flags)
                        }
                        "heavy", "long_press" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS, flags)
                        }
                        else -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP, flags)
                        }
                    }
                } else {
                    when (type) {
                        "tick", "selection", "clock" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK, flags)
                        }
                        "heavy", "long_press" -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS, flags)
                        }
                        else -> {
                            performed = view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP, flags)
                        }
                    }
                }

                if (!performed) {
                    val vibrator = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                        val vm = activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as? VibratorManager
                        vm?.defaultVibrator
                    } else {
                        @Suppress("DEPRECATION")
                        activity.getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
                    }

                    if (vibrator != null && vibrator.hasVibrator()) {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                            val effect = when (type) {
                                "tick", "selection", "clock" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_TICK)
                                "heavy", "long_press" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_HEAVY_CLICK)
                                "confirm", "success", "like" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                                "reject", "error", "dislike" -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_DOUBLE_CLICK)
                                else -> VibrationEffect.createPredefined(VibrationEffect.EFFECT_CLICK)
                            }
                            vibrator.vibrate(effect)
                        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                            val ms = when (type) {
                                "tick", "selection", "clock" -> 10L
                                "heavy", "long_press" -> 40L
                                "confirm", "success", "like" -> 25L
                                "reject", "error", "dislike" -> 35L
                                else -> 15L
                            }
                            vibrator.vibrate(VibrationEffect.createOneShot(ms, VibrationEffect.DEFAULT_AMPLITUDE))
                        } else {
                            @Suppress("DEPRECATION")
                            vibrator.vibrate(15L)
                        }
                    }
                }
            } catch (e: Exception) {
                Log.w("MediaPlugin", "Haptic feedback error: ${e.message}")
            }
        }
    }

    companion object {
        var instance: MediaPlugin? = null
        @Volatile var isFullscreenOpen: Boolean = false

        fun handleBackPress(): Boolean {
            Log.d("MediaPlugin", "handleBackPress: isFullscreenOpen=$isFullscreenOpen")
            if (isFullscreenOpen) {
                instance?.emitEvent("android-back-pressed", JSObject())
                return true
            }
            return false
        }
    }
}

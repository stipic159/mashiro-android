package app.mashiro.client

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import androidx.media3.common.C
import androidx.media3.exoplayer.audio.TeeAudioProcessor
import app.tauri.plugin.JSObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.*
import org.json.JSONArray

// Read-only tap on decoded PCM. No capture device or recording permission.
internal class Spectrum : TeeAudioProcessor.AudioBufferSink {
    companion object {
        @Volatile var enabled = false
        private const val size = 1024
    }

    private val main = Handler(Looper.getMainLooper())
    private val window = DoubleArray(size) { 0.5 - 0.5 * cos(2 * PI * it / (size - 1)) }
    private val samples = DoubleArray(size)
    private val coefficients = DoubleArray(24)
    private var stride = 0
    private var count = 0
    private var last = 0L

    override fun flush(sampleRateHz: Int, channelCount: Int, encoding: Int) {
        count = 0
        stride = if (encoding == C.ENCODING_PCM_16BIT) channelCount * 2 else 0
        for (i in coefficients.indices) {
            val hz = min(sampleRateHz * 0.46, 60.0 * 200.0.pow(i / 23.0))
            coefficients[i] = 2 * cos(2 * PI * hz / sampleRateHz)
        }
    }

    override fun handleBuffer(buffer: ByteBuffer) {
        if (!enabled || stride <= 0 || SystemClock.elapsedRealtime() - last < 70) return
        val pcm = buffer.duplicate().order(ByteOrder.LITTLE_ENDIAN)
        var offset = pcm.position()
        while (count < size && offset + stride <= pcm.limit()) {
            samples[count] = pcm.getShort(offset) / 32768.0 * window[count]
            count++
            offset += stride
        }
        if (count < size) return
        count = 0
        last = SystemClock.elapsedRealtime()
        // Goertzel power for logarithmically spaced bands.
        val levels = IntArray(coefficients.size)
        for (i in levels.indices) {
            val c = coefficients[i]
            var a = 0.0
            var b = 0.0
            for (sample in samples) {
                val next = sample + c * a - b
                b = a
                a = next
            }
            val power = max(1e-10, a*a + b*b - c*a*b) / (size * size)
            levels[i] = ((10 * log10(power) + 82) * 1.55).toInt().coerceIn(0, 100)
        }
        main.post {
            if (enabled) MediaPlugin.instance?.emitEvent("media-spectrum", JSObject().apply {
                put("levels", JSONArray(levels.toList()))
            })
        }
    }
}

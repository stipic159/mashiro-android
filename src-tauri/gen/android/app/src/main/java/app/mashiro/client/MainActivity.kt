package app.mashiro.client

import android.Manifest
import android.app.AlertDialog
import android.content.Intent
import android.net.Uri
import android.os.PowerManager
import android.provider.Settings
import android.provider.OpenableColumns
import java.io.File
import java.util.UUID
import kotlin.concurrent.thread
import app.tauri.plugin.Invoke
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat

class MainActivity : TauriActivity() {

  private var pendingFolder: Invoke? = null
  private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
    val request = pendingFolder
    pendingFolder = null
    if (request != null) {
      runCatching {
        if (uri != null) contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
        AudioFolders.scan(applicationContext, request, null)
      }.onFailure { request.reject("Android не разрешил постоянный доступ к папке") }
    }
  }

  fun chooseAudioFolder(request: Invoke) {
    if (pendingFolder != null) {
      request.reject("Выбор папки уже открыт")
      return
    }
    pendingFolder = request
    runCatching { folderPicker.launch(null) }.onFailure {
      pendingFolder = null
      request.reject("Не удалось открыть выбор папки")
    }
  }

  private var pendingImport: Pair<Invoke, File>? = null
  private val audioPicker = registerForActivityResult(
    ActivityResultContracts.OpenMultipleDocuments()
  ) { files ->
    val pending = pendingImport
    pendingImport = null
    if (pending != null) {
      val (request, directory) = pending
      thread(name = "MashiroImport") {
        var failed = 0
        for (uri in files) {
          runCatching { copyAudio(uri, directory) }.onFailure { failed++ }
        }
        if (failed == 0) request.resolve()
        else request.reject("Не удалось импортировать файлов: $failed. Проверьте формат и свободное место.")
      }
    }
  }

  private fun copyAudio(uri: Uri, directory: File) {
    val column = OpenableColumns.DISPLAY_NAME
    val name = contentResolver.query(uri, arrayOf(column), null, null, null)?.use {
      if (it.moveToFirst()) it.getString(0) else null
    } ?: error("No file name")
    val ext = name.substringAfterLast('.', "").lowercase()
    require(ext in setOf("mp3", "m4a", "aac", "ogg", "wav", "flac", "opus"))
    val stem = name.substringBeforeLast('.').replace('/', '_').replace('\\', '_').take(50)
    val target = File(directory, "$stem [${UUID.randomUUID()}].$ext")
    val temp = File.createTempFile("import", ".part", directory)
    try {
      val bytes = contentResolver.openInputStream(uri)?.use { input ->
        temp.outputStream().use { output -> input.copyTo(output) }
      }
      check(bytes != null && bytes > 0 && temp.renameTo(target))
    } finally {
      temp.delete()
    }
  }

  fun importAudio(request: Invoke, directory: File) {
    if (pendingImport != null) {
      request.reject("Выбор файлов уже открыт")
      return
    }
    pendingImport = request to directory
    runCatching { audioPicker.launch(arrayOf("audio/*")) }.onFailure {
      pendingImport = null
      request.reject("Не удалось открыть выбор файлов")
    }
  }

  private var pendingNetwork: Invoke? = null
  private val networkLauncher = registerForActivityResult(
    ActivityResultContracts.RequestPermission()
  ) { granted ->
    val request = pendingNetwork
    pendingNetwork = null
    if (granted) request?.resolve()
    else request?.reject("Для передачи с ПК разрешите доступ к локальной сети")
  }

  fun requestNetwork(request: Invoke) {
    val permission = "android.permission.ACCESS_LOCAL_NETWORK"
    if (Build.VERSION.SDK_INT < 37 || checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED) {
      request.resolve()
    } else if (pendingNetwork != null) {
      request.reject("Запрос разрешения уже открыт")
    } else {
      pendingNetwork = request
      networkLauncher.launch(permission)
    }
  }

  fun openBatterySettings() {
    val details = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))
    runCatching { startActivity(details) }.getOrElse {
      startActivity(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }
  }

  fun suggestBackgroundPlayback() {
    if (!hasWindowFocus() || isFinishing || isDestroyed) return
    val prefs = getPreferences(MODE_PRIVATE)
    if (prefs.getBoolean("batteryHint", false) ||
        getSystemService(PowerManager::class.java).isIgnoringBatteryOptimizations(packageName)) return
    AlertDialog.Builder(this)
      .setTitle("Музыка при выключенном экране")
      .setMessage("Android может приостановить музыку в фоне. В настройках Mashiro откройте «Батарея» и выберите «Без ограничений». Это может увеличить расход заряда.")
      .setNegativeButton("Позже", null)
      .setPositiveButton("Открыть настройки") { _, _ ->
        runCatching { openBatterySettings() }
      }.show()
    prefs.edit().putBoolean("batteryHint", true).apply()
  }

  private val requestPermissionLauncher = registerForActivityResult(
    ActivityResultContracts.RequestPermission()
  ) { _: Boolean ->
    // Permission status handled by the system
  }

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    checkNotificationPermission()

    onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
      override fun handleOnBackPressed() {
        if (MediaPlugin.handleBackPress()) {
          return
        }
        isEnabled = false
        onBackPressedDispatcher.onBackPressed()
        isEnabled = true
      }
    })
  }

  private fun checkNotificationPermission() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
        requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
      }
    }
  }

  override fun onWebViewCreate(webView: android.webkit.WebView) {
    super.onWebViewCreate(webView)
    webView.settings.mediaPlaybackRequiresUserGesture = false
  }
}

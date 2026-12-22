package com.siomayuhuy.pos

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.activity.OnBackPressedCallback
import androidx.activity.enableEdgeToEdge
import androidx.core.content.FileProvider
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest

class MainActivity : TauriActivity() {
  override val handleBackNavigation: Boolean = false
  private var appWebView: WebView? = null

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)

    // Intercept both 3-button Back and Edge-Swipe Back Gesture reliably
    onBackPressedDispatcher.addCallback(
      this,
      object : OnBackPressedCallback(true) {
        override fun handleOnBackPressed() {
          val wv = appWebView
          if (wv != null) {
            wv.evaluateJavascript(
              "window.__handleAndroidBack ? window.__handleAndroidBack() : false",
              null
            )
          } else {
            moveTaskToBack(true)
          }
        }
      }
    )
  }

  override fun onWebViewCreate(webView: WebView) {
    super.onWebViewCreate(webView)
    appWebView = webView
    webView.addJavascriptInterface(ApkUpdaterBridge(this, webView), "AndroidUpdater")
  }
}

class ApkUpdaterBridge(
  private val activity: MainActivity,
  private val webView: WebView
) {
  @Volatile
  private var isDownloading = false

  private val allowedHosts = setOf(
    "github.com",
    "objects.githubusercontent.com",
    "release-assets.githubusercontent.com",
    "github-releases.githubusercontent.com"
  )

  private fun isTrustedGithubUrl(urlObj: URL): Boolean {
    if (urlObj.protocol != "https") return false
    val host = urlObj.host.lowercase()
    return host in allowedHosts
  }

  @JavascriptInterface
  fun getAppVersion(): String {
    return BuildConfig.VERSION_NAME
  }

  @JavascriptInterface
  fun exitApp() {
    activity.runOnUiThread {
      activity.moveTaskToBack(true)
    }
  }

  @JavascriptInterface
  fun setQrisDisplayMode(enabled: Boolean) {
    activity.runOnUiThread {
      val win = activity.window
      val lp = win.attributes
      if (enabled) {
        win.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        lp.screenBrightness = 0.92f
      } else {
        win.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        lp.screenBrightness = WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE
      }
      win.attributes = lp
    }
  }

  @JavascriptInterface
  fun shareLocalFile(filePath: String, mimeType: String, chooserTitle: String) {
    try {
      val src = File(filePath)
      if (!src.exists() || !src.isFile) {
        emitJsCallback("__onNativeError", "Berkas tidak ditemukan untuk dibagikan")
        return
      }
      // Copy into cacheDir so FileProvider (<cache-path>) always grants clean read access
      val safeName = src.name.replace(Regex("[^a-zA-Z0-9._-]"), "_")
      val shareFile = File(activity.cacheDir, safeName)
      src.copyTo(shareFile, overwrite = true)

      activity.runOnUiThread {
        val uri = FileProvider.getUriForFile(
          activity,
          "${activity.packageName}.fileprovider",
          shareFile
        )
        val shareIntent = Intent(Intent.ACTION_SEND).apply {
          type = mimeType.ifBlank { "application/octet-stream" }
          putExtra(Intent.EXTRA_STREAM, uri)
          addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(shareIntent, chooserTitle.ifBlank { "Bagikan Berkas" })
          .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(chooser)
      }
    } catch (e: Exception) {
      emitJsCallback("__onNativeError", e.message ?: "Gagal membuka menu bagikan")
    }
  }

  @JavascriptInterface
  fun pickBackupFile() {
    activity.runOnUiThread {
      try {
        val intent = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "*/*"
        }
        activity.launchActivityForResult(intent) { result ->
          if (result == null || result.resultCode != Activity.RESULT_OK) {
            return@launchActivityForResult
          }
          val uri = result.data?.data ?: return@launchActivityForResult
          Thread {
            try {
              val dest = File(activity.cacheDir, "restore_selected.db")
              if (dest.exists()) dest.delete()
              val maxBytes = 100L * 1024L * 1024L
              var total = 0L
              activity.contentResolver.openInputStream(uri)?.use { input ->
                FileOutputStream(dest).use { output ->
                  val buf = ByteArray(16 * 1024)
                  var checked = false
                  while (true) {
                    val read = input.read(buf)
                    if (read == -1) break
                    if (!checked && read >= 16) {
                      checked = true
                      val magic = String(buf, 0, 16, Charsets.US_ASCII)
                      if (magic != "SQLite format 3\u0000") {
                        throw IllegalArgumentException("File bukan database SQLite (.db) yang valid")
                      }
                    }
                    total += read
                    if (total > maxBytes) {
                      throw IllegalArgumentException("Ukuran file backup terlalu besar (> 100 MB)")
                    }
                    output.write(buf, 0, read)
                  }
                }
              } ?: throw IllegalStateException("Tidak dapat membaca file yang dipilih")
              emitJsCallback("__onBackupFilePicked", dest.absolutePath)
            } catch (e: Exception) {
              emitJsCallback("__onNativeError", e.message ?: "Gagal membaca file backup")
            }
          }.start()
        }
      } catch (e: Exception) {
        emitJsCallback("__onNativeError", e.message ?: "Gagal membuka pemilih file")
      }
    }
  }

  @JavascriptInterface
  fun canInstallPackages(): Boolean {
    return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      activity.packageManager.canRequestPackageInstalls()
    } else {
      true
    }
  }

  @JavascriptInterface
  fun openInstallPermissionSettings() {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
      activity.runOnUiThread {
        val intent = Intent(
          Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
          Uri.parse("package:${activity.packageName}")
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        activity.startActivity(intent)
      }
    }
  }

  @JavascriptInterface
  fun downloadAndInstall(apkUrl: String, expectedSha256: String?) {
    val trimmed = apkUrl.trim()
    val initialUrl = try {
      URL(trimmed)
    } catch (_: Exception) {
      emitStatus("ERROR", "Format URL update tidak valid")
      return
    }
    if (!isTrustedGithubUrl(initialUrl)) {
      emitStatus("ERROR", "Sumber APK ditolak: hanya domain resmi GitHub HTTPS yang diizinkan")
      return
    }
    if (isDownloading) {
      emitStatus("DOWNLOADING", "Sedang mengunduh pembaruan...")
      return
    }
    isDownloading = true

    Thread {
      var conn: HttpURLConnection? = null
      val outFile = File(activity.cacheDir, "siomay-uhuy-update.apk")
      try {
        emitStatus("DOWNLOADING", "Menghubungkan ke server rilis...")
        emitProgress(0)

        var currentUrl = trimmed
        var redirects = 0
        while (redirects < 6) {
          val urlObj = URL(currentUrl)
          if (!isTrustedGithubUrl(urlObj)) {
            throw SecurityException("Redirect ke domain tidak dikenal ditolak (${urlObj.host})")
          }
          conn = (urlObj.openConnection() as HttpURLConnection).apply {
            instanceFollowRedirects = false
            connectTimeout = 20_000
            readTimeout = 30_000
            setRequestProperty("User-Agent", "SiomayUhuyPOS/${BuildConfig.VERSION_NAME}")
          }
          val code = conn.responseCode
          if (code in 300..399) {
            val loc = conn.getHeaderField("Location")
              ?: throw IllegalStateException("Redirect tanpa header Location")
            conn.disconnect()
            currentUrl = URL(urlObj, loc).toString()
            redirects++
            continue
          }
          if (code !in 200..299) {
            throw IllegalStateException("Server mengembalikan kode HTTP $code")
          }
          break
        }

        val activeConn = conn ?: throw IllegalStateException("Koneksi gagal")
        val contentLength = activeConn.contentLengthLong
        val maxBytes = 100L * 1024L * 1024L
        if (contentLength > maxBytes) {
          throw IllegalStateException("Ukuran file APK terlalu besar (> 100 MB)")
        }

        if (outFile.exists()) outFile.delete()

        val sha256 = MessageDigest.getInstance("SHA-256")
        var downloaded = 0L
        var lastPct = -1
        activeConn.inputStream.use { input ->
          FileOutputStream(outFile).use { output ->
            val buf = ByteArray(16 * 1024)
            var headerChecked = false
            while (true) {
              val read = input.read(buf)
              if (read == -1) break
              if (!headerChecked && read >= 4) {
                headerChecked = true
                if (buf[0] != 0x50.toByte() || buf[1] != 0x4B.toByte() ||
                  buf[2] != 0x03.toByte() || buf[3] != 0x04.toByte()
                ) {
                  throw IllegalStateException("File yang diunduh bukan APK yang valid")
                }
              }
              downloaded += read
              if (downloaded > maxBytes) {
                throw IllegalStateException("Ukuran file APK melebihi batas 100 MB")
              }
              sha256.update(buf, 0, read)
              output.write(buf, 0, read)
              if (contentLength > 0) {
                val pct = ((downloaded * 100L) / contentLength).toInt().coerceIn(0, 100)
                if (pct != lastPct) {
                  lastPct = pct
                  emitProgress(pct)
                }
              }
            }
          }
        }

        val actualHash = sha256.digest().joinToString("") { "%02x".format(it) }
        val cleanExpected = expectedSha256?.trim()?.lowercase()
        if (!cleanExpected.isNullOrEmpty() && cleanExpected.length == 64 && actualHash != cleanExpected) {
          throw SecurityException("Verifikasi SHA-256 gagal! File APK mungkin rusak atau diubah.")
        }

        emitProgress(100)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
          !activity.packageManager.canRequestPackageInstalls()
        ) {
          emitStatus(
            "NEED_PERMISSION",
            "Aktifkan izin 'Instal aplikasi tidak dikenal' untuk Siomay Uhuy, lalu tekan Update lagi."
          )
          openInstallPermissionSettings()
          return@Thread
        }

        emitStatus("INSTALLING", "Verifikasi lolos. Membuka installer Android...")
        activity.runOnUiThread {
          val uri = FileProvider.getUriForFile(
            activity,
            "${activity.packageName}.fileprovider",
            outFile
          )
          val installIntent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          }
          activity.startActivity(installIntent)
        }
      } catch (e: Exception) {
        if (outFile.exists()) outFile.delete()
        emitStatus("ERROR", e.message ?: "Gagal mengunduh pembaruan")
      } finally {
        conn?.disconnect()
        isDownloading = false
      }
    }.start()
  }

  private fun emitProgress(pct: Int) {
    activity.runOnUiThread {
      webView.evaluateJavascript(
        "window.__onApkUpdateProgress && window.__onApkUpdateProgress($pct);",
        null
      )
    }
  }

  private fun emitStatus(status: String, message: String) {
    val safeStatus = JSONObject.quote(status)
    val safeMsg = JSONObject.quote(message)
    activity.runOnUiThread {
      webView.evaluateJavascript(
        "window.__onApkUpdateStatus && window.__onApkUpdateStatus($safeStatus, $safeMsg);",
        null
      )
    }
  }

  private fun emitJsCallback(fnName: String, arg: String) {
    val safeArg = JSONObject.quote(arg)
    activity.runOnUiThread {
      webView.evaluateJavascript(
        "window.$fnName && window.$fnName($safeArg);",
        null
      )
    }
  }
}

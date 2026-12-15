package com.s1dashu.quietmd.next

import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.WebView
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import org.json.JSONObject

/**
 * Quiet Next's one Activity (webapp/apps/mobile, L9): Tauri's WebView edge to edge, and what comes
 * in from the system kept for the page: `quietmd://` links (a QR code, the launcher's shortcuts as
 * quietmd://shortcut/<what>), and text or files shared to Quiet (ACTION_SEND). The Rust side
 * takes them with `takeInbox` (platform.rs), whenever the page asks or a new intent arrives.
 */
class MainActivity : TauriActivity() {
  private val inbox = mutableListOf<String>()
  @Volatile private var insets = "{}"

  /**
   * Edge to edge, Android's WebView knows no safe area (env(safe-area-inset-*) is 0): the bars' and
   * the cutout's insets go to the page as --safe-top… (CSS px), pushed when they change and asked
   * for at start (`safeArea`, platform.rs). The keyboard: the web view ends at its top edge, as on
   * iOS (platform.rs fit_keyboard), so the page keeps its layout and the editor's toolbar sits on it.
   */
  override fun onWebViewCreate(webView: WebView) {
    ViewCompat.setOnApplyWindowInsetsListener(webView) { v, all ->
      val d = resources.displayMetrics.density
      val bars = all.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
      val ime = all.getInsets(WindowInsetsCompat.Type.ime())
      val keyboard = all.isVisible(WindowInsetsCompat.Type.ime())
      insets = JSONObject().put("top", bars.top / d).put("right", bars.right / d).put("left", bars.left / d)
        .put("bottom", if (keyboard) 0f else bars.bottom / d).toString()
      (v.layoutParams as? ViewGroup.MarginLayoutParams)?.let { lp ->
        val want = if (keyboard) ime.bottom else 0
        if (lp.bottomMargin != want) { lp.bottomMargin = want; v.layoutParams = lp }
      }
      v.post { webView.evaluateJavascript("window.__quietSafeArea&&window.__quietSafeArea($insets)", null) }
      all
    }
  }

  /** The insets in CSS px as JSON, for the page at start (called from Rust). */
  fun safeArea(): String = insets

  override fun onCreate(savedInstanceState: Bundle?) {
    // A debug build takes QUIET_* settings from `am start --es env "KEY=value …"` (the tests' staging
    // sign-in, the service's address), set before the Rust side reads them.
    if (BuildConfig.DEBUG) intent?.getStringExtra("env")?.split(' ')?.forEach { kv ->
      val at = kv.indexOf('=')
      if (at > 0 && kv.startsWith("QUIET_")) android.system.Os.setenv(kv.substring(0, at), kv.substring(at + 1), true)
    }
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    keep(intent)
  }

  /** The activity isn't recreated for a light/dark switch (uiMode is in configChanges): the bars'
   *  icons follow it here. */
  override fun onConfigurationChanged(newConfig: android.content.res.Configuration) {
    super.onConfigurationChanged(newConfig)
    enableEdgeToEdge()
  }

  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    keep(intent)
  }

  private fun keep(i: Intent?) {
    if (i == null) return
    val item = when (i.action) {
      Intent.ACTION_VIEW -> i.dataString?.let { u ->
        if (u.startsWith("quietmd://shortcut/")) JSONObject().put("kind", "shortcut").put("type", "quiet-shortcut:" + u.removePrefix("quietmd://shortcut/"))
        else JSONObject().put("kind", "link").put("url", u)
      }
      Intent.ACTION_SEND -> {
        val text = i.getStringExtra(Intent.EXTRA_TEXT)
        val subject = i.getStringExtra(Intent.EXTRA_SUBJECT)
        if (text != null) JSONObject().put("kind", "shared").put("text", if (subject != null && !text.contains(subject)) "$subject\n$text" else text) else null
      }
      else -> null
    } ?: return
    synchronized(inbox) { inbox.add(item.toString()) }
    i.action = null
  }

  /** What arrived since the last call, as JSON lines (called from Rust). */
  fun takeInbox(): String = synchronized(inbox) { val s = inbox.joinToString("\n"); inbox.clear(); s }

  // 打开手机上的文件夹 (#740): the system's folder picker; what it gave waits in `picked` for the Rust
  // side (DeviceFolders.kt, src-tauri/src/device.rs): "" while open, then {uri, name} or "cancel".
  @Volatile private var picked: String? = null
  private val folderPicker = registerForActivityResult(ActivityResultContracts.OpenDocumentTree()) { uri ->
    picked = if (uri == null) "cancel" else runCatching { DeviceFolders.keep(this, uri).toString() }.getOrElse { "cancel" }
  }

  /** Opens the folder picker (called from Rust on the main thread). */
  fun pickFolder() { picked = ""; folderPicker.launch(null) }

  /** The picker's answer so far: "" still open, "cancel", or {uri, name} as JSON (called from Rust). */
  fun pickedFolder(): String = picked ?: "cancel"

  fun keptFolders(): String = DeviceFolders.kept(this)
  fun forgetFolder(uri: String) = DeviceFolders.forget(this, uri)
  fun listFolder(uri: String): String = DeviceFolders.list(this, uri)
  fun readInFolder(uri: String, path: String): ByteArray? = DeviceFolders.read(this, uri, path)
  fun writeInFolder(uri: String, path: String, bytes: ByteArray): Long = DeviceFolders.write(this, uri, path, bytes)
  fun removeInFolder(uri: String, path: String) = DeviceFolders.remove(this, uri, path)

  /** Where the library is: `<files>/Documents`, the folder QuietDocumentsProvider shows. */
  fun documentsDir(): String = LibraryPlace.documents(this).also { it.mkdirs() }.absolutePath
}

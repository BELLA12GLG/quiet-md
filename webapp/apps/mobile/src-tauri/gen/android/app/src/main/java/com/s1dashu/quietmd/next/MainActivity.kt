package com.s1dashu.quietmd.next

import android.content.Intent
import android.os.Bundle
import androidx.activity.enableEdgeToEdge
import org.json.JSONObject

/**
 * Quiet Next's one Activity (webapp/apps/mobile, L9): Tauri's WebView edge to edge, and what comes
 * in from the system kept for the page: `quietmd://` links (a QR code, the launcher's shortcuts as
 * quietmd://shortcut/<what>), and text or files shared to Quiet (ACTION_SEND). The Rust side
 * takes them with `takeInbox` (platform.rs), whenever the page asks or a new intent arrives.
 */
class MainActivity : TauriActivity() {
  private val inbox = mutableListOf<String>()

  override fun onCreate(savedInstanceState: Bundle?) {
    enableEdgeToEdge()
    super.onCreate(savedInstanceState)
    keep(intent)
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

  /** Where the library is: `<files>/Documents`, the folder QuietDocumentsProvider shows. */
  fun documentsDir(): String = LibraryPlace.documents(this).also { it.mkdirs() }.absolutePath
}

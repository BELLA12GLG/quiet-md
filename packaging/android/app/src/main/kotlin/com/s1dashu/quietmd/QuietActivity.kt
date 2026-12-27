package com.s1dashu.quietmd

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ApplicationInfo
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.inputmethod.EditorInfo
import android.webkit.MimeTypeMap
import androidx.core.content.FileProvider
import org.holool.gpui.GpuiActivity
import java.io.File

/**
 * Quiet's offline Android Activity: GPUI draws the whole app (vendor/gpui_android's GpuiActivity
 * hosts it); this adds local-only system integration (src/android.rs): device name, system spell
 * checking, local FileProvider sharing, launcher shortcuts, ACTION_VIEW/ACTION_SEND local import,
 * and the app-private Documents folder.
 */
class QuietActivity : GpuiActivity() {
    override fun nativeLibraryName() = "quiet_md"

    private val debuggable get() = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (debuggable) runCatching {
            androidx.core.content.ContextCompat.registerReceiver(
                this,
                testIme,
                IntentFilter(TEST_IME),
                androidx.core.content.ContextCompat.RECEIVER_EXPORTED
            )
        }
    }

    override fun onDestroy() {
        if (debuggable) runCatching { unregisterReceiver(testIme) }
        super.onDestroy()
    }

    override fun takeUrl(i: Intent?) {
        if (i == null) return
        when (i.action) {
            Intent.ACTION_VIEW -> {
                val uri = i.data ?: return
                val scheme = uri.scheme?.lowercase()
                if (scheme == "quietmd" || scheme == "quiet-shortcut") {
                    enqueueUrl(uri.toString())
                } else if (scheme == "content" || scheme == "file") {
                    copyUriToIncoming(uri, i.type)?.let { enqueueUrl("quiet-local-import:$it") }
                }
            }
            Intent.ACTION_SEND -> {
                val stream: Uri? = if (Build.VERSION.SDK_INT >= 33) {
                    i.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
                } else {
                    @Suppress("DEPRECATION")
                    i.getParcelableExtra(Intent.EXTRA_STREAM)
                }
                if (stream != null) {
                    copyUriToIncoming(stream, i.type)?.let { enqueueUrl("quiet-local-import:$it") }
                } else {
                    val sharedText = i.getStringExtra(Intent.EXTRA_TEXT) ?: return
                    val subject = i.getStringExtra(Intent.EXTRA_SUBJECT)
                    writeSharedTextToIncoming(subject, sharedText)?.let { enqueueUrl("quiet-local-import:$it") }
                }
            }
        }
    }

    private fun incomingDir(): File = File(cacheDir, "incoming").apply { mkdirs() }

    private fun copyUriToIncoming(uri: Uri, mimeType: String?): String? = runCatching {
        val rawName = queryDisplayName(uri) ?: uri.lastPathSegment?.substringAfterLast('/') ?: "imported"
        val clean = rawName.replace(Regex("[/\\\\:*?\"<>|]"), "_").ifBlank { "imported" }
        val ext = clean.substringAfterLast('.', "").lowercase()
        val finalName = if (ext in setOf("md", "markdown", "xml", "txt")) {
            clean
        } else {
            val guessed = when {
                mimeType?.contains("xml", ignoreCase = true) == true -> "xml"
                else -> "md"
            }
            "$clean.$guessed"
        }
        val batch = File(incomingDir(), "${System.currentTimeMillis()}").apply { mkdirs() }
        val dest = File(batch, finalName)
        contentResolver.openInputStream(uri)?.use { input ->
            dest.outputStream().use { output -> input.copyTo(output) }
        } ?: return null
        dest.absolutePath
    }.onFailure { android.util.Log.w("Quiet", "import uri failed: $it") }.getOrNull()

    private fun writeSharedTextToIncoming(subject: String?, text: String): String? = runCatching {
        val firstLine = (subject?.takeIf { it.isNotBlank() } ?: text.lineSequence().firstOrNull { it.isNotBlank() } ?: "Shared Note")
            .trim()
            .take(40)
            .replace(Regex("[/\\\\:*?\"<>|]"), "_")
            .ifBlank { "Shared Note" }
        val batch = File(incomingDir(), "${System.currentTimeMillis()}").apply { mkdirs() }
        val dest = File(batch, "$firstLine.md")
        dest.writeText(text, Charsets.UTF_8)
        dest.absolutePath
    }.onFailure { android.util.Log.w("Quiet", "import shared text failed: $it") }.getOrNull()

    private fun queryDisplayName(uri: Uri): String? = runCatching {
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
            if (c.moveToFirst()) c.getString(0) else null
        }
    }.getOrNull()

    /**
     * A debug build's stand-in input method for automated tests (docs/testing/android-e2e.md).
     */
    private val testIme = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            val ic = window.decorView.findFocus()?.onCreateInputConnection(EditorInfo()) ?: return
            val text = intent.getStringExtra("text") ?: ""
            when (intent.getStringExtra("op")) {
                "compose" -> ic.setComposingText(text, 1)
                "commit" -> ic.commitText(text, 1)
                "finish" -> ic.finishComposingText()
                "delete" -> ic.deleteSurroundingText(text.toIntOrNull() ?: 1, 0)
                "action" -> ic.performEditorAction(EditorInfo.IME_ACTION_UNSPECIFIED)
            }
        }
    }

    /** "Pixel 9", "Xiaomi 14": local device label. */
    fun deviceName(): String {
        val maker = Build.MANUFACTURER.replaceFirstChar { it.uppercase() }
        val model = Build.MODEL
        return if (model.startsWith(maker, ignoreCase = true)) model else "$maker $model"
    }

    /** A debug build's `--es env "KEY=value\n…"`; never a release's. */
    fun launchEnv(): String? = if (debuggable) intent?.getStringExtra("env") else null

    /** 拼写检查 (Spelling.kt): whether the system's spell checker is on, and a paragraph's misspellings. */
    fun spellAvailable(): Boolean = Spelling.available(applicationContext)
    fun spellCheck(text: String): Array<String> = Spelling.check(applicationContext, text)

    /** 分享…: a document (or an export) to the system's share sheet. */
    override fun openWithSystem(path: String) {
        runOnUiThread {
            runCatching {
                val file = File(path)
                val uri = FileProvider.getUriForFile(this, "$packageName.files", file)
                val type = when (file.extension.lowercase()) {
                    "xml" -> "application/xml"; "md" -> "text/markdown"
                    else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(file.extension.lowercase()) ?: "application/octet-stream"
                }
                val send = Intent(Intent.ACTION_SEND).setType(type).putExtra(Intent.EXTRA_STREAM, uri)
                    .putExtra(Intent.EXTRA_TITLE, file.name).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
                startActivity(Intent.createChooser(send, null))
            }.onFailure { android.util.Log.w("Quiet", "share failed: $it") }
        }
    }

    /**
     * The launcher's long-press items (src/home_shortcuts.rs): type and title, one item per two lines.
     */
    fun setHomeShortcuts(items: String) {
        runCatching {
            val lines = items.split('\n')
            val shortcuts = (0 until lines.size / 2).map { i ->
                val (type, title) = lines[2 * i] to lines[2 * i + 1]
                val open = Intent(Intent.ACTION_VIEW, Uri.parse(type), this, QuietActivity::class.java)
                ShortcutInfo.Builder(this, type.substringAfter(':')).setShortLabel(title).setLongLabel(title)
                    .setIcon(Icon.createWithResource(this, R.drawable.ic_shortcut_new)).setIntent(open).build()
            }
            getSystemService(ShortcutManager::class.java)?.dynamicShortcuts = shortcuts
        }.onFailure { android.util.Log.w("Quiet", "shortcuts failed: $it") }
    }

    /** Where the top-level folders are (LibraryPlace), made if missing: src/android.rs makes it the Documents folder. */
    fun documentsDir(): String = LibraryPlace.documents(this).apply { mkdirs() }.absolutePath
}

private const val TEST_IME = "com.s1dashu.quietmd.TEST_IME"

package com.s1dashu.quietmd.next

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream

/**
 * A folder elsewhere on the phone opened in place (#740): picked with the system's folder picker
 * (ACTION_OPEN_DOCUMENT_TREE, MainActivity.pickFolder), its permission kept across restarts
 * (takePersistableUriPermission), and its files read and written where they are through the Storage
 * Access Framework: another app's folder (Syncthing, a Markdown editor, a USB drive) stays theirs.
 *
 * Quiet's library (fdl_core's Store) works on real files, so the Rust side (src-tauri/src/device.rs)
 * keeps a working copy of each such folder and calls these to bring changes in (`list`, `read`) and
 * write its own back (`write`, `remove`). Paths are `/`-separated, relative to the picked folder;
 * every call is synchronous and is made off the main thread.
 */
object DeviceFolders {
    private const val PREFS = "device_folders"

    /** The folders kept, as a JSON array of {uri, name}. */
    fun kept(c: Context): String {
        val p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val out = JSONArray()
        val held = c.contentResolver.persistedUriPermissions.map { it.uri.toString() }.toSet()
        for ((uri, name) in p.all) if (uri in held) out.put(JSONObject().put("uri", uri).put("name", name as String))
        return out.toString()
    }

    /** Keep a folder the picker gave: its permission, and its name for the list. */
    fun keep(c: Context, uri: Uri): JSONObject {
        val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
        c.contentResolver.takePersistableUriPermission(uri, flags)
        val name = displayName(c, uri, DocumentsContract.getTreeDocumentId(uri)) ?: "Folder"
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(uri.toString(), name).apply()
        return JSONObject().put("uri", uri.toString()).put("name", name)
    }

    /** Let a folder go: Quiet no longer opens it (its files stay where they are). */
    fun forget(c: Context, uri: String) {
        val u = Uri.parse(uri)
        runCatching { c.contentResolver.releasePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) }
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(uri).apply()
    }

    /** Every file under the folder as JSON lines {path, size, mtime (ms)}; directories by their files. */
    fun list(c: Context, tree: String): String {
        val t = Uri.parse(tree)
        val sb = StringBuilder()
        fun walk(docId: String, prefix: String) {
            val kids = DocumentsContract.buildChildDocumentsUriUsingTree(t, docId)
            c.contentResolver.query(kids, arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE, Document.COLUMN_SIZE, Document.COLUMN_LAST_MODIFIED), null, null, null)?.use { cur ->
                while (cur.moveToNext()) {
                    val id = cur.getString(0); val name = cur.getString(1) ?: continue
                    val path = if (prefix.isEmpty()) name else "$prefix/$name"
                    if (cur.getString(2) == Document.MIME_TYPE_DIR) walk(id, path)
                    else sb.append(JSONObject().put("path", path).put("size", cur.getLong(3)).put("mtime", cur.getLong(4))).append('\n')
                }
            }
        }
        walk(DocumentsContract.getTreeDocumentId(t), "")
        return sb.toString()
    }

    /** A file's bytes, or null when it isn't there. */
    fun read(c: Context, tree: String, path: String): ByteArray? {
        val u = find(c, Uri.parse(tree), path) ?: return null
        return c.contentResolver.openInputStream(u)?.use { s -> ByteArrayOutputStream().also { s.copyTo(it) }.toByteArray() }
    }

    /** Write a file, its folders made as needed; its modification time (ms) after, as the folder reports it. */
    fun write(c: Context, tree: String, path: String, bytes: ByteArray): Long {
        val t = Uri.parse(tree)
        val parts = path.split('/').filter { it.isNotEmpty() }
        var dir = DocumentsContract.buildDocumentUriUsingTree(t, DocumentsContract.getTreeDocumentId(t))
        for (p in parts.dropLast(1)) dir = child(c, t, dir, p) ?: DocumentsContract.createDocument(c.contentResolver, dir, Document.MIME_TYPE_DIR, p) ?: error("can't make $p")
        val name = parts.last()
        val file = child(c, t, dir, name) ?: DocumentsContract.createDocument(c.contentResolver, dir, "application/octet-stream", name) ?: error("can't make $path")
        c.contentResolver.openOutputStream(file, "wt")!!.use { it.write(bytes) }
        return stamp(c, file)
    }

    /** Remove a file (and the folders it leaves empty, up to the picked one). */
    fun remove(c: Context, tree: String, path: String) {
        val t = Uri.parse(tree)
        find(c, t, path)?.let { DocumentsContract.deleteDocument(c.contentResolver, it) }
        var parent = path.substringBeforeLast('/', "")
        while (parent.isNotEmpty()) {
            val d = find(c, t, parent) ?: break
            val empty = c.contentResolver.query(DocumentsContract.buildChildDocumentsUriUsingTree(t, DocumentsContract.getDocumentId(d)), arrayOf(Document.COLUMN_DOCUMENT_ID), null, null, null)?.use { it.count == 0 } ?: false
            if (!empty) break
            DocumentsContract.deleteDocument(c.contentResolver, d)
            parent = parent.substringBeforeLast('/', "")
        }
    }

    private fun stamp(c: Context, u: Uri): Long =
        c.contentResolver.query(u, arrayOf(Document.COLUMN_LAST_MODIFIED), null, null, null)?.use { if (it.moveToFirst()) it.getLong(0) else 0L } ?: 0L

    private fun displayName(c: Context, tree: Uri, docId: String): String? =
        c.contentResolver.query(DocumentsContract.buildDocumentUriUsingTree(tree, docId), arrayOf(Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { if (it.moveToFirst()) it.getString(0) else null }

    private fun child(c: Context, tree: Uri, dir: Uri, name: String): Uri? {
        val kids = DocumentsContract.buildChildDocumentsUriUsingTree(tree, DocumentsContract.getDocumentId(dir))
        c.contentResolver.query(kids, arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME), null, null, null)?.use { cur ->
            while (cur.moveToNext()) if (cur.getString(1) == name) return DocumentsContract.buildDocumentUriUsingTree(tree, cur.getString(0))
        }
        return null
    }

    private fun find(c: Context, tree: Uri, path: String): Uri? {
        var at = DocumentsContract.buildDocumentUriUsingTree(tree, DocumentsContract.getTreeDocumentId(tree))
        for (p in path.split('/').filter { it.isNotEmpty() }) at = child(c, tree, at, p) ?: return null
        return at
    }
}

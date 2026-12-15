package com.s1dashu.quietmd.next

import android.content.Context
import java.io.File

/**
 * Where Quiet's top-level folders live on this phone (docs/design/android.md): `<files>/Documents`,
 * private to Quiet, which the system's Files app and other apps' pickers reach through
 * QuietDocumentsProvider (「Quiet」 in their sidebars). The Rust side asks `documentsDir` at start
 * (webapp/apps/mobile/src-tauri/src/platform.rs) and keeps every top-level folder in it.
 */
object LibraryPlace {
    fun documents(c: Context): File = File(c.filesDir, "Documents")
}

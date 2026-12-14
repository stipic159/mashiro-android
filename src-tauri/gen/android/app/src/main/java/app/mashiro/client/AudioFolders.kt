package app.mashiro.client

import android.content.Context
import android.content.Intent
import android.provider.DocumentsContract
import android.provider.DocumentsContract.Document
import app.tauri.plugin.Invoke
import app.tauri.plugin.JSObject
import java.util.ArrayDeque
import java.util.UUID
import java.util.concurrent.Executors
import org.json.JSONArray
import org.json.JSONObject

internal object AudioFolders {
    private val worker = Executors.newSingleThreadExecutor()
    private val extensions = setOf("mp3", "m4a", "aac", "ogg", "wav", "flac", "opus")

    fun scan(context: Context, request: Invoke, remove: String?) {
        worker.execute {
            runCatching {
                val resolver = context.contentResolver
                val folders = JSONArray()
                val files = JSONArray()
                var skipped = 0
                val seen = mutableSetOf<String>()
                for (permission in resolver.persistedUriPermissions) {
                    val tree = permission.uri
                    if (!permission.isReadPermission || !DocumentsContract.isTreeUri(tree)) continue
                    if (tree.toString() == remove) {
                        resolver.releasePersistableUriPermission(tree, Intent.FLAG_GRANT_READ_URI_PERMISSION)
                        continue
                    }
                    val root = DocumentsContract.getTreeDocumentId(tree)
                    folders.put(JSONObject().put("uri", tree.toString()).put("name", root.substringAfterLast(':').ifBlank { root }))
                    val dirs = ArrayDeque<String>()
                    val visited = mutableSetOf<String>()
                    dirs.add(root)
                    while (dirs.isNotEmpty()) {
                        val parent = dirs.removeFirst()
                        if (!visited.add(parent)) continue
                        runCatching {
                            val children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent)
                            val columns = arrayOf(Document.COLUMN_DOCUMENT_ID, Document.COLUMN_DISPLAY_NAME, Document.COLUMN_MIME_TYPE)
                            val cursor = resolver.query(children, columns, null, null, null) ?: error("No cursor")
                            cursor.use {
                                while (it.moveToNext()) {
                                    val id = it.getString(0) ?: continue
                                    val name = it.getString(1) ?: continue
                                    if (it.getString(2) == Document.MIME_TYPE_DIR) {
                                        dirs.add(id)
                                    } else if (name.substringAfterLast('.', "").lowercase() in extensions) {
                                        val identity = DocumentsContract.buildDocumentUri(tree.authority!!, id).toString()
                                        if (!seen.add(identity)) continue
                                        val uri = DocumentsContract.buildDocumentUriUsingTree(tree, id)
                                        files.put(JSONObject().put("name", name).put("uri", uri.toString())
                                            .put("id", "local:tree:" + UUID.nameUUIDFromBytes(identity.toByteArray())))
                                    }
                                }
                            }
                        }.onFailure { skipped++ }
                    }
                }
                JSObject().apply {
                    put("files", files)
                    put("folders", folders)
                    put("skipped", skipped)
                }
            }.onSuccess { request.resolve(it) }
             .onFailure { request.reject("Не удалось прочитать папки Android") }
        }
    }
}

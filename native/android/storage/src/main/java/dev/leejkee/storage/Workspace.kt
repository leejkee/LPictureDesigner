package dev.leejkee.storage

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.provider.DocumentsContract as Docs
import android.provider.DocumentsContract.Document as Doc
import android.provider.OpenableColumns
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.UUID

/** All methods run on the storage queue. Only opaque handles cross the GUI bridge. */
class Workspace(context: Context) {
    private val resolver = context.contentResolver
    private val roots = context.getSharedPreferences("directories", Context.MODE_PRIVATE)
    private val imports = mutableMapOf<String, Uri>()
    private val fonts = DeviceFonts()

    private fun remember(uri: Uri): String {
        val key = roots.all.entries.firstOrNull { it.value == uri.toString() }?.key ?: UUID.randomUUID().toString()
        roots.edit().putString(key, uri.toString()).apply()
        return key
    }

    fun select(intent: Intent, directory: Boolean): Any {
        if (directory) {
            val uri = requireNotNull(intent.data)
            require(uri.scheme == "content" && Docs.isTreeUri(uri))
            val flags = Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION
            resolver.takePersistableUriPermission(uri, flags and intent.flags)
            return remember(uri)
        }
        val clip = intent.clipData
        val uris = if (clip != null) List(clip.itemCount) { clip.getItemAt(it).uri } else listOf(intent.data)
        imports.clear()
        return JSONArray().apply {
            for (uri in uris.filterNotNull()) {
                require(uri.scheme == "content")
                val key = UUID.randomUUID().toString()
                val name = resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use {
                    if (it.moveToFirst()) it.getString(0) else null
                }
                imports[key] = uri
                put(JSONObject().put("key", key).put("name", name ?: ""))
            }
        }
    }

    private data class Entry(val uri: Uri, val name: String, val directory: Boolean, val size: Long) {
        fun json() = JSONObject().put("name", name).put("directory", directory).put("size", size)
    }

    private fun children(parent: Uri): List<Entry> {
        val uri = Docs.buildChildDocumentsUriUsingTree(parent, Docs.getDocumentId(parent))
        val columns = arrayOf(Doc.COLUMN_DOCUMENT_ID, Doc.COLUMN_DISPLAY_NAME, Doc.COLUMN_MIME_TYPE, Doc.COLUMN_SIZE)
        return checkNotNull(resolver.query(uri, columns, null, null, null)).use { rows ->
            buildList {
                while (rows.moveToNext()) {
                    val child = Docs.buildDocumentUriUsingTree(parent, rows.getString(0))
                    add(Entry(child, rows.getString(1), rows.getString(2) == Doc.MIME_TYPE_DIR, rows.getLong(3)))
                }
            }
        }
    }

    private fun valid(name: String): String {
        require(name.isNotBlank() && name !in listOf(".", "..") && name.none { it in "/\\:" || it.code < 32 })
        return name
    }

    private fun find(root: Uri, path: String): Entry? {
        var current = Entry(root, "", true, 0)
        if (path.isEmpty()) return current
        for (part in path.split('/')) {
            valid(part)
            require(current.directory)
            val matches = children(current.uri).filter { it.name == part }
            require(matches.size <= 1)
            current = matches.firstOrNull() ?: return null
        }
        return current
    }

    private fun create(root: Uri, path: String, directory: Boolean): Uri {
        val parent = requireNotNull(find(root, path.substringBeforeLast('/', "")))
        val name = valid(path.substringAfterLast('/'))
        require(parent.directory)
        require(children(parent.uri).none { it.name.equals(name, true) }) { "已有同名文件或目录，请换一个名称" }
        val type = if (directory) Doc.MIME_TYPE_DIR else when (name.substringAfterLast('.').lowercase()) {
            "html" -> "text/html"
            "css" -> "text/css"
            "js" -> "application/javascript"
            "json" -> "application/json"
            "png" -> "image/png"
            "jpg", "jpeg" -> "image/jpeg"
            "webp" -> "image/webp"
            "svg" -> "image/svg+xml"
            else -> "application/octet-stream"
        }
        val uri = checkNotNull(Docs.createDocument(resolver, parent.uri, type, name))
        check(find(root, path)?.uri == uri) { "存储服务修改了文件名" }
        return uri
    }

    private fun read(uri: Uri): ByteArray = checkNotNull(resolver.openInputStream(uri)).use { stream ->
        val out = ByteArrayOutputStream()
        val buffer = ByteArray(32768)
        while (true) {
            val n = stream.read(buffer)
            if (n == -1) break
            require(out.size() + n <= 8388608) { "文件超过 8 MiB" }
            out.write(buffer, 0, n)
        }
        out.toByteArray()
    }

    private fun write(uri: Uri, bytes: ByteArray): Boolean {
        require(bytes.size <= 8388608)
        checkNotNull(resolver.openOutputStream(uri, "wt")).use { it.write(bytes) }
        return true
    }

    fun run(op: String, args: JSONObject): Any {
        fun encoded(bytes: ByteArray) = Base64.encodeToString(bytes, Base64.NO_WRAP)
        when (op) {
            "fonts" -> return fonts.list()
            "font" -> return encoded(fonts.read(args.getString("key")))
            "import" -> return encoded(read(requireNotNull(imports[args.getString("key")])))
        }
        val tree = Uri.parse(requireNotNull(roots.getString(args.getString("root"), null)))
        // Child projects retain the workspace tree grant and their own document ID.
        val root = if (tree.pathSegments.size == 2) Docs.buildDocumentUriUsingTree(tree, Docs.getTreeDocumentId(tree)) else tree
        val path = args.optString("path")
        if (op == "createDirectory") return remember(create(root, valid(path), true))
        if (op == "info" && path.isEmpty()) {
            return checkNotNull(resolver.query(root, arrayOf(Doc.COLUMN_DISPLAY_NAME, Doc.COLUMN_MIME_TYPE), null, null, null)).use {
                check(it.moveToFirst() && it.getString(1) == Doc.MIME_TYPE_DIR)
                Entry(root, it.getString(0) ?: "", true, 0).json()
            }
        }
        val file = find(root, path)
        if (op == "exists") return file != null
        if (op == "mkdir") return if (file == null) create(root, path, true).let { true } else file.directory
        if (op == "write") {
            val bytes = Base64.decode(args.getString("data"), Base64.DEFAULT)
            require(file == null || !file.directory)
            return write(file?.uri ?: create(root, path, false), bytes)
        }
        requireNotNull(file) { "找不到文件 $path" }
        return when (op) {
            "list" -> JSONArray(children(file.uri).map { it.json() })
            "info" -> file.json()
            "read" -> encoded(read(file.uri))
            "delete" -> {
                require(path.isNotEmpty() && (!file.directory || children(file.uri).isEmpty()))
                check(Docs.deleteDocument(resolver, file.uri))
                true
            }
            "rename" -> {
                val name = valid(args.getString("name"))
                val target = path.substringBeforeLast('/', "").let { if (it.isEmpty()) name else "$it/$name" }
                require(path.isNotEmpty() && find(root, target) == null)
                Docs.renameDocument(resolver, file.uri, name)
                checkNotNull(find(root, target))
                true
            }
            "copy", "move" -> {
                require(!file.directory)
                val bytes = read(file.uri)
                val target = create(root, args.getString("target"), false)
                write(target, bytes)
                if (op == "move") {
                    check(read(target).contentEquals(bytes))
                    check(Docs.deleteDocument(resolver, file.uri))
                }
                true
            }
            else -> error("未知操作")
        }
    }
}

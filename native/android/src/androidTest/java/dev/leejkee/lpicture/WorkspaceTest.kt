package dev.leejkee.lpicture

import android.content.ContentResolver
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.ProviderInfo
import android.database.MatrixCursor
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import android.provider.DocumentsContract as Docs
import android.provider.DocumentsContract.Document as Doc
import android.provider.DocumentsProvider
import android.util.Base64
import androidx.test.platform.app.InstrumentationRegistry
import dev.leejkee.storage.Workspace
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.File
import java.util.UUID

/** In-process SAF provider backed only by this test's temporary files. */
private class TestDocuments(private val base: File) : DocumentsProvider() {
    var writable = true
    private fun file(id: String) = base.resolve(id).canonicalFile.also {
        require(it.toPath().startsWith(base.canonicalFile.toPath()))
    }
    private fun id(file: File) = file.relativeTo(base.canonicalFile).path
    override fun onCreate() = true
    override fun queryRoots(projection: Array<String>) = MatrixCursor(projection)
    override fun isChildDocument(parentDocumentId: String, documentId: String) =
        file(documentId).toPath().startsWith(file(parentDocumentId).toPath())

    private fun entries(columns: Array<String>, files: List<File>) = MatrixCursor(columns).apply {
        for (file in files) if (file.exists()) addRow(columns.map {
            when (it) {
                Doc.COLUMN_DOCUMENT_ID -> id(file)
                Doc.COLUMN_DISPLAY_NAME -> file.name
                Doc.COLUMN_MIME_TYPE -> if (file.isDirectory) Doc.MIME_TYPE_DIR else "text/plain"
                Doc.COLUMN_SIZE -> file.length()
                Doc.COLUMN_FLAGS -> if (writable) Doc.FLAG_DIR_SUPPORTS_CREATE else 0
                else -> null
            }
        })
    }
    override fun queryDocument(documentId: String, projection: Array<String>) =
        entries(projection, listOf(file(documentId)))
    override fun queryChildDocuments(parentDocumentId: String, projection: Array<String>, sortOrder: String?) =
        entries(projection, file(parentDocumentId).listFiles().orEmpty().toList())
    override fun createDocument(parentDocumentId: String, mimeType: String, displayName: String): String {
        val child = file(parentDocumentId).resolve(displayName)
        check(writable && (if (mimeType == Doc.MIME_TYPE_DIR) child.mkdir() else child.createNewFile()))
        return id(child)
    }
    override fun openDocument(documentId: String, mode: String, signal: CancellationSignal?) =
        ParcelFileDescriptor.open(file(documentId), ParcelFileDescriptor.parseMode(mode))
}

class WorkspaceTest {
    @Test fun persistedChildStaysInsideItsOriginalWorkspace() {
        val app = InstrumentationRegistry.getInstrumentation().targetContext
        val token = UUID.randomUUID().toString()
        val base = app.cacheDir.resolve(token)
        val provider = TestDocuments(base)
        val authority = "dev.leejkee.lpicture.test.documents"
        provider.attachInfo(app, ProviderInfo().apply {
            this.authority = authority
            exported = true
            grantUriPermissions = true
            readPermission = "android.permission.MANAGE_DOCUMENTS"
            writePermission = readPermission
        })
        val resolver = ContentResolver.wrap(provider)
        val prefs = app.getSharedPreferences(token, Context.MODE_PRIVATE)
        val context = object : ContextWrapper(app) {
            override fun getContentResolver() = resolver
            override fun getSharedPreferences(name: String, mode: Int) = prefs
        }
        var storage = Workspace(context)
        fun call(op: String, key: String, path: String = "", data: String = "") = storage.run(op,
            JSONObject().put("root", key).put("path", path).put("data", data))
        try {
            for (key in listOf("one", "two")) {
                check(base.resolve(key).mkdirs())
                val tree = Docs.buildTreeDocumentUri(authority, key)
                prefs.edit().putString(key, tree.toString()).commit()
                assertThrows(IllegalArgumentException::class.java) {
                    storage.select(Intent().setData(tree).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), true)
                }
            }
            base.resolve("one/已有文件").writeText("keep")
            check(base.resolve("one/已有目录").mkdir())
            assertEquals("one", (call("info", "one") as JSONObject).getString("name"))
            for (name in listOf("已有目录", "已有文件", "../outside", "a/b", "CON.txt", "a?", "a.", "  ")) {
                assertThrows(IllegalArgumentException::class.java) { call("createDirectory", "one", name) }
            }
            provider.writable = false
            assertThrows(IllegalArgumentException::class.java) { call("info", "one") }
            provider.writable = true
            val child = call("createDirectory", "one", "旅行海报") as String
            assertThrows(IllegalArgumentException::class.java) { call("createDirectory", "one", "旅行海报") }
            for (path in listOf("assets", "assets/images", "assets/fonts")) call("mkdir", child, path)
            val other = call("createDirectory", "two", "旅行海报") as String
            storage = Workspace(context)
            val bytes = Base64.encodeToString("海报".toByteArray(), Base64.NO_WRAP)
            call("write", child, "index.html", bytes)
            assertEquals(bytes, call("read", child, "index.html"))
            assertEquals(false, call("exists", other, "index.html"))
            assertTrue(base.resolve("one/旅行海报/assets/images").isDirectory)
            assertEquals("海报", base.resolve("one/旅行海报/index.html").readText())
            assertEquals("keep", base.resolve("one/已有文件").readText())
            assertThrows(IllegalArgumentException::class.java) { call("read", child, "../已有文件") }
            assertThrows(IllegalArgumentException::class.java) { call("info", "expired") }
        } finally {
            app.deleteSharedPreferences(token)
            base.deleteRecursively()
        }
    }
}

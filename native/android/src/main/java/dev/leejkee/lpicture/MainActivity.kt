package dev.leejkee.lpicture

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import dev.leejkee.storage.DocumentStorage
import android.view.WindowInsets
import android.webkit.*
import android.widget.FrameLayout
import dev.leejkee.renderer.HtmlRenderer
import dev.leejkee.renderer.ScriptClient
import java.io.IOException
import java.util.concurrent.Executors
import org.json.JSONObject
import dev.leejkee.storage.Workspace
import dev.leejkee.renderer.RenderSize
import java.util.concurrent.atomic.AtomicReference

private const val EXPORT_PNG = 100
private const val PICK_DIRECTORY = 101
private const val PICK_FILES = 102
private const val HOME = "https://appassets.androidplatform.net/"
private val assetPath = Regex("assets/[a-zA-Z0-9_-]+\\.(js|css)")

class MainActivity : Activity() {
    internal lateinit var gui: WebView
    private lateinit var renderer: HtmlRenderer
    private lateinit var storage: DocumentStorage
    private var exporting: ByteArray? = null
    private val scripts = ScriptClient(this)
    private val result = AtomicReference<Pair<Int, ByteArray>?>(null)

    private val workspace by lazy { Workspace(applicationContext) }
    private val io = Executors.newSingleThreadExecutor()
    private var pickerId: Int? = null

    private fun respondTo(id: Int, operation: () -> Any?) {
        io.execute {
            val reply = JSONObject()
            try {
                reply.put("value", operation() ?: JSONObject.NULL)
            } catch (e: Exception) {
                reply.put("error", when (e) {
                    is SecurityException -> "无访问权限，请重新选择目录"
                    is IllegalArgumentException -> e.message ?: "文件或路径无效"
                    else -> "读取或写入失败，请检查权限、文件名和存储空间"
                })
            }
            runOnUiThread {
                if (!isDestroyed && !isFinishing) gui.evaluateJavascript("window.onWorkspace?.($id,$reply)", null)
            }
        }
    }

    private inner class Bridge {
        @JavascriptInterface
        fun request(id: Int, op: String, json: String) {
            if (op != "directory" && op != "select") {
                respondTo(id) { workspace.run(op, JSONObject(json)) }
                return
            }
            runOnUiThread {
                try {
                    check(pickerId == null)
                    val directory = op == "directory"
                    val intent = if (directory) Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
                        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or
                            Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
                        putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    } else {
                        val args = JSONObject(json)
                        val types = args.getJSONArray("types")
                        Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
                            addCategory(Intent.CATEGORY_OPENABLE)
                            type = "*/*"
                            putExtra(Intent.EXTRA_MIME_TYPES, Array(types.length()) { types.getString(it) })
                            putExtra(Intent.EXTRA_ALLOW_MULTIPLE, args.optBoolean("multiple"))
                        }
                    }
                    startActivityForResult(intent, if (directory) PICK_DIRECTORY else PICK_FILES)
                    pickerId = id
                } catch (e: Exception) {
                    respondTo(id) { throw e }
                }
            }
        }

        @JavascriptInterface
        fun scriptsEnabled(): Boolean = storage.scriptsEnabled

        @JavascriptInterface
        fun setScriptsEnabled(enabled: Boolean) {
            storage.scriptsEnabled = enabled
        }

        @JavascriptInterface
        fun exportPng(id: Int, filename: String) {
            runOnUiThread {
                if (isFinishing || isDestroyed || exporting != null) return@runOnUiThread
                val frame = result.get()
                if (frame == null || frame.first != id) {
                    finishExport("failed")
                    return@runOnUiThread
                }
                // Snapshot the bytes before the user leaves the app for the picker.
                exporting = frame.second
                val picker = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    type = "image/png"
                    putExtra(Intent.EXTRA_TITLE, filename)
                }
                try {
                    startActivityForResult(picker, EXPORT_PNG)
                } catch (_: RuntimeException) {
                    finishExport("failed")
                }
            }
        }

        @JavascriptInterface
        fun render(id: Int, html: String, allowScripts: Boolean, options: String) {
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                result.set(null)
                val done: (ByteArray?) -> Unit = { bytes ->
                    if (bytes != null) result.set(id to bytes)
                    gui.evaluateJavascript("window.onPngReady?.($id,${bytes != null})", null)
                }
                val size = runCatching { RenderSize(options) }.getOrNull()
                if (size == null || !size.valid()) done(null)
                else if (allowScripts && storage.scriptsEnabled) scripts.render(html, options, done)
                else renderer.render(html, size, complete = done)
            }
        }
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == PICK_DIRECTORY || requestCode == PICK_FILES) {
            val id = pickerId ?: return
            pickerId = null
            respondTo(id) {
                if (resultCode == RESULT_CANCELED) null
                else {
                    require(resultCode == RESULT_OK && data != null) { "选择失败，请重试" }
                    workspace.select(data, requestCode == PICK_DIRECTORY)
                }
            }
            return
        }
        if (requestCode != EXPORT_PNG) return
        val png = exporting ?: return
        val destination = data?.data
        when {
            resultCode == RESULT_CANCELED -> finishExport("cancelled")
            resultCode != RESULT_OK || destination == null -> finishExport("failed")
            else -> storage.writePng(destination, png) { written ->
                finishExport(if (written) "saved" else "failed")
            }
        }
    }

    private fun finishExport(status: String) {
        exporting = null
        if (!isDestroyed && !isFinishing) {
            gui.evaluateJavascript("window.onExportFinished?.('$status')", null)
        }
    }

    @Deprecated("Support the WebView settings history on Android 12+")
    override fun onBackPressed() {
        if (gui.canGoBack()) gui.goBack() else super.onBackPressed()
    }

    private fun respond(url: String): WebResourceResponse {
        fun denied() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        if (!url.startsWith(HOME)) return denied()
        val path = url.removePrefix(HOME)
        val headers = mapOf(
            "Cache-Control" to "no-store",
            "Content-Security-Policy" to "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob: data:; font-src data: blob:; connect-src 'self'; frame-src 'none'; base-uri 'none'"
        )
        if (path.startsWith("png/")) {
            val png = result.get() ?: return denied()
            if (path != "png/${png.first}") return denied()
            return WebResourceResponse("image/png", null, 200, "OK", headers, png.second.inputStream())
        }
        val mime = when {
            path == "index.html" -> "text/html"
            !assetPath.matches(path) -> return denied()
            path.endsWith(".js") -> "text/javascript"
            else -> "text/css"
        }
        return try {
            WebResourceResponse(mime, "UTF-8", 200, "OK", headers, assets.open(path))
        } catch (_: IOException) {
            denied()
        }
    }

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.setDecorFitsSystemWindows(false)
        val container = FrameLayout(this)
        storage = DocumentStorage(this)
        renderer = HtmlRenderer(container)
        gui = WebView(this)
        container.addView(gui)
        container.setOnApplyWindowInsetsListener { view, insets ->
            val pad = insets.getInsets(WindowInsets.Type.systemBars() or
                WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
            view.setPadding(pad.left, pad.top, pad.right, pad.bottom)
            WindowInsets.CONSUMED
        }
        gui.settings.apply {
            javaScriptEnabled = true
            allowContentAccess = false
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        gui.webChromeClient = WebChromeClient()
        gui.settings.domStorageEnabled = true
        gui.isSaveEnabled = false
        gui.importantForAutofill = WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        gui.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                respond(request.url.toString())
        }
        gui.addJavascriptInterface(Bridge(), "LPictureAndroid")
        setContentView(container)
        gui.loadUrl(HOME + "index.html")
    }

    override fun onDestroy() {
        io.shutdown()
        storage.close()
        exporting = null
        scripts.close()
        renderer.close()
        result.set(null)
        (gui.parent as FrameLayout).removeView(gui)
        gui.destroy()
        super.onDestroy()
    }
}

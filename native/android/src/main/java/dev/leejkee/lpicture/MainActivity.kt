package dev.leejkee.lpicture

import android.app.Activity
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.*
import android.widget.FrameLayout
import dev.leejkee.renderer.HtmlRenderer
import dev.leejkee.renderer.ScriptClient
import java.io.IOException
import java.util.concurrent.atomic.AtomicReference

private const val HOME = "https://appassets.androidplatform.net/"
private val assetPath = Regex("assets/[a-zA-Z0-9_-]+\\.(js|css)")

class MainActivity : Activity() {
    internal lateinit var gui: WebView
    private lateinit var renderer: HtmlRenderer
    private val scripts = ScriptClient(this)
    private val result = AtomicReference<Pair<Int, ByteArray>?>(null)

    private inner class Bridge {
        @JavascriptInterface
        fun render(id: Int, html: String, allowScripts: Boolean) {
            runOnUiThread {
                if (isFinishing || isDestroyed) return@runOnUiThread
                result.set(null)
                val done: (ByteArray?) -> Unit = { bytes ->
                    if (bytes != null) result.set(id to bytes)
                    gui.evaluateJavascript("window.onPngReady?.($id,${bytes != null})", null)
                }
                if (allowScripts) scripts.render(html, done) else renderer.render(html, complete = done)
            }
        }
    }

    private fun respond(url: String): WebResourceResponse {
        fun denied() = WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", emptyMap(), null)
        if (!url.startsWith(HOME)) return denied()
        val path = url.removePrefix(HOME)
        val headers = mapOf(
            "Cache-Control" to "no-store",
            "Content-Security-Policy" to "default-src 'none'; script-src 'self'; style-src 'self'; img-src blob:; connect-src 'self'; frame-src 'none'; base-uri 'none'"
        )
        if (path.startsWith("png/")) {
            val png = result.get() ?: return denied()
            if (path != "png/${png.first}" || !result.compareAndSet(png, null)) return denied()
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
        scripts.close()
        renderer.close()
        result.set(null)
        (gui.parent as FrameLayout).removeView(gui)
        gui.destroy()
        super.onDestroy()
    }
}

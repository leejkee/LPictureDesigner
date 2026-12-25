package dev.leejkee.renderer

import android.graphics.Bitmap
import android.graphics.Canvas
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.text.TextUtils
import android.view.View
import android.webkit.*
import android.widget.FrameLayout
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executors

/** Called on the UI thread. Only a single frame can be active per host. */
class HtmlRenderer(private val host: FrameLayout) : AutoCloseable {
    private val main = Handler(Looper.getMainLooper())
    private val encoder = Executors.newSingleThreadExecutor()
    private var active: WebView? = null
    private var closed = false

    fun render(html: String, size: RenderSize, scripts: Boolean = false, complete: (ByteArray?) -> Unit) {
        if (!size.valid() || closed || active != null || html.isBlank() || html.toByteArray().size > 8 * 1024 * 1024) {
            complete(null)
            return
        }
        val view = WebView(host.context)
        active = view
        val width = size.width * size.scale
        var height = size.height * size.scale
        var capturing = false
        fun finish(bytes: ByteArray?) {
            if (active !== view) return
            main.removeCallbacksAndMessages(view)
            dispose(view)
            complete(bytes)
        }
        main.postDelayed({ finish(null) }, view, 30000)
        view.apply {
            settings.apply {
                javaScriptEnabled = scripts || size.fullPage
                domStorageEnabled = false
                setGeolocationEnabled(false)
                allowFileAccess = false
                allowContentAccess = false
                blockNetworkLoads = true
                cacheMode = WebSettings.LOAD_NO_CACHE
                useWideViewPort = true
                loadWithOverviewMode = true
                textZoom = 100
            }
            // A CSS pixel must correspond to one output pixel, regardless of display density.
            setInitialScale(100 * size.scale)
            if (size.transparent) setBackgroundColor(android.graphics.Color.TRANSPARENT)
            isVerticalScrollBarEnabled = false
            isHorizontalScrollBarEnabled = false
            isFocusable = false
            isSaveEnabled = false
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
            setLayerType(View.LAYER_TYPE_SOFTWARE, null)
            webViewClient = object : WebViewClient() {
                override fun shouldOverrideUrlLoading(v: WebView, request: WebResourceRequest) = true

                override fun onReceivedError(v: WebView, request: WebResourceRequest, error: WebResourceError) {
                    if (!request.isForMainFrame && request.url.path == "/favicon.ico") return
                    Log.w("HtmlRenderer", "Load failure code=${error.errorCode} main=${request.isForMainFrame}")
                    main.post { finish(null) }
                }

                override fun onRenderProcessGone(v: WebView, detail: RenderProcessGoneDetail): Boolean {
                    finish(null)
                    return true
                }

                override fun onPageFinished(v: WebView, url: String) {
                    if (!scripts && !size.fullPage) return capture(v)
                    fun poll() {
                        if (active !== view || capturing) return
                        v.evaluateJavascript("document.documentElement.dataset.render") { state ->
                            when (state) {
                                "\"ready\"" -> if (!size.fullPage) capture(v) else {
                                    v.evaluateJavascript("Number(document.documentElement.dataset.height)") { result ->
                                        if (active !== view || capturing) return@evaluateJavascript
                                        val h = result.toIntOrNull() ?: 0
                                        if (!size.valid(h)) finish(null) else {
                                            height = h * size.scale
                                            v.layoutParams = FrameLayout.LayoutParams(width, height)
                                            v.postOnAnimation { v.postOnAnimation { capture(v) } }
                                        }
                                    }
                                }
                                "\"failed\"" -> finish(null)
                                else -> main.postDelayed({ poll() }, view, 50)
                            }
                        }
                    }
                    poll()
                }

                private fun capture(v: WebView) {
                    if (active !== view || capturing) return
                    capturing = true
                    v.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                        override fun onComplete(requestId: Long) {
                            if (active !== view) return
                            val bitmap = try {
                                Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
                            } catch (_: OutOfMemoryError) { return finish(null) }
                            view.draw(Canvas(bitmap))
                            encoder.execute {
                                val bytes = try {
                                    val out = ByteArrayOutputStream()
                                    if (bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)) out.toByteArray() else null
                                } catch (_: OutOfMemoryError) {
                                    null
                                } finally {
                                    bitmap.recycle()
                                }
                                main.post { finish(bytes) }
                            }
                        }
                    })
                }
            }
        }
        // Attach behind the opaque editor so the compositor can deliver a frame.
        host.addView(view, 0, FrameLayout.LayoutParams(width, height))
        // The outer viewport controls device scaling. A document's own viewport
        // metadata cannot alter the dimensions of the sandboxed child frame.
        val shell = if (scripts) {
            host.context.assets.open("frame.html").bufferedReader().use { it.readText() }
                .replace("width=1080", "width=${size.width}")
                .replace("<!doctype html>", if (size.fullPage) "<!doctype html><html data-long>" else "<!doctype html>")
                .replace("{{SOURCE}}", TextUtils.htmlEncode(html))
        } else """
            <!doctype html>
            <meta name="viewport" content="width=${size.width}">
            <style>body{margin:0}iframe{display:block;border:0}</style>
            <iframe width="${size.width}" height="${size.height}" sandbox="${if (size.fullPage) "allow-same-origin" else ""}"
              srcdoc="${TextUtils.htmlEncode(html)}"></iframe>
        """.trimIndent()
        // Static long documents have no allow-scripts token. Only the outer page measures them.
        val measure = if (!scripts && size.fullPage) """
            <script>
            window.onload = async () => {
              const f = document.querySelector('iframe'), state = document.documentElement.dataset
              try {
                const d = f.contentDocument
                await Promise.all(Array.from(d.images, img => img.decode()))
                await d.fonts.ready
                state.height = f.height = d.documentElement.scrollHeight
                state.render = 'ready'
              } catch { state.render = 'failed' }
            }
            </script>
        """ else ""
        view.loadDataWithBaseURL("https://design.invalid/", shell + measure, "text/html", "UTF-8", null)
    }

    private fun dispose(view: WebView) {
        active = null
        host.removeView(view)
        view.destroy()
    }

    override fun close() {
        closed = true
        main.removeCallbacksAndMessages(null)
        active?.let(::dispose)
        encoder.shutdown()
    }
}

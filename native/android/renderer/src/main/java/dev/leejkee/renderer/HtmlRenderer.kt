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

    fun render(html: String, scripts: Boolean = false, complete: (ByteArray?) -> Unit) {
        if (closed || active != null || html.isBlank() || html.toByteArray().size > 8 * 1024 * 1024) {
            complete(null)
            return
        }
        val view = WebView(host.context)
        active = view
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
                javaScriptEnabled = scripts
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
            setInitialScale(100)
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
                    if (!scripts) return capture(v)
                    fun poll() {
                        if (active !== view || capturing) return
                        v.evaluateJavascript("document.documentElement.dataset.render") { state ->
                            when (state) {
                                "\"ready\"" -> capture(v)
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
                            val bitmap = Bitmap.createBitmap(1080, 1440, Bitmap.Config.ARGB_8888)
                            view.draw(Canvas(bitmap))
                            encoder.execute {
                                val bytes = try {
                                    val out = ByteArrayOutputStream()
                                    if (bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)) out.toByteArray() else null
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
        host.addView(view, 0, FrameLayout.LayoutParams(1080, 1440))
        // The outer viewport controls device scaling. A document's own viewport
        // metadata cannot alter the dimensions of the sandboxed child frame.
        val shell = if (scripts) {
            host.context.assets.open("frame.html").bufferedReader().use { it.readText() }
                .replace("{{SOURCE}}", TextUtils.htmlEncode(html))
        } else """
            <!doctype html>
            <meta name="viewport" content="width=1080">
            <style>body{margin:0}iframe{display:block;border:0}</style>
            <iframe width="1080" height="1440" sandbox
              srcdoc="${TextUtils.htmlEncode(html)}"></iframe>
        """.trimIndent()
        view.loadDataWithBaseURL("https://design.invalid/", shell, "text/html", "UTF-8", null)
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

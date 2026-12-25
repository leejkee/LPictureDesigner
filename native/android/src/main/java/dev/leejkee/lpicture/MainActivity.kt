package dev.leejkee.lpicture

import android.app.Activity
import android.app.AlertDialog
import android.os.Bundle
import android.view.WindowInsets
import android.webkit.*
import android.widget.FrameLayout

private const val HOME = "http://127.0.0.1:4173/"

class MainActivity : Activity() {
    private lateinit var gui: WebView

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.setDecorFitsSystemWindows(false)
        gui = WebView(this)
        val container = FrameLayout(this)
        container.addView(gui)
        container.setOnApplyWindowInsetsListener { view, insets ->
            val pad = insets.getInsets(WindowInsets.Type.systemBars() or
                WindowInsets.Type.ime() or WindowInsets.Type.displayCutout())
            view.setPadding(pad.left, pad.top, pad.right, pad.bottom)
            WindowInsets.CONSUMED
        }
        gui.settings.apply {
            javaScriptEnabled = true // Trusted GUI only. Designs arrive as PNG.
            allowContentAccess = false
            allowFileAccess = false
            cacheMode = WebSettings.LOAD_NO_CACHE
        }
        gui.isSaveEnabled = false
        gui.importantForAutofill = WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS
        gui.webViewClient = object : WebViewClient() {
            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest) = true

            override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) {
                if (!request.isForMainFrame || isFinishing) return
                AlertDialog.Builder(this@MainActivity)
                    .setTitle("无法连接渲染服务")
                    .setMessage("请在电脑上启动 pnpm mvp，并通过 USB 连接端口 4173。")
                    .setPositiveButton("重试") { _, _ -> gui.loadUrl(HOME) }
                    .setNegativeButton("退出") { _, _ -> finish() }
                    .show()
            }
        }
        setContentView(container)
        gui.loadUrl(HOME)
    }

    override fun onDestroy() {
        gui.destroy()
        super.onDestroy()
    }
}

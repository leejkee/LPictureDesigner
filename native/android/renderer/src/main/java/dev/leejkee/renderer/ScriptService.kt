package dev.leejkee.renderer

import android.app.Presentation
import android.app.Service
import android.content.*
import android.graphics.PixelFormat
import android.hardware.display.DisplayManager
import android.media.ImageReader
import android.os.*
import android.os.Process
import android.system.OsConstants
import android.webkit.WebView
import android.widget.FrameLayout

// Binder carries only file descriptors for anonymous, read-only shared memory.
private fun Messenger.sendBytes(bytes: ByteArray?, reply: Messenger? = null, options: String? = null) {
    val message = Message.obtain().apply { replyTo = reply; data.putString("options", options) }
    if (bytes == null) return send(message)
    SharedMemory.create("preview", bytes.size).use { memory ->
        val buffer = memory.mapReadWrite()
        try { buffer.put(bytes) } finally { SharedMemory.unmap(buffer) }
        check(memory.setProtect(OsConstants.PROT_READ))
        message.obj = memory
        send(message)
    }
}

private fun Message.readBytes(): ByteArray? = (obj as? SharedMemory)?.use { memory ->
    val buffer = memory.mapReadOnly()
    try { ByteArray(memory.size).also { buffer.get(it) } } finally { SharedMemory.unmap(buffer) }
}

/** One service connection per job; a renderer crash must not destroy the editor. */
class ScriptClient(private val context: Context) : AutoCloseable {
    private val main = Handler(Looper.getMainLooper())
    private var pending: ServiceConnection? = null

    fun render(html: String, options: String, complete: (ByteArray?) -> Unit) {
        val input = html.toByteArray()
        if (pending != null || input.size !in 1..8388608) return complete(null)
        val connection = object : ServiceConnection {
            fun finish(bytes: ByteArray?) {
                if (pending !== this) return
                close()
                complete(bytes)
            }

            override fun onServiceConnected(name: ComponentName, binder: IBinder) {
                if (pending !== this) return
                val callback = Messenger(Handler(Looper.getMainLooper()) { message ->
                    finish(runCatching { message.readBytes() }.getOrNull())
                    true
                })
                runCatching { Messenger(binder).sendBytes(input, callback, options) }.onFailure { finish(null) }
            }
            override fun onServiceDisconnected(name: ComponentName) = finish(null)
            override fun onBindingDied(name: ComponentName) = finish(null)
            override fun onNullBinding(name: ComponentName) = finish(null)
        }
        pending = connection
        if (!context.bindService(Intent(context, ScriptService::class.java), connection, Context.BIND_AUTO_CREATE)) {
            pending = null
            return complete(null)
        }
        main.postDelayed({ connection.finish(null) }, 15000)
    }

    override fun close() {
        main.removeCallbacksAndMessages(null)
        pending?.let { context.unbindService(it) }
        pending = null
    }
}

class ScriptService : Service() {
    companion object {
        private val webProfile by lazy { WebView.setDataDirectorySuffix("script") }
    }

    private val watchdog = HandlerThread("script-limit")
    private lateinit var deadline: Handler
    private lateinit var renderer: HtmlRenderer
    private lateinit var screen: Presentation
    private lateinit var display: android.hardware.display.VirtualDisplay
    private lateinit var images: ImageReader

    override fun onCreate() {
        super.onCreate()
        webProfile
        watchdog.start()
        deadline = Handler(watchdog.looper)
        images = ImageReader.newInstance(1080, 1440, PixelFormat.RGBA_8888, 2)
        images.setOnImageAvailableListener({ it.acquireLatestImage()?.close() }, deadline)
        display = getSystemService(DisplayManager::class.java).createVirtualDisplay(
            "Preview", 1080, 1440, 160, images.surface,
            DisplayManager.VIRTUAL_DISPLAY_FLAG_PRESENTATION or DisplayManager.VIRTUAL_DISPLAY_FLAG_OWN_CONTENT_ONLY
        )
        screen = Presentation(this, display.display)
        val host = FrameLayout(screen.context)
        screen.setContentView(host)
        screen.show()
        renderer = HtmlRenderer(host)
    }

    private val receiver = Messenger(Handler(Looper.getMainLooper()) { request ->
        val client = request.replyTo
        // Even a blocked WebView/UI thread cannot prevent the independent deadline.
        val kill = Runnable { Process.killProcess(Process.myPid()) }
        deadline.postDelayed(kill, 10000)
        val html = request.readBytes()?.decodeToString().orEmpty()
        renderer.render(html, RenderSize(request.data.getString("options")!!), scripts = true) { png ->
            deadline.removeCallbacks(kill)
            try { client.sendBytes(png) } catch (_: RemoteException) { /* editor closed */ }
        }
        true
    })

    override fun onBind(intent: Intent) = receiver.binder

    override fun onDestroy() {
        renderer.close()
        screen.dismiss()
        display.release()
        images.close()
        watchdog.quitSafely()
        super.onDestroy()
    }
}

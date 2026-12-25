package dev.leejkee.storage

import android.content.ContentResolver
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import java.util.concurrent.Executors

class DocumentStorage(context: Context) : AutoCloseable {
    private val resolver = context.applicationContext.contentResolver
    private val preferences = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val writer = Executors.newSingleThreadExecutor()
    private val main = Handler(Looper.getMainLooper())

    var scriptsEnabled: Boolean
        get() = preferences.getBoolean("scripts", true)
        set(value) = preferences.edit().putBoolean("scripts", value).apply()

    fun writePng(destination: Uri, png: ByteArray, complete: (Boolean) -> Unit) {
        writer.execute {
            val written = try {
                require(destination.scheme == ContentResolver.SCHEME_CONTENT)
                checkNotNull(resolver.openOutputStream(destination, "wt")).use {
                    it.write(png)
                    it.flush()
                }
                true
            } catch (_: Exception) {
                false
            }
            main.post { complete(written) }
        }
    }

    override fun close() = writer.shutdown()
}

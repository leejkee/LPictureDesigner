package dev.leejkee.renderer

import org.json.JSONObject

class RenderSize(options: String) {
    private val config = JSONObject(options)
    val width = config.getInt("width")
    val height = config.getInt("height")
    val scale = config.getInt("scale")
    val transparent = config.getBoolean("transparent")
    val fullPage = config.getBoolean("fullPage")

    fun valid(h: Int = height): Boolean {
        if (scale !in listOf(1, 2, 4) || width !in 1..16384 / scale || h !in 1..16384 / scale) return false
        val pixels = width.toLong() * h * scale * scale
        return pixels <= 64000000 && pixels * 12 <= Runtime.getRuntime().maxMemory()
    }
}

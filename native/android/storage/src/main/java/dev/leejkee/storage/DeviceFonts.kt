package dev.leejkee.storage

import android.graphics.fonts.Font
import android.graphics.fonts.SystemFonts
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.security.MessageDigest

class DeviceFonts {
    private val fonts by lazy {
        SystemFonts.getAvailableFonts().associateBy {
            val identity = "${it.file?.path}:${it.ttcIndex}:${it.style.weight}:${it.style.slant}"
            MessageDigest.getInstance("SHA-256").digest(identity.toByteArray()).take(12)
                .joinToString("") { byte -> "%02x".format(byte) }
        }
    }

    // Offsets of name tables in TTCs are relative to the start of the collection.
    private fun names(font: Font): Map<Int, String> {
        val b = font.buffer.duplicate().order(ByteOrder.BIG_ENDIAN)
        fun u16(p: Int) = b.getShort(p).toInt() and 65535
        val face = if (b.getInt(0) == 0x74746366) b.getInt(12 + 4 * font.ttcIndex) else 0
        val table = (0 until u16(face + 4)).map { face + 12 + it * 16 }.first { b.getInt(it) == 0x6e616d65 }
        val start = b.getInt(table + 8)
        val result = mutableMapOf<Int, String>()
        for (i in 0 until u16(start + 2)) {
            val p = start + 6 + i * 12
            val id = u16(p + 6)
            if (id !in listOf(1, 4, 16) || u16(p) !in listOf(0, 3)) continue
            if (id in result && u16(p + 4) != 1033) continue
            b.position(start + u16(start + 4) + u16(p + 10))
            result[id] = String(ByteArray(u16(p + 8)).also { b.get(it) }, Charsets.UTF_16BE)
        }
        return result
    }

    fun list() = JSONArray().apply {
        for ((key, font) in fonts) {
            val names = runCatching { names(font) }.getOrDefault(emptyMap())
            val family = names[16] ?: names[1] ?: font.file?.nameWithoutExtension ?: key
            put(JSONObject().put("key", key).put("family", family).put("name", names[4] ?: family)
                .put("weight", font.style.weight).put("italic", font.style.slant != 0)
                .put("index", font.ttcIndex).put("size", font.buffer.capacity()))
        }
    }

    fun read(key: String): ByteArray {
        val b: ByteBuffer = requireNotNull(fonts[key]) { "设备缺少此字体" }.buffer.duplicate()
        b.rewind()
        require(b.remaining() <= 8388608) { "字体超过 8 MiB，请使用 CSS 系统字体名" }
        return ByteArray(b.remaining()).also { b.get(it) }
    }
}

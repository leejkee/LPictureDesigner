package dev.leejkee.lpicture

import android.Manifest
import android.app.Activity
import android.app.Instrumentation
import android.content.ContentValues
import android.content.Intent
import android.content.IntentFilter
import android.graphics.BitmapFactory
import android.net.Uri
import android.provider.MediaStore
import androidx.test.platform.app.InstrumentationRegistry
import android.content.pm.PackageManager
import org.json.JSONArray
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.TimeUnit

@RunWith(AndroidJUnit4::class)
class OfflineTest {
    @Test fun renderWithoutInternet() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        context.getSharedPreferences("settings", 0).edit().clear().commit()
        ActivityScenario.launch(MainActivity::class.java).use { app ->
            fun js(code: String): String {
                val reply = ArrayBlockingQueue<String>(1)
                app.onActivity {
                    assertEquals(PackageManager.PERMISSION_DENIED, it.checkSelfPermission(Manifest.permission.INTERNET))
                    it.gui.evaluateJavascript(code) { value -> reply.offer(value) }
                }
                return reply.poll(5, TimeUnit.SECONDS) ?: error("No response")
            }
            fun waitForPreview() {
                var status = ""
                repeat(120) {
                    status = js("document.querySelector('#status')?.textContent")
                    if (status == "\"渲染完成\"") return
                    if (status == "\"渲染失败\"") error("Rendering failed: " + js("document.querySelector('#status').dataset.error"))
                    Thread.sleep(250)
                }
                error("Preview timeout: $status " + js("document.title + document.body?.innerText.slice(0,120)"))
            }
            waitForPreview()
            fun skipWorkspace() {
                assertEquals("\"选择工作区\"", js("document.querySelector('#title').textContent"))
                js("document.querySelector('#done').click()")
            }
            // Exercise the real picker request and cancel without changing the active document.
            val cancelled = instrumentation.addMonitor(IntentFilter(Intent.ACTION_OPEN_DOCUMENT_TREE),
                Instrumentation.ActivityResult(Activity.RESULT_CANCELED, null), true)
            try {
                js("Array.from(document.querySelectorAll('#panel button')).find(b => b.textContent === '选择工作区目录').click()")
                for (attempt in 1..50) {
                    if (cancelled.hits == 1 && js("!document.querySelector('#panel button:disabled')") == "true") break
                    Thread.sleep(100)
                }
                assertEquals(1, cancelled.hits)
                assertEquals("true", js("document.querySelector('#tools').open && !document.querySelector('#panel button:disabled')"))
            } finally {
                instrumentation.removeMonitor(cancelled)
            }
            skipWorkspace()
            fun toggleScripts() {
                js("document.querySelector('#open-settings').click()")
                assertEquals("false", js("document.querySelector('#settings').hidden"))
                js("document.querySelector('#scripts').click()")
                js("document.querySelector('#back').click()")
                waitForPreview()
                assertEquals("true", js("document.querySelector('#settings').hidden"))
            }
            assertEquals("true", js("document.querySelector('#scripts').checked"))
            toggleScripts()
            app.recreate()
            waitForPreview()
            skipWorkspace()
            assertEquals("false", js("document.querySelector('#scripts').checked"))
            js("""
                (() => {
                  const box = document.querySelector('textarea')
                  box.value = '<!doctype html><body style="margin:0;background:#123456"><div style="width:50vw;height:100vh;background:red"></div><script>document.body.remove()</script>'
                  box.dispatchEvent(new Event('input'))
                  document.querySelector('#save').click()
                  document.querySelector('#toggle').click()
                })()
            """.trimIndent())
            waitForPreview()
            val pixels = js("""
                (() => {
                  const img = document.querySelector('#stage img')
                  const canvas = document.createElement('canvas')
                  canvas.width = img.naturalWidth
                  canvas.height = img.naturalHeight
                  const ctx = canvas.getContext('2d')
                  ctx.drawImage(img, 0, 0)
                  const row = ctx.getImageData(0,1400,1080,1).data
                  return [canvas.width,canvas.height,row.findIndex((v,i)=>i%4===0 && v!==255)/4,...row.slice(270*4,271*4),...row.slice(810*4,811*4)]
                })()
            """.trimIndent())
            val row = JSONArray(pixels)
            assertEquals(1080, row.getInt(0))
            assertEquals(1440, row.getInt(1))
            // WebView 91 at fractional display density rasterizes the midpoint at x=541.
            assertTrue("Unexpected 50vw edge: $pixels", row.getInt(2) in 539..541)
            // Check solid colors inside both regions, away from antialiased boundary pixels.
            assertEquals(listOf(255, 0, 0, 255, 18, 52, 86, 255), (3..10).map { row.getInt(it) })
            assertEquals("true", js("document.querySelector('textarea').hidden"))
            // Substitute the picker result only. Use the real resolver and verify the saved PNG.
            fun export(code: Int, uri: Uri?, expected: String) {
                val filter = IntentFilter(Intent.ACTION_CREATE_DOCUMENT).apply {
                    addCategory(Intent.CATEGORY_OPENABLE)
                    addDataType("image/png")
                }
                val response = Instrumentation.ActivityResult(code, Intent().setData(uri))
                val monitor = instrumentation.addMonitor(filter, response, true)
                try {
                    js("document.querySelector('#export').click()")
                    var last = ""
                    repeat(40) {
                        last = js("document.querySelector('#status').textContent")
                        if (last == org.json.JSONObject.quote(expected)) {
                            assertEquals(1, monitor.hits)
                            assertEquals("false", js("document.querySelector('#export').disabled"))
                            return
                        }
                        Thread.sleep(200)
                    }
                    error("Expected $expected, got $last")
                } finally {
                    instrumentation.removeMonitor(monitor)
                }
            }
            export(Activity.RESULT_CANCELED, null, "已取消导出")
            export(Activity.RESULT_OK, Uri.parse("content://invalid.lpicture/export"), "导出失败，请重试")
            val resolver = context.contentResolver
            val destination = checkNotNull(resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI,
                ContentValues().apply {
                    put(MediaStore.Downloads.DISPLAY_NAME, "lpicture-test.png")
                    put(MediaStore.Downloads.MIME_TYPE, "image/png")
                }))
            try {
                export(Activity.RESULT_OK, destination, "导出成功")
                val bytes = checkNotNull(resolver.openInputStream(destination)).use { it.readBytes() }
                assertArrayEquals(byteArrayOf(-119,80,78,71,13,10,26,10), bytes.copyOf(8))
                val image = BitmapFactory.decodeByteArray(bytes, 0, bytes.size)
                assertEquals(1080, image.width)
                assertEquals(1440, image.height)
                assertEquals(0xffff0000.toInt(), image.getPixel(270, 1400))
                assertEquals(0xff123456.toInt(), image.getPixel(810, 1400))
                image.recycle()
            } finally {
                resolver.delete(destination, null, null)
            }

            fun input(html: String) {
                js("document.querySelector('textarea').value = " + org.json.JSONObject.quote(html) +
                    ";document.querySelector('textarea').dispatchEvent(new Event('input'))")
            }
            toggleScripts()
            assertEquals("true", js("document.querySelector('textarea').hidden"))
            assertEquals("\"已保存到内存\"", js("document.querySelector('#saved').textContent"))
            input("""
              <!doctype html><body style="margin:0"><canvas width="1080" height="2880" style="display:block"></canvas>
              <script>
                let denied = 0
                try { parent.document.title } catch { denied++ }
                try { localStorage.setItem('x','1') } catch { denied++ }
                if (denied === 2 && !window.LPictureAndroid) {
                  const pen = document.querySelector('canvas').getContext('2d')
                  pen.fillStyle = 'red'
                  pen.fillRect(0, 2220, 1080, 660)
                }
              </script>
            """.trimIndent())
            waitForPreview()
            assertEquals("[255,0,0,255]", js("""
              (() => {
                const ctx = document.createElement('canvas').getContext('2d')
                ctx.drawImage(document.querySelector('#stage img'), -540, -1300)
                return [...ctx.getImageData(0,0,1,1).data]
              })()
            """.trimIndent()))
            input("<script>while(true){}</script>")
            var attempts = 0
            while (js("document.querySelector('#status').textContent") != "\"渲染失败\"") {
                if (++attempts > 90) error("Script timeout did not recover")
                Thread.sleep(250)
            }
            input("<!doctype html><body style='margin:0'><div style='height:560px;width:50%;background:red'></div>")
            waitForPreview()
            js("""
                (() => {
                    const el = id => document.getElementById(id)
                    el('options').click()
                    el('width').value = "320"
                    el('height').value = "240"
                    el('scale').value = "2"
                    el('long').checked = el('alpha').checked = true
                    el('apply').click()
                })()
            """.trimIndent())
            fun checkLong() {
                waitForPreview()
                assertEquals("[640,1120,255,0]", js("""
                    (() => {
                        const img = document.querySelector('#stage img')
                        const ctx = document.createElement('canvas').getContext('2d')
                        ctx.drawImage(img,0,-1000)
                        const red = ctx.getImageData(50,0,1,1).data[0]
                        ctx.clearRect(0,0,300,150)
                        ctx.drawImage(img,-450,-1000)
                        return [img.naturalWidth,img.naturalHeight,red,ctx.getImageData(50,0,1,1).data[3]]
                    })()
                """.trimIndent()))
            }
            checkLong()
            toggleScripts()
            checkLong()
            val fonts = dev.leejkee.storage.DeviceFonts()
            val available = fonts.list()
            assertTrue(available.length() > 0)
            val sample = (0 until available.length()).map { available.getJSONObject(it) }.first { it.getInt("size") < 8388608 }
            assertEquals(sample.getInt("size"), fonts.read(sample.getString("key")).size)
        }
    }
}

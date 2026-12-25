package dev.leejkee.lpicture

import android.Manifest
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
            js("document.querySelector('#export').click()")
            assertEquals("\"导出成功\"", js("document.querySelector('#status').textContent"))

            fun input(html: String) {
                js("document.querySelector('textarea').value = " + org.json.JSONObject.quote(html) +
                    ";document.querySelector('textarea').dispatchEvent(new Event('input'))")
            }
            js("document.querySelector('#scripts').click()")
            waitForPreview()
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
            input("<body>recovered</body>")
            waitForPreview()
        }
    }
}

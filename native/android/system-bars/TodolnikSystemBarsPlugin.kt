package com.todolnik.app

import android.content.res.Configuration
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.ColorFilter
import android.graphics.Paint
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.os.Build
import androidx.core.view.WindowCompat
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/** Lies under the transparent system bars: one color at the top of the window, another at the bottom. */
private class BarsBackground : Drawable() {
    private val paint = Paint()
    private var top = 0
    private var bottom = 0

    fun setColors(top: Int, bottom: Int) {
        this.top = top
        this.bottom = bottom
        invalidateSelf()
    }

    override fun draw(canvas: Canvas) {
        val middle = bounds.exactCenterY()
        paint.color = top
        canvas.drawRect(bounds.left.toFloat(), bounds.top.toFloat(), bounds.right.toFloat(), middle, paint)
        paint.color = bottom
        canvas.drawRect(bounds.left.toFloat(), middle, bounds.right.toFloat(), bounds.bottom.toFloat(), paint)
    }

    override fun setAlpha(alpha: Int) = Unit
    override fun setColorFilter(colorFilter: ColorFilter?) = Unit

    @Deprecated("Deprecated in Android", ReplaceWith("PixelFormat.OPAQUE"))
    override fun getOpacity() = PixelFormat.OPAQUE
}

/** Gives the status and navigation bars the colors of the open screen. The page sends them, see utils/barColor.ts. */
@CapacitorPlugin(name = "TodolnikSystemBars")
class TodolnikSystemBarsPlugin : Plugin() {
    private var colors: Pair<Int, Int>? = null

    @PluginMethod
    fun setColors(call: PluginCall) {
        val next = try {
            Color.parseColor(call.getString("top")) to Color.parseColor(call.getString("bottom"))
        } catch (error: RuntimeException) {
            call.reject("Invalid color")
            return
        }
        bridge.executeOnMainThread {
            colors = next
            paintBars()
            call.resolve()
        }
    }

    /** The page has its first screen. Answers when the system splash goes, with the way in dp from the middle of the
     * page to the middle of the screen. */
    @PluginMethod
    fun showPage(call: PluginCall) {
        bridge.executeOnMainThread {
            val page = bridge.webView
            TodolnikSplash.onPageReady(page) {
                val place = IntArray(2).also(page::getLocationInWindow)
                val shift = page.rootView.height / 2f - (place[1] + page.height / 2f)
                call.resolve(JSObject().put("shift", (shift / page.resources.displayMetrics.density).toDouble()))
            }
        }
    }

    // The SystemBars plugin of Capacitor goes back to the colors of the device theme here, before or after this one.
    override fun handleOnConfigurationChanged(newConfig: Configuration) {
        super.handleOnConfigurationChanged(newConfig)
        activity.window.decorView.post { paintBars() }
    }

    @Suppress("DEPRECATION")
    private fun paintBars() {
        val (top, bottom) = colors ?: return
        val window = activity.window
        val decor = window.decorView
        val background = decor.background as? BarsBackground ?: BarsBackground().also {
            // A new background takes away the padding that keeps the page between the bars, and the page would jump.
            val (left, up, right, down) = listOf(decor.paddingLeft, decor.paddingTop, decor.paddingRight, decor.paddingBottom)
            decor.background = it
            decor.setPadding(left, up, right, down)
        }
        background.setColors(top, bottom)
        // Before Android 15 the bars have a color of their own.
        if (Build.VERSION.SDK_INT < 35) {
            window.statusBarColor = top
            window.navigationBarColor = bottom
        }
        // Otherwise the system puts a tint of its own behind the three buttons.
        if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false
        WindowCompat.getInsetsController(window, window.decorView).run {
            isAppearanceLightStatusBars = isLight(top)
            isAppearanceLightNavigationBars = isLight(bottom)
        }
    }

    /** Whether dark icons are easier to see on the color. */
    private fun isLight(color: Int) = Color.luminance(color) > 0.18f
}

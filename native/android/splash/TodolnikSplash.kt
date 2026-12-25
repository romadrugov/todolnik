package com.todolnik.app

import android.animation.ValueAnimator
import android.app.Activity
import android.graphics.Canvas
import android.graphics.ColorFilter
import android.graphics.PixelFormat
import android.graphics.drawable.Drawable
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.webkit.WebView
import androidx.core.content.ContextCompat
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** The last picture of the system splash: the whole logo in the middle of the window. */
private class LogoCover(activity: Activity) : Drawable() {
    private val color = ContextCompat.getColor(activity, R.color.splash_background)
    private val logo = ContextCompat.getDrawable(activity, R.drawable.splash_logo_whole)!!
    private val window: View = activity.window.decorView

    override fun draw(canvas: Canvas) {
        canvas.drawColor(color)
        val left = (window.width - logo.intrinsicWidth) / 2
        val top = (window.height - logo.intrinsicHeight) / 2
        logo.setBounds(left, top, left + logo.intrinsicWidth, top + logo.intrinsicHeight)
        logo.draw(canvas)
    }

    override fun setAlpha(alpha: Int) = Unit
    override fun setColorFilter(colorFilter: ColorFilter?) = Unit

    @Deprecated("Deprecated in Android", ReplaceWith("PixelFormat.OPAQUE"))
    override fun getOpacity() = PixelFormat.OPAQUE
}

/** The start of the app. The system splash stays until the page has its first screen, and always until the logo has
 * unrolled. The same logo then covers the window until the page has drawn itself.
 *
 * The system takes its splash away itself. An exit animation of our own would need a copy of the splash in this app,
 * which comes too late when the first drawing of the page is slow: the copy then covers a page that is already there. */
object TodolnikSplash {
    /** Without an answer from the page, after which the app shows what it has. */
    private const val LIMIT_MS = 6000L
    /** The logo unrolls in 1000 ms. The rest is for a fast start, where this app runs before the logo starts to move,
     * and for a moment with the whole logo. The page then adds the shapes and the name, see components/splash.css. */
    private const val LOGO_MS = 1300L
    /** The most that the page may take to draw a screen that it already has. */
    private const val DRAWING_MS = 2500L
    private var isSystemSplashGone = false
    private var page: WebView? = null
    private var whenShown: (() -> Unit)? = null
    private var uncover = {}

    /** Before `super.onCreate`: the activity gets its usual theme here. */
    @JvmStatic
    fun install(activity: Activity) {
        isSystemSplashGone = false
        page = null
        whenShown = null
        val start = SystemClock.uptimeMillis()
        val isLogoMoving = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && ValueAnimator.areAnimatorsEnabled()
        val logoTime = if (isLogoMoving) LOGO_MS else 0
        activity.installSplashScreen().setKeepOnScreenCondition {
            val time = SystemClock.uptimeMillis() - start
            val isStaying = time < logoTime || (page == null && time < LIMIT_MS)
            if (!isStaying && !isSystemSplashGone) {
                isSystemSplashGone = true
                // Not in the middle of the drawing that asks this.
                activity.window.decorView.post { page?.let(::showDrawn) ?: uncover() }
            }
            isStaying
        }
        val window = activity.window.decorView
        val cover = LogoCover(activity)
        window.overlay.add(cover)
        uncover = {
            window.overlay.remove(cover)
            uncover = {}
        }
    }

    /** The page has its first screen. Calls `whenShown` when it can be seen. */
    fun onPageReady(webView: WebView, whenShown: () -> Unit) {
        this.whenShown = whenShown
        page = webView
        if (isSystemSplashGone) showDrawn(webView)
    }

    private fun showDrawn(webView: WebView) {
        val show = Runnable {
            uncover()
            whenShown?.invoke()
            whenShown = null
        }
        webView.postDelayed(show, DRAWING_MS)
        // The middle of the page is not the middle of the window, where the logo is until now.
        val place = IntArray(2).also(webView::getLocationInWindow)
        val shift = (webView.rootView.height / 2f - (place[1] + webView.height / 2f)) / webView.resources.displayMetrics.density
        webView.evaluateJavascript("document.documentElement.style.setProperty('--sp-shift', '${shift}px')", null)
        webView.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) {
                // The next frame has the page in it.
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) webView.viewTreeObserver.registerFrameCommitCallback { webView.post(show) }
                else webView.postDelayed(show, 100)
                webView.invalidate()
            }
        })
    }
}

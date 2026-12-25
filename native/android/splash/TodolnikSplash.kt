package com.todolnik.app

import android.animation.ValueAnimator
import android.app.Activity
import android.os.Build
import android.os.SystemClock
import android.webkit.WebView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** The system splash. It stays until the page has its first screen, and always until the logo has unrolled.
 *
 * The system takes it away itself. An exit animation of our own would need a copy of the splash in this app, which
 * comes too late when the first drawing of the page is slow: the copy then covers a page that is already there. */
object TodolnikSplash {
    /** Without an answer from the page, after which the app shows what it has. */
    private const val LIMIT_MS = 6000L
    /** The logo unrolls in 1000 ms. The rest is for a fast start, where this app runs before the logo starts to move,
     * and for a moment with the whole logo. The page then adds the shapes and the name, see components/splash.css. */
    private const val LOGO_MS = 1300L
    /** The most that the page may take to prepare a screen that it already has. */
    private const val DRAWING_MS = 500L
    private var isPageDrawn = false
    private var isGone = false
    private var onGone: (() -> Unit)? = null

    /** Before `super.onCreate`: the activity gets its usual theme here. */
    @JvmStatic
    fun install(activity: Activity) {
        isPageDrawn = false
        isGone = false
        onGone = null
        val start = SystemClock.uptimeMillis()
        val isLogoMoving = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && ValueAnimator.areAnimatorsEnabled()
        val logoTime = if (isLogoMoving) LOGO_MS else 0
        activity.installSplashScreen().setKeepOnScreenCondition {
            val time = SystemClock.uptimeMillis() - start
            val isStaying = time < logoTime || (!isPageDrawn && time < LIMIT_MS)
            if (!isStaying) leave()
            isStaying
        }
    }

    private fun leave() {
        isGone = true
        onGone?.invoke()
        onGone = null
    }

    /** Calls `whenGone` when the page can be seen. */
    fun onPageReady(webView: WebView, whenGone: () -> Unit) {
        if (isGone) return whenGone()
        onGone = whenGone
        webView.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
            override fun onComplete(requestId: Long) = show(webView)
        })
        webView.postDelayed({ show(webView) }, DRAWING_MS)
    }

    private fun show(webView: WebView) {
        isPageDrawn = true
        // The condition is read again only when something is drawn.
        webView.invalidate()
    }
}

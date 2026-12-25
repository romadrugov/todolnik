package com.todolnik.app

import android.app.Activity
import android.os.SystemClock
import android.webkit.WebView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** The system splash. It stays until the page has its first screen and the logo has unrolled.
 *
 * The system takes it away itself. An exit animation of our own would need a copy of the splash in this app, which
 * comes too late when the first drawing of the page is slow: the copy then covers a page that is already there. */
object TodolnikSplash {
    /** Without an answer from the page, after which the app shows what it has. */
    private const val LIMIT_MS = 6000L
    /** The logo starts to unroll before this app runs, so it is complete by then. */
    private const val LOGO_MS = 1000L
    /** The most that the page may take to prepare a screen that it already has. */
    private const val DRAWING_MS = 500L
    private var isPageDrawn = false

    /** Before `super.onCreate`: the activity gets its usual theme here. */
    @JvmStatic
    fun install(activity: Activity) {
        isPageDrawn = false
        val start = SystemClock.uptimeMillis()
        activity.installSplashScreen().setKeepOnScreenCondition {
            val time = SystemClock.uptimeMillis() - start
            time < LOGO_MS || (!isPageDrawn && time < LIMIT_MS)
        }
    }

    fun onPageReady(webView: WebView) {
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

package com.todolnik.app

import android.app.Activity
import android.os.SystemClock
import android.webkit.WebView
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** The system splash. It stays until the page has drawn its first screen and the logo has unrolled. */
object TodolnikSplash {
    /** Without an answer from the page, after which the app shows what it has. */
    private const val LIMIT_MS = 6000L
    /** The most that the page may take to draw a screen that it already has. */
    private const val DRAWING_MS = 1000L
    private const val FADE_MS = 200L
    private var page: WebView? = null

    /** Before `super.onCreate`: the activity gets its usual theme here. */
    @JvmStatic
    fun install(activity: Activity) {
        page = null
        val start = SystemClock.uptimeMillis()
        val splash = activity.installSplashScreen()
        splash.setKeepOnScreenCondition { page == null && SystemClock.uptimeMillis() - start < LIMIT_MS }
        splash.setOnExitAnimationListener { provider ->
            // Both are 0 where the logo does not move.
            val logoEnd = provider.iconAnimationStartMillis + provider.iconAnimationDurationMillis
            var isLeaving = false
            val leave = Runnable {
                if (isLeaving) return@Runnable
                isLeaving = true
                provider.view.animate().alpha(0f).setStartDelay((logoEnd - System.currentTimeMillis()).coerceIn(0, 1000))
                    .setDuration(FADE_MS).withEndAction(provider::remove)
            }
            // The page draws only now, under the splash.
            page?.postVisualStateCallback(0, object : WebView.VisualStateCallback() {
                override fun onComplete(requestId: Long) = leave.run()
            })
            provider.view.postDelayed(leave, DRAWING_MS)
        }
    }

    fun onPageReady(webView: WebView) {
        page = webView
    }
}

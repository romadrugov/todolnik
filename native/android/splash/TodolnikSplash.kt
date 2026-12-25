package com.todolnik.app

import android.app.Activity
import android.os.SystemClock
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen

/** The system splash. It stays until the page has drawn its first screen and the logo has unrolled. */
object TodolnikSplash {
    /** Without an answer from the page, after which the app shows what it has. */
    private const val LIMIT_MS = 6000L
    private const val FADE_MS = 200L
    private var isPageReady = false

    /** Before `super.onCreate`: the activity gets its usual theme here. */
    @JvmStatic
    fun install(activity: Activity) {
        isPageReady = false
        val start = SystemClock.uptimeMillis()
        val splash = activity.installSplashScreen()
        splash.setKeepOnScreenCondition { !isPageReady && SystemClock.uptimeMillis() - start < LIMIT_MS }
        splash.setOnExitAnimationListener { provider ->
            // Both are 0 where the logo does not move.
            val left = provider.iconAnimationStartMillis + provider.iconAnimationDurationMillis - System.currentTimeMillis()
            provider.view.animate().alpha(0f).setStartDelay(left.coerceIn(0, 1000)).setDuration(FADE_MS).withEndAction(provider::remove)
        }
    }

    fun onPageReady() {
        isPageReady = true
    }
}

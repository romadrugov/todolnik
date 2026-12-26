package com.todolnik.app

import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.content.res.Configuration
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.graphics.drawable.RippleDrawable
import android.content.res.ColorStateList
import android.os.Bundle
import android.util.Log
import android.view.Gravity
import android.view.View
import android.view.ViewGroup.LayoutParams
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import kotlinx.coroutines.MainScope
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import java.time.LocalDate
import java.time.LocalDateTime

/** Asks which habit a widget is for: when it is put on the home screen, and later from its settings. */
class WidgetHabitActivity : Activity() {
    private val scope = MainScope()
    private var widget = AppWidgetManager.INVALID_APPWIDGET_ID

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        widget = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget)
        val answer = Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget)
        // Going back without a choice takes the new widget away again.
        setResult(RESULT_CANCELED, answer)
        val kind = Widgets.kindOf(this, widget) ?: return finish()

        val state = WidgetStore.state(this, LocalDate.now())
        val isDark = when (state?.theme) {
            "light" -> false
            "dark" -> true
            else -> resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        }
        val palette = WidgetDrawing(this, LocalDateTime.now()).palette(isDark)
        val isSnake = kind == Widgets.Kind.SNAKE
        val isWalk = kind == Widgets.Kind.WALK
        val habits = state?.habits.orEmpty().filter { if (isSnake) it.way != null else !isWalk || it.metric != null }

        val list = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL }
        fun text(text: String, size: Float, color: Int, isBold: Boolean = true) = TextView(this).apply {
            this.text = text
            textSize = size
            setTextColor(color)
            if (isBold) typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        }
        list.addView(text(if (isSnake) "which challenge?" else "which habit?", 28f, palette.onSurface).apply { setPadding(dp(8), dp(24), dp(8), dp(20)) })
        if (habits.isEmpty()) list.addView(text(when {
            state == null || state.isOutdated -> "open todolnik first, then add the widget again"
            isWalk -> "none of your habits counts steps or distance"
            isSnake -> "none of your habits has a challenge"
            else -> "you have no habits yet"
        }, 16f, palette.primary.muted, false).apply { setPadding(dp(8), 0, dp(8), 0) })
        val chosen = WidgetStore.habit(this, widget)
        habits.forEachIndexed { i, habit ->
            val tone = palette.tone(habit.tone)
            val isChosen = habit.id == chosen
            list.addView(text(habit.title, 17f, if (isChosen) tone.onAccent else tone.on).apply {
                gravity = Gravity.CENTER_VERTICAL
                minHeight = dp(60)
                setPadding(dp(20), dp(12), dp(20), dp(12))
                val large = dp(24).toFloat()
                val small = dp(5).toFloat()
                val top = if (i == 0) large else small
                val bottom = if (i == habits.lastIndex) large else small
                val shape = GradientDrawable().apply {
                    setColor(if (isChosen) tone.accent else tone.card)
                    cornerRadii = floatArrayOf(top, top, top, top, bottom, bottom, bottom, bottom)
                }
                background = RippleDrawable(ColorStateList.valueOf(faded(tone.on, .12f)), shape, null)
                setOnClickListener {
                    WidgetStore.chooseHabit(this@WidgetHabitActivity, widget, habit.id)
                    Widgets.update(applicationContext, kind, intArrayOf(widget))
                    setResult(RESULT_OK, answer)
                    if (isWalk) askToCount(habit.metric) else finish()
                }
            }, LinearLayout.LayoutParams(LayoutParams.MATCH_PARENT, LayoutParams.WRAP_CONTENT).apply { bottomMargin = dp(3) })
        }

        val page = ScrollView(this).apply {
            setBackgroundColor(palette.surface)
            clipToPadding = false
            addView(list)
        }
        setContentView(page)
        WindowCompat.setDecorFitsSystemWindows(window, false)
        // From Android 15 on they always are.
        @Suppress("DEPRECATION")
        window.statusBarColor = Color.TRANSPARENT
        @Suppress("DEPRECATION")
        window.navigationBarColor = Color.TRANSPARENT
        WindowCompat.getInsetsController(window, page).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
        ViewCompat.setOnApplyWindowInsetsListener(page) { view: View, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left + dp(16), bars.top, bars.right + dp(16), bars.bottom + dp(16))
            insets
        }
    }

    /** Without the permission the widget shows the steps that the app saw when it was last open. */
    private fun askToCount(metric: String?) {
        scope.launch {
            if (WidgetWalk.needsPermission(applicationContext)) try {
                return@launch startActivityForResult(
                    Intent(this@WidgetHabitActivity, HealthConnectPermissionActivity::class.java).putExtra("metric", metric).putExtra("background", true), 0,
                )
            } catch (error: Exception) {
                Log.w("TodolnikWidgets", "Health Connect did not open", error)
            }
            count()
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onActivityResult(request: Int, result: Int, data: Intent?) = count()

    private fun count() {
        WidgetWalk.count(applicationContext) {}
        finish()
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }

    private fun dp(size: Int) = (size * resources.displayMetrics.density).toInt()

    companion object {
        fun intent(context: Context, widget: Int): Intent = Intent(context, WidgetHabitActivity::class.java)
            .setAction(AppWidgetManager.ACTION_APPWIDGET_CONFIGURE).putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, widget)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
}

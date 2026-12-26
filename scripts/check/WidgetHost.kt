package com.todolnik.app

import android.app.Activity
import android.appwidget.*
import android.content.*
import android.content.res.Configuration
import android.graphics.Color
import android.os.Bundle
import android.util.SizeF
import android.view.ViewGroup
import android.widget.*

/** Temporary: a home screen. `page` is "slot:kind:width:height" rows; "/" starts a new row, "," puts next to it. */
class WidgetHost : Activity() {
    private lateinit var host: AppWidgetHost
    override fun onCreate(saved: Bundle?) { super.onCreate(saved); actionBar?.hide(); host = AppWidgetHost(applicationContext, 7); draw() }
    override fun onNewIntent(i: Intent) { super.onNewIntent(i); setIntent(i); draw() }
    override fun onStart() { super.onStart(); host.startListening() }
    override fun onDestroy() { host.stopListening(); super.onDestroy() }
    private fun walk(steps: Long) = kotlinx.coroutines.runBlocking {
        val end = java.time.Instant.now().minusSeconds(if (steps == 4000L) 1200 else 0); val start = end.minusSeconds(60)
        try {
            androidx.health.connect.client.HealthConnectClient.getOrCreate(this@WidgetHost).insertRecords(listOf(androidx.health.connect.client.records.StepsRecord(
                startTime = start, startZoneOffset = null, endTime = end, endZoneOffset = null, count = steps,
                metadata = androidx.health.connect.client.records.metadata.Metadata.manualEntry())))
            android.util.Log.i("WidgetHost", "walked $steps")
        } catch (e: Exception) { android.util.Log.e("WidgetHost", "no steps", e) }
    }
    private fun draw() {
        if (intent.getBooleanExtra("ask", false)) { intent.removeExtra("ask"); requestPermissions(arrayOf("android.permission.health.WRITE_STEPS", "android.permission.health.READ_STEPS"), 5) }
        intent.getStringExtra("steps")?.let { walk(it.toLong()); intent.removeExtra("steps") }
        val d = resources.displayMetrics.density
        val manager = AppWidgetManager.getInstance(this)
        val prefs = getSharedPreferences("host", 0)
        val dark = resources.configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK == Configuration.UI_MODE_NIGHT_YES
        val column = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setBackgroundColor(Color.parseColor(if (dark) "#173036" else "#c9b79c")); setPadding((16 * d).toInt(), (60 * d).toInt(), 0, 0) }
        for (line in (intent.getStringExtra("page") ?: "").split("/")) {
            val row = LinearLayout(this)
            for (item in line.split(",").filter { it.isNotEmpty() }) {
                val (slot, kind, w, h) = item.split(":")
                val provider = Widgets.Kind.valueOf(kind)
                var id = prefs.getInt(slot, 0)
                if (id == 0) {
                    id = host.allocateAppWidgetId()
                    if (!manager.bindAppWidgetIdIfAllowed(id, ComponentName(this, provider.provider))) { android.util.Log.e("WidgetHost", "not allowed"); continue }
                    prefs.edit().putInt(slot, id).commit()
                    if (manager.getAppWidgetInfo(id).configure != null) {
                        val target = id
                        window.decorView.postDelayed({
                            android.util.Log.i("WidgetHost", "configuring $target")
                            host.startAppWidgetConfigureActivityForResult(this, target, 0, 1, android.app.ActivityOptions.makeBasic().setPendingIntentBackgroundActivityStartMode(android.app.ActivityOptions.MODE_BACKGROUND_ACTIVITY_START_ALLOWED).toBundle())
                        }, 1500)
                        return
                    }
                }
                val view = host.createView(applicationContext, id, manager.getAppWidgetInfo(id))
                view.setPadding(0, 0, 0, 0)
                view.updateAppWidgetSize(Bundle(), listOf(SizeF(w.toFloat(), h.toFloat())))
                row.addView(view, LinearLayout.LayoutParams((w.toInt() * d).toInt(), (h.toInt() * d).toInt()).apply { rightMargin = (16 * d).toInt(); bottomMargin = (16 * d).toInt() })
            }
            column.addView(row)
        }
        setContentView(column, ViewGroup.LayoutParams(-1, -1))
    }
    override fun onActivityResult(a: Int, b: Int, c: Intent?) { super.onActivityResult(a, b, c); android.util.Log.i("WidgetHost", "configured $b"); draw() }
}

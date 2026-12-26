package com.todolnik.app

import android.app.Activity
import android.os.Bundle
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Button
import android.widget.ScrollView

/** Android's Health Connect permission-use link opens this local disclosure. */
class HealthConnectRationaleActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        title = "Todolnik • Health Connect"
        val padding = (24 * resources.displayMetrics.density).toInt()
        val container = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, padding, padding, padding)
            addView(TextView(this@HealthConnectRationaleActivity).apply {
                text = "Health Connect & privacy"
                textSize = 24f
            })
            addView(TextView(this@HealthConnectRationaleActivity).apply {
                text = "\nTodolnik reads steps and distance only for the automatic habits you choose. Daily totals for linked habits are saved in your Todolnik account so your progress is available on your other devices. If you put the walk widget on your home screen and allow it, they are also read while the app is closed, only to show them in the widget. When you link hydration, Todolnik exports only new water entries that you manually record, and can remove its own entries if you undo them. No unrelated health records are read or uploaded.\n\nYou can decline permissions or disconnect in Todolnik or Android Health Connect. Disconnecting stops new synchronization; existing habit history remains in your Todolnik account until you remove it."
                textSize = 16f
            })
            addView(Button(this@HealthConnectRationaleActivity).apply {
                text = "Close"
                setOnClickListener { finish() }
            })
        }
        setContentView(ScrollView(this).apply { addView(container) })
    }
}

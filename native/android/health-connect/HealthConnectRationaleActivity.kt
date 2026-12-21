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
                text = "\nTodolnik requests read access to steps to display your daily count in settings and prepare step goals. This preview does not write health data, upload it to Todolnik servers, or share it with other services. You may refuse access and keep using Todolnik.\n\nTo stop access, choose Disconnect in Todolnik or remove its permissions in Health Connect. No health measurements are retained by Todolnik in this preview."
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

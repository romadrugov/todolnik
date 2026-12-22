package com.todolnik.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.health.connect.client.PermissionController

/** Dedicated lifecycle owner for the official contract (Android 9–13 provider and Android 14+). */
class HealthConnectPermissionActivity : ComponentActivity() {
    private val permissions = registerForActivityResult(PermissionController.createRequestPermissionResultContract()) {
        // The bridge rechecks all granted permissions even if the user cancels.
        setResult(RESULT_OK)
        finish()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) {
            try { permissions.launch(setOf(permissionFor(intent.getStringExtra("metric")) ?: throw IllegalArgumentException("Unknown metric"))) }
            catch (_: Exception) { setResult(RESULT_CANCELED); finish() }
        }
    }
}

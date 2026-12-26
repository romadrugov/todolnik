package com.todolnik.app

import android.content.Context
import android.util.Log
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.HealthConnectFeatures
import androidx.health.connect.client.permission.HealthPermission
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withTimeout
import org.json.JSONObject
import java.time.LocalDate
import kotlin.math.roundToLong

internal const val BACKGROUND_PERMISSION = HealthPermission.PERMISSION_READ_HEALTH_DATA_IN_BACKGROUND

/** Reads steps and distance for the widgets while the app is closed. The page reads and saves them by itself, see
 * context/hooks/useHealthHabitSync.ts, so nothing goes to the server from here. */
object WidgetWalk {
    private const val TAG = "TodolnikWidgets"
    private const val COUNTED = "walked"
    /** As many days back as the page looks. */
    private const val DAYS = 7L
    /** A receiver may work for ten seconds. */
    private const val LIMIT_MS = 8000L

    private fun prefs(context: Context) = context.getSharedPreferences("todolnik-widgets", Context.MODE_PRIVATE)

    fun known(context: Context): Map<String, Double> {
        val counted = JSONObject(prefs(context).getString(COUNTED, null) ?: return emptyMap())
        return counted.keys().asSequence().associateWith { counted.getDouble(it) }
    }

    fun forget(context: Context) = prefs(context).edit().remove(COUNTED).apply()

    private fun client(context: Context) =
        if (HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE) HealthConnectClient.getOrCreate(context) else null

    /** If the phone could count for the widget but has not been allowed to do it with the app closed. */
    suspend fun needsPermission(context: Context): Boolean = try {
        val client = client(context)
        client != null && client.features.getFeatureStatus(HealthConnectFeatures.FEATURE_READ_HEALTH_DATA_IN_BACKGROUND) == HealthConnectFeatures.FEATURE_STATUS_AVAILABLE &&
            BACKGROUND_PERMISSION !in client.permissionController.getGrantedPermissions()
    } catch (error: Exception) {
        Log.w(TAG, "Health Connect does not answer", error)
        false
    }

    /** Draws the widgets again if there is something new. */
    fun count(context: Context, whenDone: () -> Unit) {
        CoroutineScope(Dispatchers.Default).launch {
            try {
                withTimeout(LIMIT_MS) { if (read(context)) Widgets.refresh(context) }
            } catch (error: Exception) {
                Log.w(TAG, "The steps could not be counted", error)
            } finally {
                whenDone()
            }
        }
    }

    private suspend fun read(context: Context): Boolean {
        val today = LocalDate.now()
        val metrics = WidgetStore.state(context, today)?.habits.orEmpty().mapNotNull { it.metric }.distinct()
        val client = client(context) ?: return false
        val granted = client.permissionController.getGrantedPermissions()
        if (metrics.isEmpty() || BACKGROUND_PERMISSION !in granted) return false
        val before = known(context)
        val first = today.minusDays(DAYS - 1)
        val now = before.filterKeys { it >= first.toString() }.toMutableMap()
        for (metric in metrics) if (permissionFor(metric) in granted) for (back in 0 until DAYS) {
            val date = today.minusDays(back)
            val value = dailyTotal(client, metric, date)?.toDouble() ?: continue
            // Kilometers, rounded as on the page.
            now["$date $metric"] = if (metric == "distance") (value / 10).roundToLong() / 100.0 else value
        }
        if (now == before) return false
        prefs(context).edit().putString(COUNTED, JSONObject(now as Map<*, *>).toString()).commit()
        return true
    }
}

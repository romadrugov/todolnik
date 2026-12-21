package com.todolnik.app

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.request.AggregateRequest
import androidx.health.connect.client.time.TimeRangeFilter
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZoneId

internal val STEP_PERMISSION = HealthPermission.getReadPermission(StepsRecord::class)

@CapacitorPlugin(name = "TodolnikHealthConnect")
class TodolnikHealthConnectPlugin : Plugin() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    private fun available() = HealthConnectClient.getSdkStatus(context) == HealthConnectClient.SDK_AVAILABLE

    private suspend fun status(): JSObject {
        val availability = when (HealthConnectClient.getSdkStatus(context)) {
            HealthConnectClient.SDK_AVAILABLE -> "available"
            HealthConnectClient.SDK_UNAVAILABLE_PROVIDER_UPDATE_REQUIRED -> "update_required"
            else -> "unavailable"
        }
        var allowed = false
        var steps: Long? = null
        if (availability == "available") {
            val client = HealthConnectClient.getOrCreate(context)
            allowed = STEP_PERMISSION in client.permissionController.getGrantedPermissions()
            if (allowed) {
                // Use the system aggregate to avoid summing overlapping phone/watch records.
                val zone = ZoneId.systemDefault()
                val day = LocalDate.now(zone)
                try {
                    steps = client.aggregate(AggregateRequest(
                        metrics = setOf(StepsRecord.COUNT_TOTAL),
                        timeRangeFilter = TimeRangeFilter.between(
                            day.atStartOfDay(zone).toInstant(),
                            day.plusDays(1).atStartOfDay(zone).toInstant()
                        )
                    ))[StepsRecord.COUNT_TOTAL]
                } catch (e: CancellationException) { throw e }
                catch (_: Exception) {
                    // Permission may have been revoked while the request was running.
                    allowed = STEP_PERMISSION in client.permissionController.getGrantedPermissions()
                }
            }
        }
        return JSObject().apply {
            put("availability", availability)
            put("stepsAllowed", allowed)
            put("todaySteps", steps ?: JSONObject.NULL)
        }
    }

    private fun respond(call: PluginCall, work: suspend () -> JSObject) {
        scope.launch {
            try { call.resolve(work()) }
            catch (e: CancellationException) { throw e }
            catch (_: Exception) { call.reject("Health Connect unavailable or permission changed", "HEALTH_CONNECT_ERROR") }
        }
    }

    @PluginMethod
    fun getStatus(call: PluginCall) = respond(call) { status() }

    @PluginMethod
    fun requestAccess(call: PluginCall) {
        scope.launch {
            try {
                if (!available()) { call.resolve(status()); return@launch }
                if (STEP_PERMISSION in HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()) {
                    call.resolve(status())
                    return@launch
                }
                startActivityForResult(call, Intent(activity, HealthConnectPermissionActivity::class.java), "onPermissionResult")
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { call.reject("Could not open Health Connect permission screen", "HEALTH_CONNECT_ERROR") }
        }
    }

    @ActivityCallback
    fun onPermissionResult(call: PluginCall?, result: ActivityResult) {
        if (call != null) respond(call) { status() }
    }

    @PluginMethod
    fun disconnect(call: PluginCall) = respond(call) {
        if (available()) HealthConnectClient.getOrCreate(context).permissionController.revokeAllPermissions()
        status()
    }

    @PluginMethod
    fun openSettings(call: PluginCall) {
        scope.launch {
            try {
                activity.startActivity(Intent(HealthConnectClient.ACTION_HEALTH_CONNECT_SETTINGS))
                call.resolve()
            } catch (_: Exception) { call.reject("Could not open Health Connect settings", "HEALTH_CONNECT_ERROR") }
        }
    }

    @PluginMethod
    fun installProvider(call: PluginCall) {
        scope.launch {
            try {
                val uri = Uri.parse("https://play.google.com/store/apps/details?id=com.google.android.apps.healthdata")
                activity.startActivity(Intent(Intent.ACTION_VIEW, uri))
                call.resolve()
            } catch (_: Exception) { call.reject("Could not open Health Connect download", "HEALTH_CONNECT_ERROR") }
        }
    }

    override fun handleOnDestroy() {
        scope.cancel()
        super.handleOnDestroy()
    }
}

package com.todolnik.app

import android.content.Intent
import android.net.Uri
import androidx.activity.result.ActivityResult
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.records.DistanceRecord
import androidx.health.connect.client.records.HydrationRecord
import androidx.health.connect.client.records.metadata.Metadata
import androidx.health.connect.client.units.Volume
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
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId

internal val STEP_PERMISSION = HealthPermission.getReadPermission(StepsRecord::class)
internal val DISTANCE_PERMISSION = HealthPermission.getReadPermission(DistanceRecord::class)
internal val WATER_PERMISSION = HealthPermission.getWritePermission(HydrationRecord::class)
internal fun permissionFor(metric: String?): String? = when (metric) {
    "steps", null -> STEP_PERMISSION
    "distance" -> DISTANCE_PERMISSION
    "water" -> WATER_PERMISSION
    else -> null
}

/** Steps or meters of one day. The system aggregate does not count overlapping records of a phone and a watch twice. */
internal suspend fun dailyTotal(client: HealthConnectClient, metric: String, date: LocalDate): Number? {
    val zone = ZoneId.systemDefault()
    val range = TimeRangeFilter.between(date.atStartOfDay(zone).toInstant(), date.plusDays(1).atStartOfDay(zone).toInstant())
    return if (metric == "steps") client.aggregate(AggregateRequest(setOf(StepsRecord.COUNT_TOTAL), timeRangeFilter = range))[StepsRecord.COUNT_TOTAL]
    else client.aggregate(AggregateRequest(setOf(DistanceRecord.DISTANCE_TOTAL), timeRangeFilter = range))[DistanceRecord.DISTANCE_TOTAL]?.inMeters
}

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
        var distanceAllowed = false
        var waterAllowed = false
        var steps: Long? = null
        if (availability == "available") {
            val client = HealthConnectClient.getOrCreate(context)
            val granted = client.permissionController.getGrantedPermissions()
            allowed = STEP_PERMISSION in granted
            distanceAllowed = DISTANCE_PERMISSION in granted
            waterAllowed = WATER_PERMISSION in granted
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
            put("distanceAllowed", distanceAllowed)
            put("waterAllowed", waterAllowed)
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
                val metric = call.getString("metric") ?: "steps"
                val permission = permissionFor(metric) ?: throw IllegalArgumentException("Unknown metric")
                if (permission in HealthConnectClient.getOrCreate(context).permissionController.getGrantedPermissions()) {
                    call.resolve(status())
                    return@launch
                }
                startActivityForResult(call, Intent(activity, HealthConnectPermissionActivity::class.java).putExtra("metric", metric), "onPermissionResult")
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { call.reject("Could not open Health Connect permission screen", "HEALTH_CONNECT_ERROR") }
        }
    }

    @ActivityCallback
    fun onPermissionResult(call: PluginCall?, result: ActivityResult) {
        if (call != null) respond(call) { status() }
    }

    @PluginMethod
    fun readDaily(call: PluginCall) = respond(call) {
        val metric = call.getString("metric") ?: throw IllegalArgumentException("Missing metric")
        require(metric == "steps" || metric == "distance")
        val date = LocalDate.parse(call.getString("date"))
        require(date <= LocalDate.now())
        val client = HealthConnectClient.getOrCreate(context)
        require(permissionFor(metric) in client.permissionController.getGrantedPermissions())
        val value = dailyTotal(client, metric, date)
        JSObject().apply { put("value", value ?: JSONObject.NULL) }
    }

    @PluginMethod
    fun writeWater(call: PluginCall) = respond(call) {
        val client = HealthConnectClient.getOrCreate(context)
        require(WATER_PERMISSION in client.permissionController.getGrantedPermissions())
        val id = call.getString("id") ?: throw IllegalArgumentException("Missing record ID")
        require(id.matches(Regex("[0-9a-fA-F-]{36}")))
        val deleted = call.getBoolean("deleted", false) == true
        val revision = call.getInt("revision") ?: throw IllegalArgumentException("Missing revision")
        require(revision > 0)
        if (deleted) {
            // Never delete by date or volume; only the stable client ID owned by Todolnik.
            client.deleteRecords(HydrationRecord::class, emptyList(), listOf(id))
        } else {
            val at = Instant.parse(call.getString("at"))
            val ml = call.getDouble("ml") ?: throw IllegalArgumentException("Missing volume")
            require(ml > 0 && ml <= 100000)
            val end = at.plusMillis(1)
            val zone = ZoneId.systemDefault()
            client.insertRecords(listOf(HydrationRecord(
                startTime = at, startZoneOffset = zone.rules.getOffset(at),
                endTime = end, endZoneOffset = zone.rules.getOffset(end),
                volume = Volume.liters(ml / 1000.0),
                metadata = Metadata.manualEntry(clientRecordId = id, clientRecordVersion = revision.toLong())
            )))
        }
        JSObject()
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

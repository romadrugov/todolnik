package com.todolnik.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.PermissionState
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.getcapacitor.annotation.Permission
import com.getcapacitor.annotation.PermissionCallback
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Shows the reminders that the page has planned, see utils/nativeReminders.ts. Only the nearest one has an alarm:
 * when it rings, everything due is shown and the next alarm is set. So the list can be of any length.
 */
object Reminders {
    const val ACTION_ALARM = "com.todolnik.app.REMINDER"
    const val ACTION_DONE = "com.todolnik.app.REMINDER_DONE"
    private const val ACTION_OPEN = "com.todolnik.app.REMINDER_OPEN"
    const val EXTRA_TAG = "reminderTag"
    private const val TAG = "TodolnikReminders"
    private const val RECORDS = "records"
    private const val NOTED = "noted"
    /** Everything up to this moment has been shown. */
    private const val SHOWN_UNTIL = "shownUntil"
    /** A reminder missed while the phone was off is still worth showing for this long. */
    private const val GRACE_MS = 12 * 60 * 60 * 1000L
    private const val NOTIFICATION_ID = 1

    private fun prefs(context: Context) = context.getSharedPreferences("todolnik-reminders", Context.MODE_PRIVATE)

    private fun list(context: Context, key: String) = try {
        JSONArray(prefs(context).getString(key, "[]"))
    } catch (error: Exception) {
        Log.w(TAG, "Unreadable $key", error)
        JSONArray()
    }

    /** Records hold the local time, so a reminder for 09:00 comes at 09:00 in any time zone. */
    private fun timeOf(record: JSONObject): Long? = try {
        LocalDateTime.parse(record.getString("at")).atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
    } catch (error: Exception) {
        Log.w(TAG, "Reminder without a time", error)
        null
    }

    @Synchronized
    fun records(context: Context) = list(context, RECORDS)

    @Synchronized
    fun replace(context: Context, records: JSONArray) {
        // One may be due this very second, with its alarm on the way.
        showDue(context)
        prefs(context).edit().putString(RECORDS, records.toString()).commit()
        setAlarm(context)
    }

    /** Shows what is due and sets the next alarm. Safe to call at any time. */
    @Synchronized
    fun check(context: Context) {
        showDue(context)
        setAlarm(context)
    }

    private fun showDue(context: Context) {
        val now = System.currentTimeMillis()
        // The clock may have been set back.
        val shownUntil = minOf(prefs(context).getLong(SHOWN_UNTIL, now), now)
        for (record in list(context, RECORDS).objects()) {
            val time = timeOf(record) ?: continue
            // Ticked in a widget, and the page has not been open since to take the reminder out.
            val isTicked = WidgetStore.isTicked(context, record.optString("taskId"), record.optString("dueDate"))
            if (time > shownUntil && time <= now && now - time <= GRACE_MS && !isTicked) show(context, record)
        }
        prefs(context).edit().putLong(SHOWN_UNTIL, now).commit()
    }

    private fun setAlarm(context: Context) {
        val manager = context.getSystemService(AlarmManager::class.java)
        val alarm = PendingIntent.getBroadcast(
            context, 0, Intent(context, TodolnikRemindersReceiver::class.java).setAction(ACTION_ALARM),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val now = System.currentTimeMillis()
        val next = list(context, RECORDS).objects().mapNotNull { timeOf(it) }.filter { it > now }.minOrNull()
        if (next == null) return manager.cancel(alarm)
        try {
            if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
                return
            }
        } catch (error: SecurityException) {
            Log.w(TAG, "Exact alarms are not allowed", error)
        }
        // Can be some minutes late.
        manager.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, alarm)
    }

    fun isAllowed(context: Context) = NotificationManagerCompat.from(context).areNotificationsEnabled()

    @SuppressLint("MissingPermission")
    fun show(context: Context, record: JSONObject): Boolean {
        if (!isAllowed(context)) return false
        val isTask = record.optString("group") == "task"
        val channel = if (isTask) "reminders" else "checkin"
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(
            if (isTask) NotificationChannel(channel, "Task reminders", NotificationManager.IMPORTANCE_HIGH)
            else NotificationChannel(channel, "Evening check-in", NotificationManager.IMPORTANCE_DEFAULT)
        )
        val id = record.optString("id")
        val open = PendingIntent.getActivity(
            // Extras do not tell one PendingIntent from another, the action does.
            context, 0, Intent(context, MainActivity::class.java).setAction("$ACTION_OPEN:$id").putExtra(EXTRA_TAG, id)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val body = record.optString("body")
        val notification = NotificationCompat.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_stat_todolnik)
            .setColor(0xFF6750A4.toInt())
            .setContentTitle(record.optString("title"))
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(if (isTask) NotificationCompat.PRIORITY_HIGH else NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(open)
            .setAutoCancel(true)
        if (isTask) {
            val done = Intent(context, TodolnikRemindersReceiver::class.java).setAction(ACTION_DONE)
                .setData(Uri.Builder().scheme("todolnik-reminder").appendPath(id).build())
                .putExtra(EXTRA_TAG, id).putExtra("taskId", record.optString("taskId")).putExtra("dueDate", record.optString("dueDate"))
            notification.addAction(0, "Done", PendingIntent.getBroadcast(context, 0, done, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
            notification.addAction(0, "Open", open)
        }
        NotificationManagerCompat.from(context).notify(id, NOTIFICATION_ID, notification.build())
        return true
    }

    fun hide(context: Context, tag: String) = NotificationManagerCompat.from(context).cancel(tag, NOTIFICATION_ID)

    /** Only the page can save to the server, so a tick waits here until it has done that. */
    @Synchronized
    fun note(context: Context, taskId: String, dueDate: String) {
        val noted = list(context, NOTED)
        noted.put(JSONObject().put("taskId", taskId).put("dueDate", dueDate).put("timestamp", System.currentTimeMillis()))
        prefs(context).edit().putString(NOTED, noted.toString()).commit()
    }

    @Synchronized
    fun noted(context: Context) = list(context, NOTED)

    @Synchronized
    fun forget(context: Context, taskId: String, dueDate: String) {
        val rest = list(context, NOTED).objects().filter { it.optString("taskId") != taskId || it.optString("dueDate") != dueDate }
        prefs(context).edit().putString(NOTED, JSONArray(rest).toString()).commit()
    }
}

/** Alarms, the "Done" button, and the moments when the system forgets alarms: a restart, an update, another clock. */
class TodolnikRemindersReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action == Reminders.ACTION_DONE) {
            val taskId = intent.getStringExtra("taskId") ?: return
            val dueDate = intent.getStringExtra("dueDate") ?: return
            Reminders.note(context, taskId, dueDate)
            Reminders.hide(context, intent.getStringExtra(Reminders.EXTRA_TAG) ?: "")
            Widgets.refresh(context)
            TodolnikRemindersPlugin.onNoted?.invoke()
        } else {
            Reminders.check(context)
        }
    }
}

@CapacitorPlugin(
    name = "TodolnikReminders",
    permissions = [Permission(alias = "notifications", strings = [Manifest.permission.POST_NOTIFICATIONS])],
)
class TodolnikRemindersPlugin : Plugin() {
    companion object {
        /** Set while the page is alive. */
        var onNoted: (() -> Unit)? = null
    }

    override fun load() {
        onNoted = { notifyListeners("noted", JSObject()) }
        Reminders.check(context)
        hideOpened(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        hideOpened(intent)
    }

    /** The system takes a notification away after a tap on it, but not after a tap on its button. */
    private fun hideOpened(intent: Intent?) {
        intent?.getStringExtra(Reminders.EXTRA_TAG)?.let { Reminders.hide(context, it) }
    }

    override fun handleOnDestroy() {
        onNoted = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun read(call: PluginCall) = call.resolve(JSObject().put("records", Reminders.records(context)))

    @PluginMethod
    fun write(call: PluginCall) {
        Reminders.replace(context, call.getArray("records") ?: JSArray())
        call.resolve()
    }

    @PluginMethod
    fun readNoted(call: PluginCall) = call.resolve(JSObject().put("noted", Reminders.noted(context)))

    @PluginMethod
    fun forgetNoted(call: PluginCall) {
        Reminders.forget(context, call.getString("taskId") ?: "", call.getString("dueDate") ?: "")
        call.resolve()
    }

    /** Takes a shown notification away, for a task that is already done. */
    @PluginMethod
    fun hide(call: PluginCall) {
        Reminders.hide(context, call.getString("id") ?: "")
        call.resolve()
    }

    @PluginMethod
    fun showTest(call: PluginCall) {
        val record = JSONObject().put("id", "test").put("group", "test").put("title", "todolnik").put("body", "Notifications work on this device")
        call.resolve(JSObject().put("isShown", Reminders.show(context, record)))
    }

    private fun access(): String = when {
        Reminders.isAllowed(context) -> "granted"
        // Before Android 13 there is no question to ask, only a switch in the settings of the phone.
        Build.VERSION.SDK_INT < 33 -> "denied"
        getPermissionState("notifications") == PermissionState.DENIED || getPermissionState("notifications") == PermissionState.GRANTED -> "denied"
        else -> "default"
    }

    private fun answer(call: PluginCall) = call.resolve(JSObject().put("access", access()))

    @PluginMethod
    fun readAccess(call: PluginCall) = answer(call)

    @PluginMethod
    fun requestAccess(call: PluginCall) {
        if (access() == "default") requestPermissionForAlias("notifications", call, "onAnswer") else answer(call)
    }

    @PermissionCallback
    private fun onAnswer(call: PluginCall) = answer(call)

    @PluginMethod
    fun openSettings(call: PluginCall) {
        activity.startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName))
        call.resolve()
    }
}

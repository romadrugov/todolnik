package com.todolnik.app

import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Paint
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.Log
import android.util.SizeF
import android.view.View
import android.widget.RemoteViews
import android.widget.RemoteViewsService
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.LocalTime
import java.time.ZoneId

/** What the page has told, and what has been marked in the widgets since. Only the page can save to the server, so marks
 * wait here for it. A saved one stays until the page has written the data that has it, or it would vanish in between. */
object WidgetStore {
    private const val TAG = "TodolnikWidgets"
    private const val DATA = "data"
    private const val MARKS = "marks"
    private const val COUNT = "count"
    private const val HABIT = "habit_"
    private const val KEPT_MS = 7 * 24 * 60 * 60 * 1000L

    private fun prefs(context: Context) = context.getSharedPreferences("todolnik-widgets", Context.MODE_PRIVATE)

    @Synchronized
    private fun marks(context: Context): List<JSONObject> = try {
        val since = System.currentTimeMillis() - KEPT_MS
        JSONArray(prefs(context).getString(MARKS, "[]")).objects().filter { it.optLong("at") >= since }
    } catch (error: Exception) {
        Log.w(TAG, "Unreadable marks", error)
        emptyList()
    }

    private fun keep(context: Context, marks: List<JSONObject>) {
        prefs(context).edit().putString(MARKS, JSONArray(marks).toString()).commit()
    }

    @Synchronized
    private fun mark(context: Context, mark: JSONObject) {
        val count = prefs(context).getInt(COUNT, 0) + 1
        prefs(context).edit().putInt(COUNT, count).commit()
        keep(context, marks(context) + mark.put("n", count).put("at", System.currentTimeMillis()))
    }

    fun markTask(context: Context, id: String, date: String, isDone: Boolean) =
        mark(context, JSONObject().put("task", id).put("date", date).put("isDone", isDone))

    /** Without `isDone` it is one more. */
    fun markHabit(context: Context, id: String, date: String, isDone: Boolean?) =
        mark(context, JSONObject().put("habit", id).put("date", date).apply { if (isDone != null) put("isDone", isDone) })

    /** The last word on each task and day that the page has not saved. */
    fun taskMarks(context: Context) = marks(context).filter { it.has("task") }.groupBy { it.getString("task") to it.getString("date") }
        .map { it.value.last() }.filter { !it.optBoolean("sent") }

    fun habitMarks(context: Context) = marks(context).filter { it.has("habit") && !it.optBoolean("sent") }

    @Synchronized
    fun forget(context: Context, isSaved: (JSONObject) -> Boolean) =
        keep(context, marks(context).onEach { if (isSaved(it)) it.put("sent", true) })

    /** False if there is nothing new to show. */
    @Synchronized
    fun write(context: Context, data: String?): Boolean {
        val marks = marks(context)
        if (data == prefs(context).getString(DATA, null) && marks.none { it.optBoolean("sent") }) return false
        prefs(context).edit().putString(DATA, data).commit()
        if (data == null) WidgetWalk.forget(context)
        keep(context, if (data == null) emptyList() else marks.filter { !it.optBoolean("sent") })
        return true
    }

    /** Null while signed out. */
    fun state(context: Context, date: LocalDate): WidgetState? = try {
        val ticked = Reminders.noted(context).objects().map {
            JSONObject().put("task", it.getString("taskId")).put("date", it.getString("dueDate")).put("isDone", true)
        }
        prefs(context).getString(DATA, null)?.let { WidgetState(JSONObject(it), ticked + marks(context), date, WidgetWalk.known(context)) }
    } catch (error: Exception) {
        Log.e(TAG, "Unreadable data", error)
        null
    }

    fun isTicked(context: Context, id: String, date: String) =
        marks(context).lastOrNull { it.optString("task") == id && it.optString("date") == date }?.optBoolean("isDone") == true

    fun habit(context: Context, widget: Int): String? = prefs(context).getString("$HABIT$widget", null)
    fun chooseHabit(context: Context, widget: Int, habit: String?) = prefs(context).edit().putString("$HABIT$widget", habit).apply()
}

/** Draws the widgets. */
object Widgets {
    const val ACTION_REFRESH = "com.todolnik.app.WIDGET_REFRESH"
    const val ACTION_WALK = "com.todolnik.app.WIDGET_WALK"
    const val ACTION_MARK = "com.todolnik.app.WIDGET_MARK"
    private const val ACTION_OPEN = "com.todolnik.app.WIDGET_OPEN"
    const val EXTRA_TARGET = "widgetTarget"
    const val EXTRA_TASK = "task"
    const val EXTRA_HABIT = "habit"
    const val EXTRA_DATE = "date"
    /** Missing for "one more". */
    const val EXTRA_IS_DONE = "isDone"
    const val EXTRA_IS_DARK = "isDark"
    private const val TAG = "TodolnikWidgets"
    /** A task ticked in the widget by time of day stays where it is for so long, then it makes room. */
    private const val FRESH_MS = 2500L

    enum class Kind(val provider: Class<out AppWidgetProvider>, val width: Float, val height: Float) {
        DAY(WidgetDayProvider::class.java, 330f, 380f), TIME(WidgetTimeProvider::class.java, 330f, 180f),
        HABIT(WidgetHabitProvider::class.java, 160f, 180f), SNAKE(WidgetSnakeProvider::class.java, 330f, 180f),
        WALK(WidgetWalkProvider::class.java, 330f, 180f),
    }

    private val fresh = mutableSetOf<String>()

    /** Grows with every drawing. */
    @Volatile var drawings = 0
        private set

    private fun placed(context: Context, kind: Kind): IntArray =
        AppWidgetManager.getInstance(context)?.getAppWidgetIds(ComponentName(context, kind.provider)) ?: IntArray(0)

    fun kindOf(context: Context, id: Int): Kind? {
        val provider = AppWidgetManager.getInstance(context).getAppWidgetInfo(id)?.provider ?: return null
        return Kind.entries.find { it.provider.name == provider.className }
    }

    /** Safe to call at any time. */
    fun refresh(context: Context) {
        // A phone without a launcher for widgets has no manager.
        val placed = Kind.entries.associateWith { placed(context, it) }.filterValues { it.isNotEmpty() }
        setAlarm(context, placed.isNotEmpty())
        placed.forEach { (kind, ids) -> update(context, kind, ids) }
    }

    fun update(context: Context, kind: Kind, ids: IntArray) {
        val manager = AppWidgetManager.getInstance(context) ?: return
        val drawing = WidgetDrawing(context, LocalDateTime.now(), synchronized(fresh) { fresh.toSet() })
        drawings++
        for (id in ids) try {
            manager.updateAppWidget(id, drawing.draw(kind, id, manager.getAppWidgetOptions(id)))
            // From Android 12 on the rows are a part of the widget.
            if (kind == Kind.DAY && Build.VERSION.SDK_INT < 31) {
                manager.notifyAppWidgetViewDataChanged(id, R.id.list_light)
                manager.notifyAppWidgetViewDataChanged(id, R.id.list_dark)
            }
        } catch (error: Exception) {
            Log.e(TAG, "Failed to draw a widget", error)
        }
    }

    /** The next change of the part of the day, or of the day. There is no need to wake the phone for it. */
    fun setAlarm(context: Context, isNeeded: Boolean) {
        val manager = context.getSystemService(AlarmManager::class.java)
        val alarm = PendingIntent.getBroadcast(
            context, 0, Intent(context, TodolnikWidgetsReceiver::class.java).setAction(ACTION_REFRESH),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        setWalkAlarm(context, manager)
        if (!isNeeded) return manager.cancel(alarm)
        val now = LocalDateTime.now()
        val next = now.toLocalDate().atStartOfDay().plusHours(DayPart.at(now.toLocalTime()).until.toLong())
        val at = next.atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
        try {
            if (Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms()) return manager.setExact(AlarmManager.RTC, at, alarm)
        } catch (error: SecurityException) {
            Log.w(TAG, "Exact alarms are not allowed", error)
        }
        manager.set(AlarmManager.RTC, at, alarm)
    }

    /** Counts the steps again from time to time. It does not wake the phone, so it comes when the phone is picked up. */
    private fun setWalkAlarm(context: Context, manager: AlarmManager) {
        val alarm = PendingIntent.getBroadcast(
            context, 0, Intent(context, TodolnikWidgetsReceiver::class.java).setAction(ACTION_WALK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        if (placed(context, Kind.WALK).isEmpty()) return manager.cancel(alarm)
        val every = AlarmManager.INTERVAL_FIFTEEN_MINUTES
        manager.setInexactRepeating(AlarmManager.RTC, System.currentTimeMillis() + every, every, alarm)
    }

    /** Does what a tap on a mark asks for. `whenDone` comes after the last change on the screen. */
    fun mark(context: Context, extras: Bundle, whenDone: () -> Unit = {}) {
        val date = extras.getString(EXTRA_DATE) ?: return whenDone()
        val isDone = if (extras.containsKey(EXTRA_IS_DONE)) extras.getBoolean(EXTRA_IS_DONE) else null
        val task = extras.getString(EXTRA_TASK)
        if (task != null && isDone != null) {
            WidgetStore.markTask(context, task, date, isDone)
            if (isDone) Reminders.hide(context, "$task-$date")
            synchronized(fresh) { if (isDone) fresh.add(task) else fresh.remove(task) }
        } else WidgetStore.markHabit(context, extras.getString(EXTRA_HABIT) ?: return whenDone(), date, isDone)
        refresh(context)
        TodolnikWidgetsPlugin.onMarked?.invoke()
        if (task == null || isDone != true) return whenDone()
        Handler(Looper.getMainLooper()).postDelayed({
            synchronized(fresh) { fresh.remove(task) }
            refresh(context)
            whenDone()
        }, FRESH_MS)
    }

    fun openIntent(context: Context, target: String): Intent = Intent(context, MainActivity::class.java)
        // Extras do not tell one PendingIntent from another, the action does.
        .setAction("$ACTION_OPEN:$target").putExtra(EXTRA_TARGET, target).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)

    fun open(context: Context, target: String): PendingIntent =
        PendingIntent.getActivity(context, 0, openIntent(context, target), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

    fun markExtras(key: String, id: String, date: String, isDone: Boolean?) = Intent().putExtra(key, id).putExtra(EXTRA_DATE, date)
        .apply { if (isDone != null) putExtra(EXTRA_IS_DONE, isDone) }

    fun marking(context: Context, key: String, id: String, date: String, isDone: Boolean?): PendingIntent {
        val intent = markExtras(key, id, date, isDone).setClass(context, TodolnikWidgetsReceiver::class.java).setAction(ACTION_MARK)
            .setData(Uri.Builder().scheme("todolnik-widget").appendPath(key).appendPath(id).appendPath(date).appendPath("$isDone").build())
        return PendingIntent.getBroadcast(context, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    }
}

/** The widgets as they are at one moment. */
class WidgetDrawing(private val context: Context, private val now: LocalDateTime, private val fresh: Set<String> = emptySet()) {
    private val art = WidgetArt(context)
    private val state = WidgetStore.state(context, now.toLocalDate())
    private val today = now.toLocalDate().toString()
    private var rowLimit = ROWS / 2

    fun palette(isDark: Boolean) = Palette(context, state?.accent ?: "violet", state?.isCalm == true, isDark)
    private fun views(layout: Int) = RemoteViews(context.packageName, layout)
    private fun RemoteViews.paint(id: Int, color: Int) = setInt(id, "setColorFilter", color)
    private fun RemoteViews.write(id: Int, text: String, color: Int) {
        setTextViewText(id, text)
        setTextColor(id, color)
    }
    private fun RemoteViews.show(id: Int, isShown: Boolean) = setViewVisibility(id, if (isShown) View.VISIBLE else View.GONE)

    /** After a new drawing the views stay the same ones: a list stays where it was scrolled to, and a tap is not lost. */
    private fun RemoteViews.put(parent: Int, content: RemoteViews, id: Int) =
        if (Build.VERSION.SDK_INT >= 31) addStableView(parent, content, id) else addView(parent, content)

    fun draw(kind: Widgets.Kind, id: Int, options: Bundle): RemoteViews {
        @Suppress("DEPRECATION")
        val sizes = if (Build.VERSION.SDK_INT >= 31) options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES).orEmpty().distinct() else emptyList()
        if (sizes.isNotEmpty() && Build.VERSION.SDK_INT >= 31) {
            val shown = sizes.take(4)
            rowLimit = ROWS / shown.size
            return RemoteViews(shown.associateWith { root(kind, id, it.width, it.height) })
        }
        fun size(key: String, other: Float) = options.getInt(key).takeIf { it > 0 }?.toFloat() ?: other
        return RemoteViews(
            root(kind, id, size(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, kind.width), size(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, kind.height)),
            root(kind, id, size(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, kind.width), size(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, kind.height)),
        )
    }

    /** Light and dark lie in it together, so the system can change them without this app, unless the app has a theme of its own. */
    private fun root(kind: Widgets.Kind, id: Int, width: Float, height: Float) = views(R.layout.widget_root).apply {
        for (isDark in listOf(false, true)) {
            val slot = if (isDark) R.id.dark else R.id.light
            removeAllViews(slot)
            val isChosen = state?.theme == if (isDark) "dark" else "light"
            if (state?.theme == "light" || state?.theme == "dark") show(slot, isChosen)
            if (state?.theme == "light" || state?.theme == "dark") if (!isChosen) continue
            val content = content(kind, id, width, height, isDark)
            put(slot, content, content.layoutId)
        }
    }

    private fun content(kind: Widgets.Kind, id: Int, width: Float, height: Float, isDark: Boolean): RemoteViews {
        val palette = palette(isDark)
        if (state == null || state.isOutdated) return message("open todolnik to see your day", palette.primary, Widgets.open(context, "today"))
        return when (kind) {
            Widgets.Kind.DAY -> day(state, id, width, height, isDark, palette)
            Widgets.Kind.TIME -> time(state, width, height, palette)
            Widgets.Kind.HABIT, Widgets.Kind.SNAKE, Widgets.Kind.WALK -> {
                val habit = state.habits.find { it.id == WidgetStore.habit(context, id) }
                val choose = PendingIntent.getActivity(
                    context, id, WidgetHabitActivity.intent(context, id), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                )
                if (habit == null) message("choose a habit", palette.primary, choose)
                else if (kind == Widgets.Kind.HABIT) habit(habit, width, height, palette)
                else if (kind == Widgets.Kind.WALK) walk(habit, width, height, palette)
                else if (habit.way == null) message("no challenge in ${habit.title}", palette.tone(habit.tone), choose)
                else snake(habit, habit.way, width, height, palette)
            }
        }
    }

    private fun message(text: String, tone: Tone, tap: PendingIntent) = views(R.layout.widget_message).apply {
        paint(R.id.back, tone.card)
        write(R.id.text, text, tone.on)
        setOnClickPendingIntent(R.id.open, tap)
    }

    private fun RemoteViews.add(tone: Tone) {
        paint(R.id.add_back, tone.accent)
        paint(R.id.add_icon, tone.onAccent)
        setOnClickPendingIntent(R.id.add, Widgets.open(context, "new"))
    }

    /** Says that there is nothing to do, and what comes next. */
    private fun free(layout: Int, text: String, note: String, height: Float, tone: Tone) = views(layout).apply {
        paint(R.id.back, tone.item)
        show(R.id.picture, height >= 150)
        if (height >= 150) setImageViewBitmap(R.id.picture, art.rest(tone))
        write(R.id.text, text, tone.on)
        write(R.id.note, note, tone.muted)
        show(R.id.note, note.isNotEmpty())
        setOnClickPendingIntent(R.id.open, Widgets.open(context, "today"))
    }

    private fun day(state: WidgetState, id: Int, width: Float, height: Float, isDark: Boolean, palette: Palette) = views(R.layout.widget_day).apply {
        val tone = palette.primary
        val number = art.number(state.done.toString(), tone.on)
        val room = width - 18 - 14 - 48 - 14 - 14 - number.width / context.resources.displayMetrics.density
        val left = state.total - state.done
        val text = when {
            state.total == 0 -> "free day"
            left == 0 -> "all done!"
            room < 170 -> "of ${state.total} done"
            else -> "of ${state.total} done, $left to go"
        }
        paint(R.id.back, tone.card)
        setImageViewBitmap(R.id.number, number)
        write(R.id.text, text, tone.on)
        setImageViewBitmap(R.id.lane, art.lane(state.done, state.total, room.coerceAtLeast(60f), tone))
        setContentDescription(R.id.open, "${state.done} of ${state.total} done today")
        setOnClickPendingIntent(R.id.open, Widgets.open(context, "stats"))
        add(tone)

        val list = if (isDark) R.id.list_dark else R.id.list_light
        val isEmpty = state.groups.isEmpty()
        show(R.id.list_light, !isDark && !isEmpty)
        show(R.id.list_dark, isDark && !isEmpty)
        show(R.id.empty, isEmpty)
        if (isEmpty) {
            val note = listOf(habitsLeft(state), state.next(null)).filter { it.isNotEmpty() }.joinToString(" · ")
            removeAllViews(R.id.empty)
            put(R.id.empty, free(R.layout.widget_free, if (state.total == 0) "free day" else "no tasks today", note, height - 86, tone), 0)
        }
        // The system would ask WidgetListService itself, but on Android 17 it then mixed up the pictures and kept the old progress.
        if (Build.VERSION.SDK_INT >= 31) setRemoteAdapter(list, RemoteViews.RemoteCollectionItems.Builder().apply {
            rows(isDark, rowLimit).forEachIndexed { i, row -> addItem(i.toLong(), row) }
            setViewTypeCount(ROW_TYPES)
        }.build())
        else @Suppress("DEPRECATION") setRemoteAdapter(list, Intent(context, WidgetListService::class.java).putExtra(Widgets.EXTRA_IS_DARK, isDark)
            .setData(Uri.parse("todolnik-widget://list/$id/$isDark")))
        // The rows add their own extras to it.
        setPendingIntentTemplate(list, PendingIntent.getActivity(
            context, 0, Intent(context, WidgetTapActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or if (Build.VERSION.SDK_INT >= 31) PendingIntent.FLAG_MUTABLE else 0,
        ))
    }

    private fun habitsLeft(state: WidgetState) =
        if (state.habitsLeft == 0) "" else if (state.habitsLeft == 1) "1 habit to go" else "${state.habitsLeft} habits to go"

    /** The rows of the list in the widget of the whole day. Without pictures of their own: they all travel in one message
     * of a limited size. */
    fun rows(isDark: Boolean, limit: Int = 200): List<RemoteViews> {
        if (state == null || state.isOutdated) return emptyList()
        val palette = palette(isDark)
        val finish = if (state.groups.isEmpty() || state.groups.any { it.done < it.tasks.size }) emptyList() else listOf(views(R.layout.widget_finish).apply {
            val tone = palette.primary
            val habits = habitsLeft(state)
            paint(R.id.back, tone.item)
            paint(R.id.check_back, tone.accent)
            paint(R.id.check_tick, tone.onAccent)
            write(R.id.text, if (habits.isEmpty()) "all done for today" else "all tasks are done", tone.on)
            val note = listOf(habits, state.next(null)).filter { it.isNotEmpty() }.joinToString(" · ")
            write(R.id.note, note, tone.muted)
            show(R.id.note, note.isNotEmpty())
            setOnClickFillInIntent(R.id.open, Intent().putExtra(Widgets.EXTRA_TARGET, "today"))
        })
        val rows = finish + groupRows(state, palette)
        if (rows.size <= limit) return rows
        return rows.take(limit - 1) + views(R.layout.widget_more).apply {
            write(R.id.text, "more in todolnik", palette.primary.on)
            setOnClickFillInIntent(R.id.text, Intent().putExtra(Widgets.EXTRA_TARGET, "today"))
        }
    }

    private fun groupRows(state: WidgetState, palette: Palette) =
        state.groups.flatMap { group ->
            val tone = palette.tone(group.tone)
            listOf(views(R.layout.widget_group).apply {
                paint(R.id.back, tone.card)
                write(R.id.name, group.name, tone.on)
                write(R.id.count, count(group.done, group.tasks.size), tone.muted)
                setOnClickFillInIntent(R.id.open, Intent().putExtra(Widgets.EXTRA_TARGET, "today"))
            }) + group.tasks.mapIndexed { i, task ->
                val isLast = i == group.tasks.lastIndex
                row(task, tone, palette, isLast).apply {
                    setViewPadding(R.id.row, 0, 0, 0, pixels(if (isLast) 8 else 3))
                    setOnClickFillInIntent(R.id.name, Intent().putExtra(Widgets.EXTRA_TARGET, "task:${task.id}"))
                    setOnClickFillInIntent(R.id.check, if (task.isReadOnly) Intent().putExtra(Widgets.EXTRA_TARGET, "task:${task.id}")
                        else Widgets.markExtras(Widgets.EXTRA_TASK, task.id, today, !task.isDone))
                }
            }
        }

    private fun pixels(size: Int) = (size * context.resources.displayMetrics.density).toInt()
    private fun count(done: Int, total: Int) = if (done == total) "all done" else "$done of $total"

    private fun row(task: TaskView, tone: Tone, palette: Palette, isLast: Boolean, layout: Int = R.layout.widget_task) = views(layout).apply {
        val back = if (task.isDone) tone.card else tone.item
        setImageViewResource(R.id.back, if (isLast) R.drawable.widget_bottom else R.drawable.widget_middle)
        paint(R.id.back, back)
        setImageViewResource(R.id.check_back, if (task.isDone) R.drawable.widget_done else if (task.isUrgent) R.drawable.widget_urgent else R.drawable.widget_open)
        paint(R.id.check_back, if (task.isDone) tone.accent else if (task.isUrgent) palette.urgent else tone.muted)
        show(R.id.check_tick, task.isDone)
        paint(R.id.check_tick, tone.onAccent)
        setContentDescription(R.id.check, if (task.isReadOnly) task.title else if (task.isDone) "undo: ${task.title}" else "complete: ${task.title}")
        write(R.id.name, task.title, if (task.isDone) mix(tone.on, back, .72f) else tone.on)
        setInt(R.id.name, "setPaintFlags", Paint.ANTI_ALIAS_FLAG or if (task.isDone) Paint.STRIKE_THRU_TEXT_FLAG else 0)
        show(R.id.time_box, task.time != null)
        write(R.id.time, task.time ?: "", tone.muted)
        paint(R.id.time_icon, tone.muted)
        show(R.id.due_box, task.dueText != null)
        write(R.id.due, task.dueText ?: "", tone.onAccent)
        paint(R.id.due_icon, tone.onAccent)
        paint(R.id.due_back, tone.accent)
    }

    private fun time(state: WidgetState, width: Float, height: Float, palette: Palette) = views(R.layout.widget_time).apply {
        val part = state.part(now.toLocalTime(), fresh)
        val tone = palette.tone(part.part.tone)
        val count = if (part.tasks.isEmpty()) "nothing planned" else count(part.done, part.tasks.size)
        paint(R.id.back, tone.card)
        setImageViewBitmap(R.id.badge, art.badge(part.part, tone))
        write(R.id.name, part.part.title, tone.on)
        write(R.id.count, if (part.isAnyTime) "any time · $count" else count, tone.muted)
        show(R.id.chip_box, part.earlier > 0 && width >= 260)
        paint(R.id.chip_back, tone.track)
        write(R.id.chip, "${part.earlier} earlier", tone.on)
        setOnClickPendingIntent(R.id.open, Widgets.open(context, "today"))
        add(tone)

        val room = ((height - 60) / 48).toInt().coerceIn(1, 8)
        val tasks = part.tasks.take(room)
        var slots = 0
        removeAllViews(R.id.rows)
        fun slot(content: RemoteViews) = put(R.id.rows, views(R.layout.widget_slot).apply {
            removeAllViews(R.id.slot)
            put(R.id.slot, content, content.layoutId)
        }, slots++)
        tasks.forEachIndexed { i, task ->
            slot(row(task, tone, palette, i == room - 1, R.layout.widget_task_tall).apply {
                val open = Widgets.open(context, "task:${task.id}")
                setOnClickPendingIntent(R.id.name, open)
                setOnClickPendingIntent(R.id.check, if (task.isReadOnly) open else Widgets.marking(context, Widgets.EXTRA_TASK, task.id, today, !task.isDone))
            })
        }
        if (tasks.isEmpty()) return@apply slot(free(R.layout.widget_free_bottom, "free ${part.part.title}", state.next(now.toLocalTime()), height - 60, tone))
        val next = if (part.done == part.tasks.size) state.next(now.toLocalTime()) else ""
        // An empty tile keeps the rest of the place, so the rows are always of one height.
        for (i in tasks.size until room) slot(views(if (i == room - 1) R.layout.widget_rest else R.layout.widget_rest_middle).apply {
            paint(R.id.back, tone.item)
            write(R.id.text, if (i == tasks.size) next else "", tone.muted)
            setOnClickPendingIntent(R.id.open, Widgets.open(context, "today"))
        })
    }

    private fun RemoteViews.fire(habit: HabitView, tone: Tone) {
        show(R.id.fire_box, habit.fire.isNotEmpty())
        paint(R.id.fire_back, tone.track)
        write(R.id.fire, "🔥 ${habit.fire}", tone.on)
    }

    private fun habit(habit: HabitView, width: Float, height: Float, palette: Palette) = views(R.layout.widget_habit).apply {
        val tone = palette.tone(habit.tone)
        val open = Widgets.open(context, "habit:${habit.id}")
        paint(R.id.back, tone.card)
        write(R.id.name, habit.title, tone.on)
        setOnClickPendingIntent(R.id.open, open)
        val room = height - 24 - 22
        if (habit.isAvoid) {
            show(R.id.fire_box, false)
            setImageViewBitmap(R.id.button, art.streak(habit, tone, minOf(width - 24, room - 6).coerceIn(40f, 170f)))
            setContentDescription(R.id.button, "${habit.title}, ${habit.fire}")
            return@apply
        }
        fire(habit, tone)
        setImageViewBitmap(R.id.button, art.drop(habit, tone, minOf(width - 24, room - 12 - if (habit.fire.isEmpty()) 0 else 28).coerceIn(40f, 130f)))
        setContentDescription(R.id.button, if (!habit.isDone) "mark ${habit.title}" else if (habit.tap == "tick") "undo ${habit.title}" else "${habit.title}, done")
        setOnClickPendingIntent(R.id.button, when {
            !habit.isScheduled || habit.tap == "open" || (habit.tap == "add" && habit.isDone) -> open
            else -> Widgets.marking(context, Widgets.EXTRA_HABIT, habit.id, today, if (habit.tap == "add") null else !habit.isDone)
        })
    }

    private fun snake(habit: HabitView, way: WayView, width: Float, height: Float, palette: Palette) = views(R.layout.widget_snake).apply {
        val tone = palette.tone(habit.tone)
        paint(R.id.back, tone.card)
        write(R.id.name, habit.title, tone.on)
        fire(habit, tone)
        setImageViewBitmap(R.id.way, art.way(way, habit.isAvoid, tone, minOf(width - 32, (height - 14 - 28 - 8) * 334 / 126).coerceAtLeast(80f)))
        setContentDescription(R.id.open, "${habit.title}, ${habit.fire}")
        setOnClickPendingIntent(R.id.open, Widgets.open(context, "habit:${habit.id}"))
    }

    private fun walk(habit: HabitView, width: Float, height: Float, palette: Palette) = views(R.layout.widget_walk).apply {
        val tone = palette.tone(habit.tone)
        val isNarrow = width < 260
        val goal = if (isNarrow) WidgetArt.amount(habit.target) else "${WidgetArt.full(habit.target)} ${habit.unit}"
        paint(R.id.back, tone.card)
        // In a low widget the number stands next to the name, so that there is a place to walk.
        val isLow = height < 150
        val value = WidgetArt.full(habit.value)
        write(R.id.name, if (isLow) "${habit.title} · $value" else habit.title, tone.on)
        fire(habit, tone)
        if (isNarrow) show(R.id.fire_box, false)
        show(R.id.amount, !isLow)
        setImageViewBitmap(R.id.number, art.number(value, tone.on, if (isNarrow) 26f else 36f))
        write(R.id.text, if (habit.isScheduled) "of $goal" else "${habit.unit} · rest day", tone.on)
        val room = (height - 14 - 28 - 12 - if (isLow) 0 else 42).coerceAtLeast(20f)
        // Smaller together with its height, so it keeps to the whole width.
        setImageViewBitmap(R.id.way, art.walk(habit, tone, (width - 32) * maxOf(1f, WidgetArt.WALK_HEIGHT / room)))
        setContentDescription(R.id.open, "${habit.title}, ${WidgetArt.full(habit.value)} of ${WidgetArt.full(habit.target)} ${habit.unit}")
        setOnClickPendingIntent(R.id.open, Widgets.open(context, "habit:${habit.id}"))
    }

    private companion object {
        /** Together with their copies for the other theme and size they fit into one message. */
        const val ROWS = 80
        const val ROW_TYPES = 4
    }
}

abstract class WidgetProvider(private val kind: () -> Widgets.Kind) : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        Widgets.setAlarm(context, true)
        Widgets.update(context, kind(), ids)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) =
        Widgets.update(context, kind(), intArrayOf(id))

    override fun onDeleted(context: Context, ids: IntArray) = ids.forEach { WidgetStore.chooseHabit(context, it, null) }

    /** After a move to another phone the widgets have other numbers. */
    override fun onRestored(context: Context, oldIds: IntArray, newIds: IntArray) {
        val habits = oldIds.map { WidgetStore.habit(context, it) }
        newIds.forEachIndexed { i, id -> WidgetStore.chooseHabit(context, id, habits[i]) }
    }
}
class WidgetDayProvider : WidgetProvider({ Widgets.Kind.DAY })
class WidgetTimeProvider : WidgetProvider({ Widgets.Kind.TIME })
class WidgetHabitProvider : WidgetProvider({ Widgets.Kind.HABIT })
class WidgetSnakeProvider : WidgetProvider({ Widgets.Kind.SNAKE })
class WidgetWalkProvider : WidgetProvider({ Widgets.Kind.WALK }) {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        super.onUpdate(context, manager, ids)
        val work = goAsync()
        WidgetWalk.count(context) { work.finish() }
    }
}

/** Taps on marks, the change of the part of the day, another clock and an update of the app. */
class TodolnikWidgetsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Widgets.ACTION_MARK && intent.action != Widgets.ACTION_WALK) return Widgets.refresh(context)
        val work = goAsync()
        if (intent.action == Widgets.ACTION_WALK) return WidgetWalk.count(context) { work.finish() }
        Widgets.mark(context, intent.extras ?: Bundle()) { work.finish() }
    }
}

/** Rows of a list have one intent for all their taps, and only an activity may open the app from there. It is never seen. */
class WidgetTapActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val target = intent.getStringExtra(Widgets.EXTRA_TARGET)
        if (target != null) startActivity(Widgets.openIntent(this, target))
        else Widgets.mark(applicationContext, intent.extras ?: Bundle())
        finish()
    }
}

/** For Android up to 11, see WidgetDrawing.day. */
class WidgetListService : RemoteViewsService() {
    override fun onGetViewFactory(intent: Intent) = object : RemoteViewsFactory {
        private var rows = emptyList<RemoteViews>()
        private var drawing = -1

        override fun onCreate() = Unit
        override fun onDestroy() = Unit
        override fun onDataSetChanged() {
            drawing = Widgets.drawings
            rows = WidgetDrawing(applicationContext, LocalDateTime.now()).rows(intent.getBooleanExtra(Widgets.EXTRA_IS_DARK, false))
        }
        /** The first question of a home screen that shows the list. If this list was hidden till now, as the one of the other
         * theme is, nobody has asked for its new rows. */
        override fun getCount(): Int {
            if (drawing != Widgets.drawings) onDataSetChanged()
            return rows.size
        }
        override fun getViewAt(position: Int): RemoteViews? = rows.getOrNull(position)
        // Nothing instead of the word "Loading".
        override fun getLoadingView() = RemoteViews(packageName, R.layout.widget_root)
        override fun getViewTypeCount() = 5
        override fun getItemId(position: Int) = position.toLong()
        override fun hasStableIds() = false
    }
}

@CapacitorPlugin(name = "TodolnikWidgets")
class TodolnikWidgetsPlugin : Plugin() {
    companion object {
        /** Set while the page is alive. */
        var onMarked: (() -> Unit)? = null
    }
    private var target: String? = null

    override fun load() {
        onMarked = { notifyListeners("marked", JSObject()) }
        readTarget(activity.intent)
    }

    override fun handleOnNewIntent(intent: Intent) {
        super.handleOnNewIntent(intent)
        if (readTarget(intent)) notifyListeners("opened", JSObject())
    }

    private fun readTarget(intent: Intent?): Boolean {
        // Opened from the list of recent apps, with the intent of days ago.
        if (intent == null || intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return false
        target = intent.getStringExtra(Widgets.EXTRA_TARGET) ?: return false
        intent.removeExtra(Widgets.EXTRA_TARGET)
        return true
    }

    override fun handleOnDestroy() {
        onMarked = null
        super.handleOnDestroy()
    }

    @PluginMethod
    fun write(call: PluginCall) {
        if (WidgetStore.write(context, call.getObject("data")?.toString())) Widgets.refresh(context)
        call.resolve()
    }

    private fun answer(call: PluginCall, marks: List<JSONObject>) = call.resolve(JSObject().put("marks", JSONArray(marks)))

    @PluginMethod
    fun readTaskMarks(call: PluginCall) = answer(call, WidgetStore.taskMarks(context).map {
        JSONObject().put("taskId", it.getString("task")).put("dueDate", it.getString("date")).put("isDone", it.getBoolean("isDone"))
    })

    @PluginMethod
    fun forgetTaskMark(call: PluginCall) {
        val isDone = call.getBoolean("isDone") ?: true
        // Another tap may have come while the page was saving this one.
        val isLast = WidgetStore.taskMarks(context).any { it.isFor(call) && it.getBoolean("isDone") == isDone }
        if (isLast) WidgetStore.forget(context) { it.isFor(call) }
        call.resolve()
    }

    private fun JSONObject.isFor(call: PluginCall) = optString("task") == call.getString("taskId") && optString("date") == call.getString("dueDate")

    @PluginMethod
    fun readHabitMarks(call: PluginCall) = answer(call, WidgetStore.habitMarks(context).map {
        JSONObject().put("n", it.getInt("n")).put("habitId", it.getString("habit")).put("date", it.getString("date"))
            .apply { if (it.has("isDone")) put("isDone", it.getBoolean("isDone")) }
    })

    @PluginMethod
    fun forgetHabitMarks(call: PluginCall) {
        val saved = call.getArray("marks").let { marks -> (0 until marks.length()).map { marks.getInt(it) } }
        WidgetStore.forget(context) { it.getInt("n") in saved }
        call.resolve()
    }

    @PluginMethod
    fun takeTarget(call: PluginCall) {
        call.resolve(JSObject().apply { target?.let { put("target", it) } })
        target = null
    }
}

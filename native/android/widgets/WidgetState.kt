package com.todolnik.app

import org.json.JSONArray
import org.json.JSONObject
import java.time.LocalDate
import java.time.LocalTime
import java.time.temporal.ChronoUnit

internal fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull { optJSONObject(it) }

data class TaskView(
    val id: String, val title: String, val listId: String, val time: String?, val dueText: String?,
    val isUrgent: Boolean, val isReadOnly: Boolean, val isDone: Boolean, val isFull: Boolean,
)

/** A list of the day with its tasks. */
data class GroupView(val name: String, val tone: String, val tasks: List<TaskView>) {
    val done get() = tasks.count { it.isFull }
}

/** The part of the day that it is, in the words and shapes of components/feed/TimeGroup.tsx. */
enum class DayPart(val title: String, val tone: String, val from: Int, val until: Int) {
    MORNING("morning", "amber", 0, 12), AFTERNOON("afternoon", "orange", 12, 18), EVENING("evening", "indigo", 18, 24);

    companion object {
        fun at(time: LocalTime) = entries.first { time.hour < it.until }
    }
}

data class PartView(val part: DayPart, val isAnyTime: Boolean, val tasks: List<TaskView>, val earlier: Int) {
    val done get() = tasks.count { it.isFull }
}

/** Where today is on the way of a challenge; see getChallenge in utils/habitChallenge.ts. */
data class WayView(val total: Int, val walked: Int, val today: Int?, val state: State) {
    enum class State { COUNTED, OPEN, SLIP }
}

data class HabitView(
    val id: String, val title: String, val tone: String, val isAvoid: Boolean, val tap: String, val isScheduled: Boolean,
    val value: Double, val target: Double, val isTime: Boolean, val isDone: Boolean, val isSlip: Boolean,
    /** "day 14/30" during a challenge, else the streak. Empty when there is none. */
    val fire: String, val way: WayView?,
    /** Steps or kilometers that the phone counts, or null. */
    val metric: String?, val unit: String,
) {
    val isCounted get() = target > 1 || tap == "add"
    val fraction get() = if (isScheduled) (value / target).coerceIn(0.0, 1.0) else 0.0
}

/**
 * What the page has told about the days (utils/widgetData.ts), with everything marked in the widgets since.
 * Knows nothing about Android, so it can be checked on its own.
 */
class WidgetState(
    private val data: JSONObject, private val marks: List<JSONObject>, private val date: LocalDate,
    /** What the phone has counted since, by day and metric; see WidgetWalk. */
    private val walked: Map<String, Double> = emptyMap(),
) {
    private val today = date.toString()
    private val firstDay = data.getString("today")
    private val day = data.getJSONArray("days").objects().find { it.getString("date") == today }

    /** The page has not been open for so long that it knows nothing about this day. */
    val isOutdated get() = day == null
    val theme: String get() = data.optString("theme")
    val accent: String get() = data.optString("accent")
    val isCalm get() = data.optBoolean("isCalm")

    private fun ticks(taskId: String) = marks.filter { it.optString("task") == taskId }

    /** In the order of the feed. */
    private val tasks: List<TaskView> = day?.getJSONArray("items").objects().mapNotNull { item ->
        val id = item.getString("id")
        val task = data.getJSONObject("tasks").optJSONObject(id) ?: return@mapNotNull null
        // It would have stayed only if it had not been done.
        if (item.optBoolean("isCarried") && ticks(id).filter { it.getString("date") < today }.groupBy { it.getString("date") }.any { it.value.last().getBoolean("isDone") }) return@mapNotNull null
        val tick = ticks(id).lastOrNull { it.getString("date") == today }?.getBoolean("isDone")
        val isDone = tick ?: item.optBoolean("isDone")
        val late = task.optString("deadline").ifEmpty { null }?.let { ChronoUnit.DAYS.between(LocalDate.parse(it), date) } ?: -1
        TaskView(
            id, task.getString("title"), task.getString("list"), task.optString("time").ifEmpty { null },
            if (isDone || late < 0) null else if (late == 0L) "last day" else if (late == 1L) "1 day late" else "$late days late",
            task.optBoolean("isUrgent"), task.optBoolean("isReadOnly"), isDone,
            if (tick == null || tick == item.optBoolean("isDone")) item.optBoolean("isFull") else tick && !item.optBoolean("staysOpen"),
        )
    }

    val groups: List<GroupView> = tasks.groupBy { it.listId }.map { (id, items) ->
        val list = data.getJSONObject("lists").getJSONObject(id)
        GroupView(list.getString("name"), list.getString("tone"), items)
    }

    /** `fresh` are ticked just now and keep their place for a moment, the other done ones go last. */
    fun part(time: LocalTime, fresh: Set<String> = emptySet()): PartView {
        val part = DayPart.at(time)
        fun TaskView.isIn(part: DayPart) = this.time != null && this.time >= hour(part.from) && this.time < hour(part.until)
        val own = tasks.filter { it.isIn(part) }
        val shown = own.ifEmpty { tasks.filter { it.time == null } }
        return PartView(
            part, own.isEmpty() && shown.isNotEmpty(),
            shown.sortedWith(compareBy({ it.isDone && it.id !in fresh }, { it.time ?: "" })),
            tasks.count { it.time != null && it.time < hour(part.from) && !it.isFull },
        )
    }

    /** What comes after everything shown is done: a later task of today, or the plans for tomorrow. */
    fun next(time: LocalTime?): String {
        val from = if (time == null) null else hour(DayPart.at(time).until)
        val task = if (from == null) null else tasks.filter { it.time != null && it.time >= from && !it.isFull }.minByOrNull { it.time!! }
        if (task != null) return "next at ${task.time}: ${task.title}"
        val count = data.getJSONArray("days").objects().find { it.getString("date") == date.plusDays(1).toString() }
            ?.getJSONArray("items").objects().count { !it.optBoolean("isCarried") }
        return if (count == 0) "" else if (count == 1) "1 task tomorrow" else "$count tasks tomorrow"
    }

    private fun hour(hour: Int) = "%02d:00".format(java.util.Locale.ROOT, hour)

    val habits: List<HabitView> = if (day == null) emptyList() else data.getJSONArray("habits").objects().map(::habit)

    /** Avoid habits are not counted. */
    private val counted = habits.filter { !it.isAvoid && it.isScheduled }
    val total = tasks.size + counted.size
    val done = tasks.count { it.isFull } + counted.count { it.isDone }
    val habitsLeft = counted.count { !it.isDone }

    /** The value of a day with the marks in it. */
    private fun valueOn(habit: JSONObject, on: String): Double {
        val own = marks.filter { it.optString("habit") == habit.getString("id") && it.getString("date") == on }
        val start = if (on == firstDay) habit.optDouble("value", 0.0) else 0.0
        val counted = walked["$on ${habit.optString("metric")}"]
        if (counted != null) return maxOf(start, counted)
        return own.fold(start) { value, mark -> if (mark.has("isDone")) (if (mark.getBoolean("isDone")) 1.0 else 0.0) else value + 1 }
    }

    private fun habit(habit: JSONObject): HabitView {
        val target = habit.getDouble("target")
        val isAvoid = habit.optBoolean("isAvoid")
        val days = habit.getJSONArray("days").let { days -> (0 until days.length()).map { days.getString(it) } }
        val challenge = habit.optJSONObject("challenge")
        val resets = challenge?.optBoolean("resets") == true
        fun isSlip(on: String) = isAvoid && on == firstDay && habit.optBoolean("isSlip")
        fun isKept(on: String) = if (isAvoid) !isSlip(on) else valueOn(habit, on) >= target

        var streak = habit.getInt("streak")
        var completed = challenge?.getInt("completed") ?: 0
        // A slip belongs to the streak that it ends: the next one starts on the next day when the habit is on.
        var isOver = habit.optBoolean("isOver")
        fun count(isCounted: Boolean) { streak = (if (isOver) 0 else streak) + if (isCounted) 1 else 0; isOver = false }
        for (on in days.filter { it < today }) {
            count(isAvoid || isKept(on))
            if (isKept(on)) completed++ else { isOver = true; if (resets) completed = 0 }
        }
        val isScheduled = today in days
        val isCounted = isScheduled && isKept(today)
        if (isScheduled) count(isAvoid || isCounted) else if (!isAvoid && isOver) streak = 0
        if (isCounted) completed++

        val total = challenge?.getInt("total") ?: 0
        val isUnderway = challenge != null && completed < total
        val number = if (isCounted) completed else completed + 1
        val way = if (challenge == null) null else WayView(
            total, minOf(if (isSlip(today)) number else completed, total), if (isScheduled && number <= total) number else null,
            if (isSlip(today)) WayView.State.SLIP else if (isCounted) WayView.State.COUNTED else WayView.State.OPEN,
        )
        return HabitView(
            habit.getString("id"), habit.getString("title"), habit.getString("tone"), isAvoid, habit.getString("tap"), isScheduled,
            valueOn(habit, today), target, habit.optBoolean("isTime"), !isAvoid && isCounted, isSlip(today),
            if (isUnderway) "day ${maxOf(1, if (isScheduled) number else completed).coerceAtMost(total)}/$total" else if (streak > 0) "$streak" else "",
            way, habit.optString("metric").ifEmpty { null }, habit.optString("unit"),
        )
    }
}

package com.todolnik.app

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PathMeasure
import android.graphics.RectF
import android.graphics.Typeface
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.PathParser
import org.json.JSONObject
import java.util.Locale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.roundToInt
import kotlin.math.sin

/** The colors of a card, as in components/feed/generated.css. */
class Tone(val card: Int, val item: Int, val on: Int, val muted: Int, val accent: Int, val onAccent: Int, val track: Int)

fun mix(over: Int, under: Int, share: Float): Int {
    fun part(shift: Int) = (((over shr shift) and 255) * share + ((under shr shift) and 255) * (1 - share)).roundToInt() shl shift
    return Color.BLACK or part(16) or part(8) or part(0)
}
fun faded(color: Int, share: Float) = (color and 0xFFFFFF) or ((share * 255).roundToInt() shl 24)

/** One theme of the app with its accent and look. The file is made by scripts/patch-android-widgets.mjs from the styles of the page. */
class Palette(context: Context, accent: String, private val isCalm: Boolean, isDark: Boolean) {
    private val mode = if (isDark) "dark" else "light"
    private val all = load(context)
    private val roles = all.getJSONObject("accents").run { optJSONObject(accent) ?: getJSONObject("violet") }.getJSONObject(mode)
    val urgent = Color.parseColor(if (isDark) "#ffb4ab" else "#b3261e")
    val surface = role("surface")
    val onSurface = role("on-surface")
    val primary = toned(Tone(
        role("primary-container"), role(if (isDark) "surface-container" else "surface-container-low"), role("on-primary-container"),
        role("on-surface-variant"), role("primary"), role("on-primary"), mix(role("primary"), role("primary-container"), .22f),
    ))

    private fun role(name: String) = Color.parseColor(roles.getString(name))

    fun tone(name: String): Tone {
        val colors = all.getJSONObject("tones").optJSONObject(name)?.getJSONArray(mode) ?: return primary
        fun at(i: Int) = Color.parseColor(colors.getString(i))
        return toned(Tone(at(0), at(1), at(2), at(3), at(4), at(5), at(6)))
    }

    private fun toned(tone: Tone): Tone {
        if (!isCalm) return tone
        val card = role(if (mode == "dark") "surface-container" else "surface")
        return Tone(card, card, onSurface, role("on-surface-variant"), tone.accent, tone.onAccent, mix(tone.accent, card, .14f))
    }

    companion object {
        private var file: JSONObject? = null

        fun load(context: Context): JSONObject = file ?: JSONObject(context.assets.open("widgets.json").bufferedReader().use { it.readText() }).also { file = it }
    }
}

/** The pictures of the widgets: everything that has a shape of its own. Sizes are in dp. */
class WidgetArt(private val context: Context) {
    private val dp = context.resources.displayMetrics.density
    private val numbers: Typeface = ResourcesCompat.getFont(context, R.font.widget_numbers) ?: Typeface.DEFAULT_BOLD
    private val words: Typeface = Typeface.create("sans-serif-medium", Typeface.NORMAL)

    private fun picture(width: Float, height: Float, draw: Canvas.() -> Unit): Bitmap {
        val bitmap = Bitmap.createBitmap((width * dp).roundToInt().coerceAtLeast(1), (height * dp).roundToInt().coerceAtLeast(1), Bitmap.Config.ARGB_8888)
        bitmap.density = context.resources.displayMetrics.densityDpi
        Canvas(bitmap).apply { scale(dp, dp) }.draw()
        return bitmap
    }

    private fun fill(color: Int) = Paint(Paint.ANTI_ALIAS_FLAG).apply { this.color = color }
    private fun line(color: Int, width: Float) = fill(color).apply {
        style = Paint.Style.STROKE
        strokeWidth = width
        strokeCap = Paint.Cap.ROUND
        strokeJoin = Paint.Join.ROUND
    }

    private fun letters(color: Int, size: Float, face: Typeface = numbers) = fill(color).apply {
        typeface = face
        textSize = size
        textAlign = Paint.Align.CENTER
    }

    /** The middle of the capitals and digits is at y. */
    private fun Canvas.write(text: String, x: Float, y: Float, paint: Paint) {
        val box = android.graphics.Rect()
        paint.getTextBounds("0", 0, 1, box)
        drawText(text, x, y - box.exactCenterY(), paint)
    }

    /** The shapes of scripts/generate-feed-css.mjs around a point. */
    private fun shape(lobes: Int, depth: Float, x: Float, y: Float, radius: Float) = Path().apply {
        val points = 192
        for (i in 0 until points) {
            val turn = 2 * PI * i / points
            val r = radius * (1 - depth + depth * cos(lobes * turn))
            val to = (x + r * cos(turn - PI / 2)).toFloat() to (y + r * sin(turn - PI / 2)).toFloat()
            if (i == 0) moveTo(to.first, to.second) else lineTo(to.first, to.second)
        }
        close()
    }
    private fun circle(x: Float, y: Float, radius: Float) = Path().apply { addCircle(x, y, radius, Path.Direction.CW) }
    private fun cookie(x: Float, y: Float, radius: Float) = shape(10, .05f, x, y, radius)
    private fun sunny(x: Float, y: Float, radius: Float) = shape(8, .075f, x, y, radius)
    private fun burst(x: Float, y: Float, radius: Float) = shape(12, .075f, x, y, radius)

    /** An icon of 24 by 24 with its middle at a point. */
    private fun Canvas.icon(data: String, x: Float, y: Float, size: Float, color: Int, width: Float) {
        save()
        translate(x - size / 2, y - size / 2)
        scale(size / 24, size / 24)
        drawPath(PathParser.createPathFromPathData(data), line(color, width))
        restore()
    }

    fun number(text: String, color: Int, size: Float = 38f): Bitmap {
        val paint = letters(color, size).apply { textAlign = Paint.Align.LEFT; letterSpacing = -.02f }
        return picture(paint.measureText(text) + 1, size + 2) { write(text, 0f, size / 2 + 1, paint) }
    }

    private fun Canvas.eater(x: Float, tone: Tone) {
        drawPath(Path().apply {
            moveTo(x, 12f)
            arcTo(RectF(x - 12, 0f, x + 12, 24f), 32f, 296f)
            close()
        }, fill(tone.accent))
        drawCircle(x + .5f, 5.5f, 1.8f, fill(tone.card))
    }

    /** A dot for everything left, the last one is a cherry; with nothing left, the ghost runs from the eater. See components/feed/DotEater.tsx. */
    fun lane(done: Int, total: Int, width: Float, tone: Tone) = picture(width, 24f) {
        if (total == 0 || done >= total) {
            val x = width * .5f
            eater(x - 24, tone)
            save()
            translate(x + 14, 0f)
            drawPath(PathParser.createPathFromPathData(GHOST), fill(faded(tone.accent, .6f)))
            drawCircle(7.5f, 10f, 2f, fill(tone.card))
            drawCircle(14.5f, 10f, 2f, fill(tone.card))
            restore()
            return@picture
        }
        val start = 12f
        val end = width - 12
        val step = (end - start) / total
        val at = start + step * done
        val dot = (step * .5f).coerceIn(2f, 6f)
        for (i in done + 1 until total) {
            val x = start + step * i
            if (x - at > 14 && end - x > 12) drawCircle(x, 12f, dot / 2, fill(tone.accent))
        }
        save()
        translate(end - 10, 2f)
        drawPath(PathParser.createPathFromPathData("M5.5 12C6 7 9.5 3.5 16 2C13.5 5 13 8 14 12.5"), line(tone.accent, 1.6f))
        drawPath(PathParser.createPathFromPathData("M16 2C12.5 -0.5 8.5 0.5 7 3.5C10.5 5 14 4.5 16 2Z"), fill(tone.accent))
        drawCircle(5f, 14.5f, 4.3f, fill(tone.accent))
        drawCircle(15f, 15.2f, 4.3f, fill(tone.accent))
        restore()
        eater(at, tone)
    }

    fun badge(part: DayPart, tone: Tone) = picture(42f, 42f) {
        drawPath(when (part) {
            DayPart.MORNING -> sunny(21f, 21f, 21f)
            DayPart.AFTERNOON -> shape(5, .07f, 21f, 21f, 21f)
            DayPart.EVENING -> shape(4, .13f, 21f, 21f, 21f)
        }, fill(tone.accent))
        icon(when (part) { DayPart.MORNING -> DAWN; DayPart.AFTERNOON -> SUN; DayPart.EVENING -> MOON }, 21f, 21f, 21f, tone.onAccent, 2.2f)
    }

    /** For a day or a part of it with nothing planned. */
    fun rest(tone: Tone) = picture(64f, 64f) {
        drawPath(sunny(32f, 32f, 32f), fill(tone.accent))
        icon(CUP, 32f, 32f, 32f, tone.onAccent, 2f)
    }

    /** Somebody walking to the goal, and waving the flag there. See components/feed/HabitWalk.tsx. */
    fun walk(habit: HabitView, tone: Tone, width: Float) = picture(width, WALK_HEIGHT) {
        val floor = WALK_HEIGHT - 2
        save()
        translate(0f, floor - 46)
        scale(width / 300, 42f / 48)
        drawPath(PathParser.createPathFromPathData("M0 48V30C30 10 62 10 96 30C124 46 150 36 178 20C206 4 236 6 262 24C278 35 290 36 300 32V48Z"), fill(faded(tone.track, .6f)))
        restore()
        val place = (width - 48) * habit.fraction.toFloat()
        drawRoundRect(RectF(0f, floor - 6, width, floor), 3f, 3f, fill(tone.track))
        drawRoundRect(RectF(0f, floor - 6, 18 + place, floor), 3f, 3f, fill(tone.accent))
        if (!habit.isDone) icon(FLAG, width - 11, floor - 18, 26f, tone.accent, 2.5f)
        translate(place, floor - 5 - 46)
        fun limb(data: String, color: Int = tone.accent, thickness: Float = 4.5f, turn: Float = 0f, x: Float = 0f, y: Float = 0f) {
            save()
            rotate(turn, x, y)
            drawPath(PathParser.createPathFromPathData(data), line(color, thickness))
            restore()
        }
        if (habit.isDone) {
            limb("M16.5 30L13 43M19.5 30L23 43")
            limb("M18 19V29", thickness = 7f)
            limb("M16 19L8.5 16.5L5.5 9")
            save()
            rotate(6f, 20f, 19f)
            limb("M30 13V-13", thickness = 2.5f)
            val cloth = PathParser.createPathFromPathData("M30.5 -13C34 -16 38 -10 43 -13V-3C38 0 34 -6 30.5 -3Z")
            drawPath(cloth, fill(tone.accent))
            drawPath(cloth, line(tone.accent, 1.5f))
            limb("M20 19L27.5 16.5L30 9")
            restore()
            drawCircle(18f, 7.5f, 7f, fill(tone.accent))
        } else {
            // The far arm and leg. Not see-through, or their joints would show.
            val far = mix(tone.accent, tone.card, .55f)
            limb(ARM, far, turn = -30f, x = 18f, y = 16f)
            limb(LEG, far, turn = 24f, x = 17f, y = 27f)
            limb(LEG, turn = -22f, x = 17f, y = 27f)
            limb("M18.5 16L17 27", thickness = 7f)
            limb(ARM, turn = 22f, x = 18f, y = 16f)
            drawCircle(20f, 6.5f, 5f, fill(tone.accent))
        }
    }

    /** The round button of a habit: water rises in it until the day is done. See HabitDrop in components/feed/HabitParts.tsx. */
    fun drop(habit: HabitView, tone: Tone, size: Float) = picture(size, size) {
        val middle = size / 2
        if (!habit.isScheduled) {
            drawPath(circle(middle, middle, middle), fill(tone.track))
            icon(MOON, middle, middle, size * .4f, tone.on, 2f)
        } else if (habit.isDone) {
            drawPath(burst(middle, middle, middle), fill(tone.accent))
            icon(CHECK, middle, middle, size * .46f, tone.onAccent, 2.6f)
        } else {
            val outline = if (habit.fraction > 0) cookie(middle, middle, middle) else circle(middle, middle, middle)
            drawPath(outline, fill(tone.track))
            if (habit.fraction > 0) {
                val top = size * (1.04f - habit.fraction.toFloat() * .96f)
                val water = Path().apply {
                    moveTo(0f, size)
                    lineTo(0f, top + size * .03f)
                    cubicTo(size * .3f, top - size * .05f, size * .6f, top + size * .08f, size, top - size * .02f)
                    lineTo(size, size)
                    close()
                }
                drawPath(Path().apply { op(water, outline, Path.Op.INTERSECT) }, fill(mix(tone.accent, tone.card, .42f)))
            }
            if (habit.isCounted) {
                val value = amount(habit.value)
                write(value, middle, middle - size * .06f, letters(tone.on, size * if (value.length > 4) .2f else .27f))
                write("of ${amount(habit.target)}${if (habit.isTime) " min" else ""}", middle, middle + size * .2f, letters(tone.on, size * .125f, words))
            } else icon(CHECK, middle, middle, size * .46f, faded(tone.on, .55f), 2.6f)
        }
    }

    /** An avoid habit: a success from the start of the day until a slip. */
    fun streak(habit: HabitView, tone: Tone, size: Float) = picture(size, size) {
        val middle = size / 2
        val color = if (habit.isSlip || !habit.isScheduled) tone.on else tone.onAccent
        drawPath(if (habit.isSlip) circle(middle, middle, middle) else sunny(middle, middle, middle), fill(if (color == tone.on) tone.track else tone.accent))
        val isChallenge = habit.fire.startsWith("day ")
        val number = habit.fire.removePrefix("day ").ifEmpty { "0" }
        write(if (isChallenge) "🔥 day" else "🔥", middle, middle - size * .2f, letters(color, size * .115f, words))
        write(number, middle, middle + size * .03f, letters(color, size * if (number.length > 5) .19f else if (isChallenge) .23f else .34f))
        if (!isChallenge) write(if (number == "1") "day" else "days", middle, middle + size * .27f, letters(color, size * .115f, words))
    }

    /** The way to the goal of a challenge. See ChallengePath in components/feed/HabitParts.tsx. */
    fun way(way: WayView, isAvoid: Boolean, tone: Tone, width: Float): Bitmap {
        val scale = width / 334
        return picture(width, 126 * scale) {
            scale(scale, scale)
            translate(4f, 2f)
            val path = PathParser.createPathFromPathData(Palette.load(context).getString("way"))
            val measure = PathMeasure(path, false)
            fun share(day: Int) = measure.length * (day - 1) / maxOf(1, way.total - 1)
            drawPath(path, line(tone.track, 16f))
            if (way.walked > 0) {
                val walked = Path()
                measure.getSegment(0f, maxOf(.1f, share(way.walked)), walked, true)
                drawPath(walked, line(tone.accent, 16f))
            }
            val place = FloatArray(2)
            for (day in 1..way.total step if (way.total > 60) 7 else 1) {
                measure.getPosTan(share(day), place, null)
                drawCircle(place[0], place[1], 1.75f, fill(faded(tone.on, .35f)))
            }
            drawPath(burst(306f, 102f, 23.5f), fill(tone.card))
            drawPath(burst(306f, 102f, 20f), fill(tone.on))
            write(way.total.toString(), 306f, 102f, letters(tone.card, if (way.total > 99) 12.5f else 15f))
            val today = way.today ?: return@picture
            measure.getPosTan(share(today), place, null)
            // The last day stops short of the finish, not on top of it.
            val x = if (place[1] > 101) minOf(place[0], 266f) else place[0]
            val y = place[1]
            fun box(radius: Float, corner: Float, color: Int) = drawRoundRect(RectF(x - radius, y - radius, x + radius, y + radius), corner, corner, fill(color))
            val corner = if (way.state == WayView.State.SLIP) 11f else 17f
            box(20f, corner + 3, tone.card)
            box(17f, corner, if (way.state == WayView.State.SLIP) tone.muted else tone.on)
            if (way.state == WayView.State.OPEN) box(14f, 14f, tone.card)
            val color = if (way.state == WayView.State.OPEN) tone.on else tone.card
            if (way.state == WayView.State.SLIP) icon(CROSS, x, y, 24f, color, 3.2f)
            else if (isAvoid) drawCircle(x, y, 6f, fill(color))
            else icon(CHECK, x, y, 22f, color, 3.2f)
        }
    }

    companion object {
        private const val DAWN = "M12 2V4M4.93 4.93L6.34 6.34M20 12H22M19.07 4.93L17.66 6.34M15.947 12.65A4 4 0 0 0 10.022 8.302M13 22H7A5 5 0 1 1 11.9 16H13A3 3 0 0 1 13 22Z"
        private const val SUN = "M16 12A4 4 0 1 1 8 12A4 4 0 0 1 16 12ZM12 2V4M12 20V22M4.93 4.93L6.34 6.34M17.66 17.66L19.07 19.07M2 12H4M20 12H22M6.34 17.66L4.93 19.07M19.07 4.93L17.66 6.34"
        private const val MOON = "M12 3A6 6 0 0 0 21 12A9 9 0 1 1 12 3Z"
        private const val CHECK = "M20 6L9 17L4 12"
        private const val CROSS = "M18 6L6 18M6 6L18 18"
        const val WALK_HEIGHT = 70f
        private const val ARM = "M18 16L14 22L17 27"
        private const val LEG = "M17 27L18.5 35L15 43"
        private const val FLAG = "M4 22V15M4 15S5 14 8 14S13 16 16 16S20 15 20 15V3S19 4 16 4S11 2 8 2S4 3 4 3Z"
        private const val CUP = "M10 2V4M14 2V4M6 2V4M16 8A1 1 0 0 1 17 9V17A4 4 0 0 1 13 21H7A4 4 0 0 1 3 17V9A1 1 0 0 1 4 8H18A4 4 0 1 1 18 16H17"
        private const val GHOST = "M1 23V11A10 10 0 0 1 21 11V23L17.7 20L14.3 23L11 20L7.7 23L4.3 20Z"

        /** 8342 as 8,342. */
        fun full(value: Double): String =
            java.text.NumberFormat.getInstance(Locale.US).apply { maximumFractionDigits = if (value < 100) 2 else 0 }.format(value)

        /** 8342 as 8.3k. Rounded down, so that an open goal never looks reached. */
        fun amount(value: Double): String {
            fun plain(number: Double, digits: Int) = "%.${digits}f".format(Locale.ROOT, number).let { if ('.' in it) it.trimEnd('0').trimEnd('.') else it }
            val (size, letter) = if (value >= 1e6) 1e6 to "m" else if (value >= 1e3) 1e3 to "k" else return plain(value, if (value < 100) 2 else 0)
            val short = value / size
            return (if (short < 100) plain(floor(short * 10) / 10, 1) else plain(floor(short), 0)) + letter
        }
    }
}

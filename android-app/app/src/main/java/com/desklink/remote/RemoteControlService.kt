package com.desklink.remote

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Context
import android.graphics.Path
import android.os.Handler
import android.os.Looper
import android.util.DisplayMetrics
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent

class RemoteControlService : AccessibilityService() {

    companion object {
        @Volatile
        var instance: RemoteControlService? = null
    }

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Not needed; gestures are dispatched on demand.
    }

    override fun onInterrupt() {
        instance = null
    }

    override fun onUnbind(intent: android.content.Intent?): Boolean {
        instance = null
        return super.onUnbind(intent)
    }

    private fun getScreenDimensions(): Pair<Int, Int> {
        val wm = getSystemService(Context.WINDOW_SERVICE) as WindowManager
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        return Pair(metrics.widthPixels.coerceAtLeast(1), metrics.heightPixels.coerceAtLeast(1))
    }

    fun performTap(xNorm: Float, yNorm: Float) {
        mainHandler.post {
            val (w, h) = getScreenDimensions()
            val x = (xNorm.coerceIn(0f, 1f) * w)
            val y = (yNorm.coerceIn(0f, 1f) * h)
            val path = Path().apply { moveTo(x, y) }
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, 60L))
                .build()
            dispatchGesture(gesture, null, null)
        }
    }

    fun performSwipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long) {
        mainHandler.post {
            val (w, h) = getScreenDimensions()
            val sx = x1.coerceIn(0f, 1f) * w
            val sy = y1.coerceIn(0f, 1f) * h
            val ex = x2.coerceIn(0f, 1f) * w
            val ey = y2.coerceIn(0f, 1f) * h
            val path = Path().apply {
                moveTo(sx, sy)
                lineTo(ex, ey)
            }
            val dur = durationMs.coerceIn(80L, 1200L)
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, dur))
                .build()
            dispatchGesture(gesture, null, null)
        }
    }

    fun performNavAction(action: String) {
        mainHandler.post {
            when (action) {
                "back" -> performGlobalAction(GLOBAL_ACTION_BACK)
                "home" -> performGlobalAction(GLOBAL_ACTION_HOME)
                "recents" -> performGlobalAction(GLOBAL_ACTION_RECENTS)
                "quick_settings" -> performGlobalAction(GLOBAL_ACTION_QUICK_SETTINGS)
                "notifications" -> performGlobalAction(GLOBAL_ACTION_NOTIFICATIONS)
            }
        }
    }
}

package com.desklink.remote

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.util.DisplayMetrics
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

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
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            val bounds = wm.maximumWindowMetrics.bounds
            return Pair(bounds.width().coerceAtLeast(1), bounds.height().coerceAtLeast(1))
        }
        val metrics = DisplayMetrics()
        @Suppress("DEPRECATION")
        wm.defaultDisplay.getRealMetrics(metrics)
        return Pair(metrics.widthPixels.coerceAtLeast(1), metrics.heightPixels.coerceAtLeast(1))
    }

    private fun findClickableNodeAt(node: AccessibilityNodeInfo?, x: Int, y: Int): AccessibilityNodeInfo? {
        if (node == null || !node.isVisibleToUser) return null
        val rect = Rect()
        node.getBoundsInScreen(rect)
        if (!rect.contains(x, y)) return null
        for (i in node.childCount - 1 downTo 0) {
            val childHit = findClickableNodeAt(node.getChild(i), x, y)
            if (childHit != null) return childHit
        }
        return if (node.isClickable) node else null
    }

    private fun fallbackNodeClick(x: Int, y: Int) {
        try {
            val root = rootInActiveWindow ?: return
            var hit = findClickableNodeAt(root, x, y)
            if (hit == null) {
                var cur = root.findFocus(AccessibilityNodeInfo.FOCUS_ACCESSIBILITY)
                while (cur != null && !cur.isClickable) cur = cur.parent
                hit = cur
            }
            hit?.performAction(AccessibilityNodeInfo.ACTION_CLICK)
        } catch (_: Exception) {}
    }

    fun performTap(xNorm: Float, yNorm: Float) {
        mainHandler.post {
            val (w, h) = getScreenDimensions()
            val x = (xNorm.coerceIn(0f, 1f) * w)
            val y = (yNorm.coerceIn(0f, 1f) * h)
            val path = Path().apply { moveTo(x, y) }
            val gesture = GestureDescription.Builder()
                .addStroke(GestureDescription.StrokeDescription(path, 0L, 90L))
                .build()
            val started = dispatchGesture(gesture, object : GestureResultCallback() {
                override fun onCancelled(gestureDescription: GestureDescription?) {
                    fallbackNodeClick(x.toInt(), y.toInt())
                }
            }, null)
            if (!started) {
                fallbackNodeClick(x.toInt(), y.toInt())
            }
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
            val dur = durationMs.coerceIn(140L, 650L)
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

    private fun findEditableNode(node: AccessibilityNodeInfo?): AccessibilityNodeInfo? {
        if (node == null) return null
        if (node.isEditable && node.isVisibleToUser) return node
        for (i in 0 until node.childCount) {
            val found = findEditableNode(node.getChild(i))
            if (found != null) return found
        }
        return null
    }

    fun performTypeText(text: String, submit: Boolean) {
        mainHandler.post {
            try {
                val cm = getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                cm.setPrimaryClip(ClipData.newPlainText("DeskLink", text))
            } catch (_: Exception) {}

            val root = rootInActiveWindow ?: return@post
            val target = root.findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.isEditable }
                ?: findEditableNode(root)
                ?: return@post

            val args = Bundle().apply {
                putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, text)
            }
            target.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
            if (submit && Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                target.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id)
            }
        }
    }

    fun launchIntentFromService(intent: Intent) {
        mainHandler.post {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                startActivity(intent)
            } catch (_: Exception) {}
        }
    }

    fun openSearchOrUrl(queryOrUrl: String) {
        val raw = queryOrUrl.trim()
        if (raw.isEmpty()) return
        val targetUrl = when {
            raw.startsWith("http://", true) || raw.startsWith("https://", true) -> raw
            !raw.contains(" ") && raw.contains(".") -> "https://$raw"
            else -> "https://www.google.com/search?q=${Uri.encode(raw)}"
        }
        val viewIntent = Intent(Intent.ACTION_VIEW, Uri.parse(targetUrl))
        launchIntentFromService(viewIntent)
    }
}

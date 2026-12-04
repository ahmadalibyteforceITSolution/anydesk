package com.desklink.remote

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader
import org.json.JSONArray
import org.json.JSONObject

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private var fileUploadCallback: ValueCallback<Array<Uri>>? = null
    @Volatile
    private var cachedAppsJson: String? = null

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { }

    private val fileChooserLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileUploadCallback?.onReceiveValue(uris)
        fileUploadCallback = null
    }

    private val screenCaptureLauncher = registerForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->
        if (result.resultCode == Activity.RESULT_OK && result.data != null) {
            val serviceIntent = Intent(this, ScreenCaptureService::class.java).apply {
                putExtra(ScreenCaptureService.EXTRA_RESULT_CODE, result.resultCode)
                putExtra(ScreenCaptureService.EXTRA_RESULT_DATA, result.data)
            }
            ContextCompat.startForegroundService(this, serviceIntent)
            if (::webView.isInitialized) {
                webView.evaluateJavascript(
                    "window.onNativeScreenStarted && window.onNativeScreenStarted();",
                    null
                )
            }
        } else if (::webView.isInitialized) {
            webView.evaluateJavascript(
                "window.onNativeScreenCancelled && window.onNativeScreenCancelled();",
                null
            )
        }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestRuntimePermissions()

        webView = WebView(this)
        setContentView(webView)

        // Keep WebView JS & WebRTC running smoothly in background while user opens other apps
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setRendererPriorityPolicy(WebView.RENDERER_PRIORITY_IMPORTANT, false)
        }

        val assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = true
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            databaseEnabled = true
        }

        webView.setDownloadListener { url, _, _, _, _ ->
            try {
                startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            } catch (_: Exception) {}
        }

        webView.addJavascriptInterface(AndroidBridge(), "AndroidBridge")

        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView,
                request: WebResourceRequest
            ): WebResourceResponse? {
                return assetLoader.shouldInterceptRequest(request.url)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    request.grant(request.resources)
                }
            }

            override fun onShowFileChooser(
                webView: WebView,
                filePathCallback: ValueCallback<Array<Uri>>,
                fileChooserParams: FileChooserParams
            ): Boolean {
                fileUploadCallback?.onReceiveValue(null)
                fileUploadCallback = filePathCallback
                return try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (_: Exception) {
                    fileUploadCallback = null
                    false
                }
            }
        }

        ScreenCaptureService.onFrameReady = { dataUrl ->
            runOnUiThread {
                if (::webView.isInitialized) {
                    webView.evaluateJavascript(
                        "window.onNativeScreenFrame && window.onNativeScreenFrame('$dataUrl');",
                        null
                    )
                }
            }
        }

        webView.loadUrl("https://appassets.androidplatform.net/index.html")

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                webView.evaluateJavascript(
                    "(function(){ return window.onAndroidBackPressed ? window.onAndroidBackPressed() : false; })()"
                ) { handled ->
                    if (handled != "true") {
                        moveTaskToBack(true)
                    }
                }
            }
        })
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO
        )
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        val missing = needed.filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (missing.isNotEmpty()) {
            permissionLauncher.launch(missing.toTypedArray())
        }
    }

    override fun onResume() {
        super.onResume()
        if (::webView.isInitialized) {
            webView.resumeTimers()
        }
    }

    override fun onDestroy() {
        ScreenCaptureService.onFrameReady = null
        stopService(Intent(this, ScreenCaptureService::class.java))
        super.onDestroy()
    }

    inner class AndroidBridge {

        @JavascriptInterface
        fun startScreenCapture() {
            runOnUiThread {
                val mgr = getSystemService(MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
                val captureIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                    mgr.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
                } else {
                    mgr.createScreenCaptureIntent()
                }
                screenCaptureLauncher.launch(captureIntent)
            }
        }

        @JavascriptInterface
        fun stopScreenCapture() {
            runOnUiThread {
                stopService(Intent(this@MainActivity, ScreenCaptureService::class.java))
            }
        }

        @JavascriptInterface
        fun tap(xNorm: Float, yNorm: Float): Boolean {
            val svc = RemoteControlService.instance ?: return false
            svc.performTap(xNorm, yNorm)
            return true
        }

        @JavascriptInterface
        fun swipe(x1: Float, y1: Float, x2: Float, y2: Float, durationMs: Long) {
            RemoteControlService.instance?.performSwipe(x1, y1, x2, y2, durationMs)
        }

        @JavascriptInterface
        fun performAction(action: String) {
            RemoteControlService.instance?.performNavAction(action)
        }

        @JavascriptInterface
        fun isAccessibilityEnabled(): Boolean {
            return RemoteControlService.instance != null
        }

        @JavascriptInterface
        fun openAccessibilitySettings() {
            runOnUiThread {
                startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
        }

        @JavascriptInterface
        fun openAppInfoSettings() {
            runOnUiThread {
                val intent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                    data = Uri.fromParts("package", packageName, null)
                }
                startActivity(intent)
            }
        }

        @JavascriptInterface
        fun getLaunchableApps(): String {
            cachedAppsJson?.let { return it }
            return try {
                val pm = packageManager
                val queryIntent = Intent(Intent.ACTION_MAIN).apply {
                    addCategory(Intent.CATEGORY_LAUNCHER)
                }
                val resolveInfos = pm.queryIntentActivities(queryIntent, 0)
                val seen = HashSet<String>()
                val list = mutableListOf<Pair<String, String>>()
                for (ri in resolveInfos) {
                    val pkg = ri.activityInfo?.packageName ?: continue
                    if (pkg == packageName || !seen.add(pkg)) continue
                    val label = ri.loadLabel(pm)?.toString()?.trim()
                    val name = if (!label.isNullOrEmpty()) label else pkg
                    list.add(Pair(name, pkg))
                }
                list.sortBy { it.first.lowercase() }
                val arr = JSONArray()
                for ((name, pkg) in list) {
                    val obj = JSONObject()
                    obj.put("name", name)
                    obj.put("pkg", pkg)
                    arr.put(obj)
                }
                val json = arr.toString()
                cachedAppsJson = json
                json
            } catch (_: Exception) {
                "[]"
            }
        }

        @JavascriptInterface
        fun launchApp(pkg: String): Boolean {
            return try {
                val launchIntent = packageManager.getLaunchIntentForPackage(pkg) ?: return false
                launchIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
                val svc = RemoteControlService.instance
                if (svc != null) {
                    svc.launchIntentFromService(launchIntent)
                } else {
                    runOnUiThread {
                        try { startActivity(launchIntent) } catch (_: Exception) {}
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }

        @JavascriptInterface
        fun typeText(text: String, submit: Boolean) {
            RemoteControlService.instance?.performTypeText(text, submit)
        }

        @JavascriptInterface
        fun openSearchOrUrl(query: String): Boolean {
            return try {
                val svc = RemoteControlService.instance
                if (svc != null) {
                    svc.openSearchOrUrl(query)
                } else {
                    val raw = query.trim()
                    val url = when {
                        raw.startsWith("http://", true) || raw.startsWith("https://", true) -> raw
                        !raw.contains(" ") && raw.contains(".") -> "https://$raw"
                        else -> "https://www.google.com/search?q=${Uri.encode(raw)}"
                    }
                    runOnUiThread {
                        try {
                            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
                                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                            })
                        } catch (_: Exception) {}
                    }
                }
                true
            } catch (_: Exception) {
                false
            }
        }
    }
}

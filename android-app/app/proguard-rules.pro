# Keep DeskLink Android classes intact
-keepclassmembers class com.desklink.remote.MainActivity$AndroidBridge {
    @android.webkit.JavascriptInterface <methods>;
}

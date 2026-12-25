# Add project specific ProGuard rules here.
# You can control the set of applied configuration files using the
# proguardFiles setting in build.gradle.
#
# For more details, see
#   http://developer.android.com/guide/developing/tools/proguard.html

# If your project uses WebView with JS, uncomment the following
# and specify the fully qualified class name to the JavaScript interface
# class:
#-keepclassmembers class fqcn.of.javascript.interface.for.webview {
#   public *;
#}

# Keep Capacitor custom diagnostic plugin class & methods intact under R8 minification
-keep class com.upvccraftpro.app.NativeDiagnosticsPlugin { *; }
-keepclassmembers class com.upvccraftpro.app.NativeDiagnosticsPlugin {
    @com.getcapacitor.PluginMethod <methods>;
}

# Preserve line numbers for stack trace diagnostics
-keepattributes SourceFile,LineNumberTable

# If you keep the line number information, uncomment this to
# hide the original source file name.
#-renamesourcefileattribute SourceFile

package com.upvccraftpro.app;

import android.content.Context;
import android.content.SharedPreferences;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

/**
 * Lightweight native Android diagnostics bridge.
 * Captures uncaught JVM exceptions in SharedPreferences and exposes them to the
 * WebView monitoring layer on next startup without external SDK dependencies.
 */
@CapacitorPlugin(name = "NativeDiagnostics")
public class NativeDiagnosticsPlugin extends Plugin {

    private static final String PREFS_NAME = "upvc_native_diag_v1";
    private static final String KEY_LAST_CRASH = "last_native_crash_json";

    public static void persistUncaughtCrash(Context context, String threadName, Throwable throwable) {
        if (context == null || throwable == null) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("exceptionClass", throwable.getClass().getName());
            String rawMsg = throwable.getMessage() != null ? throwable.getMessage() : "Native uncaught exception";
            String sanitizedMsg = rawMsg
                .replaceAll("\\b[0-9]{2}[A-Za-z]{5}[0-9]{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]\\b", "[REDACTED_GSTIN]")
                .replaceAll("(?<!\\d)(?:\\+91[\\s-]?)?[6-9]\\d{9}(?!\\d)", "[REDACTED_PHONE]");
            if (sanitizedMsg.length() > 240) {
                sanitizedMsg = sanitizedMsg.substring(0, 240);
            }
            obj.put("message", sanitizedMsg);
            obj.put("thread", threadName != null ? threadName : "unknown");
            obj.put("timestamp", System.currentTimeMillis());

            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putString(KEY_LAST_CRASH, obj.toString()).commit();
        } catch (Throwable ignored) {
            // Never throw inside uncaught exception handler
        }
    }

    @PluginMethod
    public void consumeLastNativeCrash(PluginCall call) {
        try {
            SharedPreferences prefs = getContext().getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String rawJson = prefs.getString(KEY_LAST_CRASH, null);
            JSObject result = new JSObject();
            if (rawJson != null && !rawJson.isEmpty()) {
                prefs.edit().remove(KEY_LAST_CRASH).apply();
                result.put("hasCrash", true);
                result.put("crashJson", rawJson);
            } else {
                result.put("hasCrash", false);
            }
            call.resolve(result);
        } catch (Throwable t) {
            JSObject fallback = new JSObject();
            fallback.put("hasCrash", false);
            call.resolve(fallback);
        }
    }
}

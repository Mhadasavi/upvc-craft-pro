package com.upvccraftpro.app;

import android.content.Context;
import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    private static volatile boolean crashHandlerInstalled = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(NativeDiagnosticsPlugin.class);
        registerPlugin(NativePrintPlugin.class);
        installNativeUncaughtHandler(getApplicationContext());
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }

    private static synchronized void installNativeUncaughtHandler(final Context appContext) {
        if (crashHandlerInstalled || appContext == null) return;
        crashHandlerInstalled = true;
        final Thread.UncaughtExceptionHandler previousHandler = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler(new Thread.UncaughtExceptionHandler() {
            @Override
            public void uncaughtException(Thread thread, Throwable throwable) {
                NativeDiagnosticsPlugin.persistUncaughtCrash(
                    appContext,
                    thread != null ? thread.getName() : "unknown",
                    throwable
                );
                if (previousHandler != null) {
                    previousHandler.uncaughtException(thread, throwable);
                }
            }
        });
    }
}

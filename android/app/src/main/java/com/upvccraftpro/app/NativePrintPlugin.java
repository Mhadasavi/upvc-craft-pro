package com.upvccraftpro.app;

import android.app.Activity;
import android.content.Context;
import android.print.PrintAttributes;
import android.print.PrintDocumentAdapter;
import android.print.PrintManager;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Native Android PrintManager bridge for Capacitor WebView.
 * Standard window.print() is a no-op inside Android WebView; rendering the
 * self-contained A4 HTML in a temporary off-screen WebView and handing its
 * PrintDocumentAdapter to PrintManager opens Android's native Print / Save as PDF UI.
 */
@CapacitorPlugin(name = "NativePrint")
public class NativePrintPlugin extends Plugin {

    private WebView activePrintWebView;

    @PluginMethod
    public void printHtml(final PluginCall call) {
        final String html = call.getString("html", "");
        final String rawJobName = call.getString("jobName", "uPVC Craft Pro Document");
        final String jobName = (rawJobName != null && !rawJobName.trim().isEmpty())
            ? rawJobName.trim()
            : "uPVC Craft Pro Document";

        if (html == null || html.trim().isEmpty()) {
            call.reject("Nothing to print.");
            return;
        }

        final Activity activity = getActivity();
        if (activity == null || activity.isFinishing()) {
            call.reject("Activity unavailable for printing.");
            return;
        }

        activity.runOnUiThread(() -> {
            try {
                if (activePrintWebView != null) {
                    activePrintWebView.destroy();
                    activePrintWebView = null;
                }

                final WebView webView = new WebView(activity);
                WebSettings settings = webView.getSettings();
                settings.setJavaScriptEnabled(false);
                settings.setAllowFileAccess(false);
                settings.setLoadsImagesAutomatically(true);

                activePrintWebView = webView;

                webView.setWebViewClient(new WebViewClient() {
                    private boolean jobDispatched = false;

                    @Override
                    public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                        return true;
                    }

                    @Override
                    public void onPageFinished(WebView view, String url) {
                        if (jobDispatched || activity.isFinishing()) return;
                        jobDispatched = true;
                        try {
                            PrintManager printManager = (PrintManager) activity.getSystemService(Context.PRINT_SERVICE);
                            if (printManager == null) {
                                call.reject("Android print service is unavailable on this device.");
                                return;
                            }
                            PrintDocumentAdapter adapter = view.createPrintDocumentAdapter(jobName);
                            PrintAttributes attributes = new PrintAttributes.Builder()
                                .setMediaSize(PrintAttributes.MediaSize.ISO_A4)
                                .setResolution(new PrintAttributes.Resolution("pdf", "pdf", 300, 300))
                                .setMinMargins(PrintAttributes.Margins.NO_MARGINS)
                                .build();
                            printManager.print(jobName, adapter, attributes);

                            JSObject result = new JSObject();
                            result.put("printed", true);
                            call.resolve(result);
                        } catch (Throwable t) {
                            call.reject("Failed to open Android print dialog: " + t.getMessage());
                        }
                    }
                });

                webView.loadDataWithBaseURL(null, html, "text/html", "UTF-8", null);
            } catch (Throwable t) {
                call.reject("Could not prepare print view: " + t.getMessage());
            }
        });
    }

    @Override
    protected void handleOnDestroy() {
        if (activePrintWebView != null) {
            activePrintWebView.destroy();
            activePrintWebView = null;
        }
        super.handleOnDestroy();
    }
}

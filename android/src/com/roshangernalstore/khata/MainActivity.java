package com.roshangernalstore.khata;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.provider.ContactsContract.CommonDataKinds.Phone;
import android.view.inputmethod.InputMethodManager;
import android.webkit.*;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

/** Shows the screens in assets/ and gives them WhatsApp, backup files and notifications. */
public class MainActivity extends Activity {
    // Google reserves this host for files inside an app. It never goes to the internet.
    private static final String HOST = "appassets.androidplatform.net";
    private static final int SAVE = 1, OPEN = 2, CONTACT = 4, ALLOW_UPDATE = 5, DRIVE = 6;
    private WebView web;
    private String pendingBackup, pendingContact;
    private ValueCallback<Uri[]> fileCallback;

    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(0); // Until the first screen is ready, the logo behind it shows.
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setBlockNetworkLoads(true); // The screens never use the internet. Only Updater and Drive do.
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public void onPageCommitVisible(WebView v, String url) {
                // The keyboard and turning the phone must not show the logo again for a moment.
                getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(getColor(R.color.logo_back)));
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return asset(r.getUrl());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                return !HOST.equals(r.getUrl().getHost());
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*");
                try { startActivityForResult(i, OPEN); }
                catch (ActivityNotFoundException e) { fileCallback = null; return false; }
                return true;
            }
        });
        Updater.screen = this;
        web.loadUrl("https://" + HOST + "/index.html" + (getIntent().getBooleanExtra("remind", false) ? "#/remind" : ""));
        ReminderReceiver.schedule(this);
    }

    private WebResourceResponse asset(Uri u) {
        String path = u.getPath() == null ? "" : u.getPath().substring(1);
        String type = path.endsWith(".html") ? "text/html" : path.endsWith(".js") ? "text/javascript"
                : path.endsWith(".css") ? "text/css" : path.endsWith(".webp") ? "image/webp" : "application/octet-stream";
        try {
            if (!HOST.equals(u.getHost())) throw new IOException("outside app");
            InputStream in = getAssets().open(path);
            return new WebResourceResponse(type, "utf-8", in);
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", null, null);
        }
    }

    @Override protected void onNewIntent(Intent i) {
        super.onNewIntent(i);
        if (i.getBooleanExtra("remind", false)) web.evaluateJavascript("location.hash='#/remind'", null);
    }

    @Override public void onBackPressed() {
        web.evaluateJavascript("window.appBack ? appBack() : false", r -> { if (!"true".equals(r)) moveTaskToBack(true); });
    }

    @Override protected void onActivityResult(int code, int result, Intent data) {
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == CONTACT && uri != null) readContact(uri);
        if (code == DRIVE) Drive.connected(getApplicationContext(), data);
        if (code == ALLOW_UPDATE) {
            if (getPackageManager().canRequestPackageInstalls()) Updater.start(this); else js("appUpdateState('permission',0)");
        }
        if (code == OPEN && fileCallback != null) {
            fileCallback.onReceiveValue(uri == null ? null : new Uri[]{uri});
            fileCallback = null;
        } else if (code == SAVE) {
            String text = pendingBackup;
            pendingBackup = null;
            if (uri == null) return; // The user cancelled.
            boolean ok = false;
            if (text != null) try (OutputStream out = getContentResolver().openOutputStream(uri, "wt")) {
                out.write(text.getBytes(StandardCharsets.UTF_8));
                out.flush();
                ok = true;
            } catch (IOException | RuntimeException e) { android.util.Log.e("Khata", "backup", e); }
            web.evaluateJavascript("appSaved(" + ok + ")", null);
        }
    }

    /** Android lets the app read only the one number that the user selected. */
    private void readContact(Uri uri) {
        try (Cursor c = getContentResolver().query(uri, new String[]{Phone.DISPLAY_NAME, Phone.NUMBER}, null, null, null)) {
            if (c == null || !c.moveToFirst()) return;
            String name = c.getString(0), number = c.getString(1);
            pendingContact = "appContact(" + JSONObject.quote(name == null ? "" : name) + "," + JSONObject.quote(number == null ? "" : number) + ")";
            if (hasWindowFocus()) showContact();
        } catch (RuntimeException e) { android.util.Log.e("Khata", "contact", e); }
    }

    // The keyboard opens only while this app is in front, so the contact waits for that.
    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) showContact();
    }
    private void showContact() {
        if (pendingContact == null) return;
        String js = pendingContact;
        pendingContact = null;
        web.requestFocus();
        web.evaluateJavascript(js, r -> openKeyboard(6));
    }
    private void openKeyboard(int tries) {
        web.postDelayed(() -> {
            boolean open = getSystemService(InputMethodManager.class).showSoftInput(web, 0);
            if (!open && tries > 1) openKeyboard(tries - 1);
        }, 250);
    }

    void js(String code) { runOnUiThread(() -> { if (!isDestroyed()) web.evaluateJavascript(code, null); }); }

    @Override protected void onDestroy() {
        if (Updater.screen == this) Updater.screen = null;
        web.destroy();
        super.onDestroy();
    }

    private boolean open(String url) {
        try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); return true; }
        catch (ActivityNotFoundException e) { return false; }
    }

    private class Bridge {
        /** Opens the WhatsApp app, also without internet. Uses the browser if the app is missing. */
        @JavascriptInterface public boolean openWhatsApp(String phone, String text) {
            String t = Uri.encode(text);
            return open("whatsapp://send?phone=" + phone + "&text=" + t) || open("https://wa.me/" + phone + "?text=" + t);
        }
        @JavascriptInterface public void pickContact() {
            runOnUiThread(() -> {
                try { startActivityForResult(new Intent(Intent.ACTION_PICK, Phone.CONTENT_URI), CONTACT); }
                catch (ActivityNotFoundException e) { android.util.Log.e("Khata", "no contacts app", e); }
            });
        }
        @JavascriptInterface public void saveBackup(String name, String text) {
            runOnUiThread(() -> {
                pendingBackup = text;
                try {
                    startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                            .setType("application/json").putExtra(Intent.EXTRA_TITLE, name), SAVE);
                } catch (ActivityNotFoundException e) { web.evaluateJavascript("appSaved(false)", null); }
            });
        }
        @JavascriptInterface public int versionCode() { return info().versionCode; }
        @JavascriptInterface public String versionName() { return info().versionName; }
        private android.content.pm.PackageInfo info() {
            try { return getPackageManager().getPackageInfo(getPackageName(), 0); }
            catch (PackageManager.NameNotFoundException e) { throw new IllegalStateException(e); }
        }
        @JavascriptInterface public boolean fingerReady() { return Build.VERSION.SDK_INT >= 29 && Finger.ready(MainActivity.this); }
        /** The answer goes to appFinger(true or false). */
        @JavascriptInterface public void askFinger(String title, String cancel) {
            if (!fingerReady()) { js("appFinger(false)"); return; }
            runOnUiThread(() -> Finger.ask(MainActivity.this, title, cancel, ok -> js("appFinger(" + ok + ")")));
        }
        /** With the lock on, the list of open apps does not show the records. */
        @JavascriptInterface public void hidePreview(boolean hide) {
            if (Build.VERSION.SDK_INT >= 33) runOnUiThread(() -> setRecentsScreenshotEnabled(!hide));
        }
        /** Google Drive backup. The answers go to appDrive(). */
        @JavascriptInterface public void driveConnect() { Drive.connect(MainActivity.this, DRIVE); }
        @JavascriptInterface public void driveSave(String email, String device, String day, int people, String text) { Drive.save(getApplicationContext(), email, device, day, people, text); }
        @JavascriptInterface public void driveList(String email) { Drive.list(getApplicationContext(), email); }
        @JavascriptInterface public void driveGet(String email, String id) { Drive.get(getApplicationContext(), email, id); }
        @JavascriptInterface public void checkUpdate() { Updater.check(getApplicationContext()); }
        /** The first time, Android wants the user to allow this app to install its updates. */
        @JavascriptInterface public void startUpdate() {
            runOnUiThread(() -> {
                if (getPackageManager().canRequestPackageInstalls()) { Updater.start(MainActivity.this); return; }
                try { startActivityForResult(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getPackageName())), ALLOW_UPDATE); }
                catch (ActivityNotFoundException e) { js("appUpdateState('failed',0)"); }
            });
        }
        /** The month-end notification uses this number and text. */
        @JavascriptInterface public void setReminder(int count, String title, String text) {
            ReminderReceiver.prefs(MainActivity.this).edit().putInt("owing", count).putString("title", title).putString("text", text).apply();
            if (count > 0 && Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
                runOnUiThread(() -> {
                    if (ReminderReceiver.prefs(MainActivity.this).getBoolean("asked", false)) return;
                    ReminderReceiver.prefs(MainActivity.this).edit().putBoolean("asked", true).apply();
                    requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 3);
                });
        }
    }
}

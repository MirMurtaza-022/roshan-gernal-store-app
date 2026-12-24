package com.roshangernalstore.khata;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The only part of the app that uses the internet. It reads the list of versions and gets the new app file.
 * It sends no records. Android installs the file only if it has the same signing key as this app.
 */
public class Updater extends BroadcastReceiver {
    private static final int MAX_LIST = 200_000, MAX_APP = 60_000_000;
    private static boolean busy;
    static volatile MainActivity screen;

    private static HttpURLConnection get(Context c, String path) throws IOException {
        HttpURLConnection h = (HttpURLConnection) new URL(c.getString(R.string.update_site) + path).openConnection();
        h.setConnectTimeout(15000);
        h.setReadTimeout(20000);
        h.setUseCaches(false);
        h.setRequestProperty("User-Agent", "RoshanGernalStore"); // The usual text names the phone model.
        h.setRequestProperty("Accept-Encoding", "identity");
        if (h.getResponseCode() != 200) { h.disconnect(); throw new IOException("answer " + h.getResponseCode()); }
        return h;
    }
    private static void tell(String state, int n) {
        MainActivity s = screen;
        if (s != null) s.js("appUpdateState('" + state + "'," + n + ")");
    }

    /** Gives the list of versions to the screen, or null if there is no internet. */
    static void check(Context c) {
        new Thread(() -> {
            String list = null;
            try {
                HttpURLConnection h = get(c, "/update.json");
                try (InputStream in = h.getInputStream()) {
                    ByteArrayOutputStream out = new ByteArrayOutputStream();
                    copy(in, out, MAX_LIST, 0);
                    list = out.toString("UTF-8");
                } finally { h.disconnect(); }
            } catch (IOException | RuntimeException e) { android.util.Log.i("Khata", "no update list: " + e); }
            MainActivity s = screen;
            if (s != null) s.js("appUpdate(" + (list == null ? "null" : org.json.JSONObject.quote(list)) + ")");
        }).start();
    }

    private static long copy(InputStream in, OutputStream out, long max, long size) throws IOException {
        byte[] part = new byte[16384];
        long total = 0;
        int shown = 0;
        for (int n; (n = in.read(part)) > 0; ) {
            total += n;
            if (total > max) throw new IOException("too large");
            out.write(part, 0, n);
            int now = size > 0 ? (int) (total * 100 / size) : 0;
            if (now >= shown + 5) tell("progress", shown = now);
        }
        return total;
    }

    /** Gets the app file and asks Android to install it. Android then asks the user. */
    static synchronized void start(Context context) {
        if (busy) return;
        busy = true;
        Context c = context.getApplicationContext();
        tell("progress", 0);
        new Thread(() -> {
            PackageInstaller installer = c.getPackageManager().getPackageInstaller();
            int id = -1;
            try {
                HttpURLConnection h = get(c, "/roshan-gernal-store.apk");
                try {
                    long size = h.getContentLengthLong();
                    PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    p.setAppPackageName(c.getPackageName()); // Android refuses a file of a different app.
                    id = installer.createSession(p);
                    try (PackageInstaller.Session s = installer.openSession(id)) {
                        try (InputStream in = h.getInputStream(); OutputStream out = s.openWrite("app", 0, size > 0 ? size : -1)) {
                            long total = copy(in, out, MAX_APP, size);
                            if (size > 0 && total != size) throw new IOException("incomplete file");
                            s.fsync(out);
                        }
                        // Android adds its answer to this message, so it must be changeable. Only our own receiver gets it.
                        PendingIntent answer = PendingIntent.getBroadcast(c, 2, new Intent(c, Updater.class),
                                PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0));
                        s.commit(answer.getIntentSender());
                        id = -1;
                    }
                } finally { h.disconnect(); }
            } catch (IOException | RuntimeException e) {
                android.util.Log.e("Khata", "update", e);
                if (id != -1) try { installer.abandonSession(id); } catch (RuntimeException x) { android.util.Log.e("Khata", "update", x); }
                tell("failed", 0);
            }
            synchronized (Updater.class) { busy = false; }
        }).start();
    }

    @Override public void onReceive(Context c, Intent i) {
        int status = i.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = i.getParcelableExtra(Intent.EXTRA_INTENT);
            MainActivity s = screen;
            tell("confirm", 0);
            if (question == null) return;
            if (s != null) s.startActivity(question); else c.startActivity(question.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (status != PackageInstaller.STATUS_SUCCESS) {
            android.util.Log.e("Khata", "update " + status + " " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
            tell(status == PackageInstaller.STATUS_FAILURE_ABORTED ? "cancelled" : "failed", 0);
        }
    }
}

package com.roshangernalstore.khata;

import android.accounts.Account;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.IntentSender;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.ClearTokenRequest;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import com.google.android.gms.tasks.Tasks;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.zip.GZIPInputStream;
import java.util.zip.GZIPOutputStream;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Backup in the user's own Google Drive. Google lets the app see only its own hidden folder there, not the user's files.
 * The records go from this phone to that account, and to no other place. One task runs at a time.
 * Each answer goes to the screen as appDrive(task, {ok, error, ...}).
 */
final class Drive {
    private static final String SCOPE = "https://www.googleapis.com/auth/drive.appdata";
    private static final int KEEP = 30, MAX = 50_000_000;
    private static final ExecutorService line = Executors.newSingleThreadExecutor();

    /** The code is a word that the screen can explain: offline, auth, full, google, cancelled or failed. */
    private static final class Fail extends Exception {
        Fail(String code, Throwable why) { super(code, why); }
    }
    private interface Work { JSONObject run() throws Exception; }

    private static void answer(String task, JSONObject a) {
        MainActivity s = Updater.screen;
        if (s != null) s.js("appDrive(" + JSONObject.quote(task) + "," + a + ")");
    }
    private static void fail(String task, Throwable e) {
        String code = e instanceof Fail ? e.getMessage() : e instanceof IOException ? "offline" : "failed";
        android.util.Log.w("Khata", task + " " + code, e);
        JSONObject a = new JSONObject();
        try { a.put("ok", false).put("error", code); } catch (JSONException x) { throw new IllegalStateException(x); }
        answer(task, a);
    }
    private static void later(String task, Work w) {
        line.execute(() -> {
            try {
                JSONObject a = w.run();
                if (a != null) answer(task, a.put("ok", true));
            } catch (Exception e) { fail(task, e); }
        });
    }

    // ---- Permission from Google ----

    private static Fail reason(ApiException e) {
        switch (e.getStatusCode()) {
            case 7: case 8: case 14: case 15: return new Fail("offline", e); // No connection, or too slow.
            case 4: case 5: case 6: return new Fail("auth", e); // The user must sign in or allow again.
            case 12501: case 16: return new Fail("cancelled", e);
            case 1: case 2: case 3: case 9: case 17: return new Fail("google", e); // No good Google Play services.
            default: return new Fail("failed", e);
        }
    }
    private static AuthorizationResult authorize(Context c, AuthorizationRequest r) throws Fail, InterruptedException {
        try { return Tasks.await(Identity.getAuthorizationClient(c).authorize(r), 60, TimeUnit.SECONDS); }
        catch (ExecutionException e) { throw e.getCause() instanceof ApiException ? reason((ApiException) e.getCause()) : new Fail("failed", e); }
        catch (TimeoutException e) { throw new Fail("offline", e); }
    }
    private static String tokenOf(AuthorizationResult r) throws Fail {
        // The user can leave the Drive box empty on the Google screen.
        if (r.getAccessToken() == null || !r.getGrantedScopes().contains(SCOPE)) throw new Fail("auth", null);
        return r.getAccessToken();
    }
    private static AuthorizationRequest.Builder request() {
        return new AuthorizationRequest.Builder().setRequestedScopes(Collections.singletonList(new Scope(SCOPE)));
    }
    /** Gets a key for one hour without a question, or fails with "auth". */
    private static String token(Context c, String email) throws Fail, InterruptedException {
        String test = c.getString(R.string.drive_test_key);
        if (!test.isEmpty()) return test;
        AuthorizationResult r = authorize(c, request().setAccount(new Account(email, "com.google")).build());
        if (r.hasResolution()) throw new Fail("auth", null);
        return tokenOf(r);
    }

    /** Shows the Google screen where the user selects an account and allows the backup. */
    static void connect(MainActivity a, int code) {
        Context c = a.getApplicationContext();
        later("driveConnect", () -> {
            String test = c.getString(R.string.drive_test_key);
            if (!test.isEmpty()) return account(c, test);
            AuthorizationResult r = authorize(c, request().setPrompt(AuthorizationRequest.Prompt.SELECT_ACCOUNT).build());
            if (!r.hasResolution()) return account(c, tokenOf(r));
            PendingIntent question = r.getPendingIntent();
            a.runOnUiThread(() -> {
                try { a.startIntentSenderForResult(question.getIntentSender(), code, null, 0, 0, 0); }
                catch (IntentSender.SendIntentException | RuntimeException e) { fail("driveConnect", e); }
            });
            return null; // connected() gives the answer.
        });
    }
    static void connected(Context c, Intent data) {
        later("driveConnect", () -> {
            if (data == null) throw new Fail("cancelled", null);
            try { return account(c, tokenOf(Identity.getAuthorizationClient(c).getAuthorizationResultFromIntent(data))); }
            catch (ApiException e) { throw reason(e); }
        });
    }
    private static JSONObject account(Context c, String key) throws Exception {
        Call call = new Call(c, null, key);
        String email = new JSONObject(call.text("GET", "/drive/v3/about?fields=user(emailAddress)")).getJSONObject("user").getString("emailAddress");
        return new JSONObject().put("email", email).put("files", list(call));
    }

    // ---- Files ----

    static void save(Context c, String email, String device, String day, int people, String text) {
        later("driveSave", () -> {
            Call call = new Call(c, email, null);
            String start = "khanta-" + device + "-", name = start + day + ".json.gz";
            JSONArray before = list(call);
            JSONObject about = new JSONObject().put("name", name).put("mimeType", "application/gzip").put("parents", new JSONArray().put("appDataFolder"))
                    .put("appProperties", new JSONObject().put("people", String.valueOf(people)));
            String made = new JSONObject(call.text("POST", "/upload/drive/v3/files?uploadType=multipart&fields=id", about.toString(), zip(text))).getString("id");
            // The new file is safe in Drive now. Only then remove the older file of the same day, and the files after 30 days of backups.
            List<String> days = new ArrayList<>();
            for (int i = 0; i < before.length(); i++) {
                String n = before.getJSONObject(i).getString("name");
                if (n.startsWith(start) && !n.equals(name) && !days.contains(n)) days.add(n);
            }
            Collections.sort(days, Collections.reverseOrder());
            for (int i = 0; i < before.length(); i++) {
                JSONObject f = before.getJSONObject(i);
                String n = f.getString("name");
                if (!n.startsWith(start) || f.getString("id").equals(made) || (!n.equals(name) && days.indexOf(n) < KEEP - 1)) continue;
                try { call.text("DELETE", "/drive/v3/files/" + f.getString("id")); }
                catch (IOException | Fail e) { android.util.Log.w("Khata", "old backup stays", e); } // The next backup tries again.
            }
            return new JSONObject();
        });
    }
    static void list(Context c, String email) { later("driveList", () -> new JSONObject().put("files", list(new Call(c, email, null)))); }
    static void get(Context c, String email, String id) {
        later("driveGet", () -> {
            if (!id.matches("[\\w-]+")) throw new Fail("failed", null);
            byte[] zipped = new Call(c, email, null).bytes("GET", "/drive/v3/files/" + id + "?alt=media", null, null);
            try (InputStream in = new GZIPInputStream(new ByteArrayInputStream(zipped))) { return new JSONObject().put("text", new String(read(in), StandardCharsets.UTF_8)); }
            catch (IOException e) { throw new Fail("failed", e); }
        });
    }
    private static JSONArray list(Call call) throws Exception {
        return new JSONObject(call.text("GET", "/drive/v3/files?spaces=appDataFolder&pageSize=1000&orderBy=modifiedTime%20desc&fields=files(id,name,modifiedTime,appProperties)")).getJSONArray("files");
    }
    private static byte[] zip(String text) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (OutputStream z = new GZIPOutputStream(out)) { z.write(text.getBytes(StandardCharsets.UTF_8)); }
        return out.toByteArray();
    }
    private static byte[] read(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] part = new byte[16384];
        for (int n; (n = in.read(part)) > 0; ) {
            if (out.size() + n > MAX) throw new IOException("too large");
            out.write(part, 0, n);
        }
        return out.toByteArray();
    }

    /** Talks to Google Drive. If the key is too old, gets a new one and tries one more time. */
    private static final class Call {
        private final Context c;
        private final String email;
        private String key;
        private boolean renewed;
        Call(Context c, String email, String key) { this.c = c; this.email = email; this.key = key; }

        String text(String method, String path) throws Exception { return text(method, path, null, null); }
        String text(String method, String path, String about, byte[] file) throws Exception { return new String(bytes(method, path, about, file), StandardCharsets.UTF_8); }
        byte[] bytes(String method, String path, String about, byte[] file) throws Exception {
            if (key == null) key = token(c, email);
            HttpURLConnection h = (HttpURLConnection) new URL(c.getString(R.string.drive_site) + path).openConnection();
            try {
                h.setRequestMethod(method);
                h.setConnectTimeout(15000);
                h.setReadTimeout(60000);
                h.setUseCaches(false);
                h.setRequestProperty("Authorization", "Bearer " + key);
                h.setRequestProperty("User-Agent", "Khanta"); // The usual text names the phone model.
                if (file != null) {
                    String mark = "khanta" + UUID.randomUUID();
                    ByteArrayOutputStream body = new ByteArrayOutputStream();
                    body.write(("--" + mark + "\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n" + about + "\r\n--" + mark + "\r\nContent-Type: application/gzip\r\n\r\n").getBytes(StandardCharsets.UTF_8));
                    body.write(file);
                    body.write(("\r\n--" + mark + "--\r\n").getBytes(StandardCharsets.UTF_8));
                    h.setRequestProperty("Content-Type", "multipart/related; boundary=" + mark);
                    h.setDoOutput(true);
                    h.setFixedLengthStreamingMode(body.size());
                    try (OutputStream out = h.getOutputStream()) { body.writeTo(out); }
                }
                int status = h.getResponseCode();
                if (status / 100 == 2) {
                    if (status == 204) return new byte[0];
                    try (InputStream in = h.getInputStream()) { return read(in); }
                }
                String why = "";
                try (InputStream in = h.getErrorStream()) { if (in != null) why = new String(read(in), StandardCharsets.UTF_8); } catch (IOException e) { /* The number is enough. */ }
                if (status == 401) {
                    if (renewed || email == null) throw new Fail("auth", null);
                    renewed = true;
                    if (c.getString(R.string.drive_test_key).isEmpty()) {
                        try { Tasks.await(Identity.getAuthorizationClient(c).clearToken(ClearTokenRequest.builder().setToken(key).build()), 30, TimeUnit.SECONDS); }
                        catch (ExecutionException | TimeoutException e) { throw new Fail("auth", e); }
                    }
                    key = null;
                } else if (why.contains("storageQuotaExceeded")) throw new Fail("full", null);
                else if (why.contains("insufficientPermissions") || why.contains("ACCESS_TOKEN_SCOPE_INSUFFICIENT")) throw new Fail("auth", null);
                else throw new Fail(status == 429 || status >= 500 ? "offline" : "failed", new IOException(status + " " + why));
            } finally { h.disconnect(); }
            return bytes(method, path, about, file);
        }
    }
    private Drive() {}
}

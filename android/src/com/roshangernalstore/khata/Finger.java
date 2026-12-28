package com.roshangernalstore.khata;

import android.annotation.TargetApi;
import android.app.Activity;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import java.util.function.Consumer;

/** Asks for a fingerprint. Only Android 10 and later use this class. */
@TargetApi(29)
class Finger {
    private static CancellationSignal open;

    static boolean ready(Activity a) {
        BiometricManager m = a.getSystemService(BiometricManager.class);
        if (m == null) return false;
        int state = Build.VERSION.SDK_INT >= 30 ? m.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) : m.canAuthenticate();
        return state == BiometricManager.BIOMETRIC_SUCCESS;
    }

    static void ask(Activity a, String title, String cancel, Consumer<Boolean> answer) {
        if (open != null) return; // The question is already on the screen.
        CancellationSignal signal = open = new CancellationSignal();
        try {
            new BiometricPrompt.Builder(a).setTitle(title).setConfirmationRequired(false)
                .setNegativeButton(cancel, a.getMainExecutor(), (d, w) -> { open = null; answer.accept(false); })
                .build().authenticate(signal, a.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                    @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult r) { open = null; answer.accept(true); }
                    @Override public void onAuthenticationError(int code, CharSequence text) { open = null; answer.accept(false); }
                });
        } catch (RuntimeException e) {
            open = null;
            android.util.Log.e("Khata", "fingerprint", e);
            answer.accept(false);
        }
    }
}

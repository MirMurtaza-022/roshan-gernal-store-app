package test.pay.stub;
/** Test only: takes the place of a payment app and logs the number that the payment page copied. */
public class Stub extends android.app.Activity {
    @Override public void onWindowFocusChanged(boolean focus) {
        if (!focus) return;
        android.content.ClipData c = getSystemService(android.content.ClipboardManager.class).getPrimaryClip();
        android.util.Log.i("PayStub", getIntent().getData() + "|" + (c == null ? "" : c.getItemAt(0).getText()));
    }
}

package test.whatsapp.stub;
/** Test only: takes the place of WhatsApp and logs what our app gives it. */
public class Stub extends android.app.Activity {
    @Override protected void onCreate(android.os.Bundle b) {
        super.onCreate(b);
        android.net.Uri u = getIntent().getData();
        android.util.Log.i("WAStub", u.getQueryParameter("phone") + "|" + u.getQueryParameter("text").replace("\n", " "));
        finish();
    }
}

package com.roshangernalstore.khata;

import android.app.*;
import android.content.*;
import java.util.Calendar;

/** Shows one notification at 6 pm on the last day of each month, if someone must still pay. */
public class ReminderReceiver extends BroadcastReceiver {
    private static final String FIRE = "com.roshangernalstore.khata.MONTH_END";
    private static final long WEEK = 7L * 24 * 3600 * 1000;

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("reminder", Context.MODE_PRIVATE); }

    static long nextMonthEnd(long now) {
        Calendar c = Calendar.getInstance();
        c.setTimeInMillis(now);
        for (int i = 0; ; i++) {
            c.set(Calendar.DAY_OF_MONTH, c.getActualMaximum(Calendar.DAY_OF_MONTH));
            c.set(Calendar.HOUR_OF_DAY, 18); c.set(Calendar.MINUTE, 0); c.set(Calendar.SECOND, 0); c.set(Calendar.MILLISECOND, 0);
            if (c.getTimeInMillis() > now) return c.getTimeInMillis();
            c.set(Calendar.DAY_OF_MONTH, 1);
            c.add(Calendar.MONTH, 1);
        }
    }

    /** Sets the next alarm. If the phone was off at the last one, shows it now. */
    static void schedule(Context c) {
        long now = System.currentTimeMillis(), planned = prefs(c).getLong("next", 0);
        if (planned > 0 && planned <= now && now - planned < WEEK) show(c);
        long next = nextMonthEnd(now);
        prefs(c).edit().putLong("next", next).apply();
        PendingIntent p = PendingIntent.getBroadcast(c, 0, new Intent(c, ReminderReceiver.class).setAction(FIRE), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        c.getSystemService(AlarmManager.class).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, p);
    }

    @Override public void onReceive(Context c, Intent i) { schedule(c); }

    private static void show(Context c) {
        int n = prefs(c).getInt("owing", 0);
        if (n == 0) return;
        String text = prefs(c).getString("text", "People who must still pay you: " + n + ". Tap to send WhatsApp messages.");
        NotificationManager m = c.getSystemService(NotificationManager.class);
        m.createNotificationChannel(new NotificationChannel("month", "Month-end reminders", NotificationManager.IMPORTANCE_HIGH));
        PendingIntent open = PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class).putExtra("remind", true)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        m.notify(1, new Notification.Builder(c, "month").setSmallIcon(R.drawable.notify).setColor(0xff0b5d4e)
                .setContentTitle(prefs(c).getString("title", "Month end: send reminders"))
                .setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
                .setContentIntent(open).setAutoCancel(true).build());
    }
}

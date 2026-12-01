package com.menumoney;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;

public class LoanDueReminderReceiver extends BroadcastReceiver {

    private static final String TAG = "LoanDueReminderReceiver";
    private static final String PREFS = "menumoney_loan_widget";
    private static final String CHANNEL_ID = "loan_due_reminders";
    private static final int NOTIFICATION_ID = 7318;

    public static final String ACTION_SHOW_REMINDER =
            "com.menumoney.SHOW_LOAN_DUE_REMINDER";
    public static final String EXTRA_DUE_AT = "loanDueAt";

    @Override
    public void onReceive(Context context, Intent intent) {

        if (context == null || intent == null
                || !ACTION_SHOW_REMINDER.equals(intent.getAction())) {
            return;
        }

        SharedPreferences prefs =
                context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);

        boolean hasCustomerData = prefs.getBoolean("hasCustomerData", false);
        boolean paymentDue = prefs.getBoolean("paymentDue", false);
        long alarmDueAt = intent.getLongExtra(EXTRA_DUE_AT, 0L);

        if (!hasCustomerData || !paymentDue || alarmDueAt <= 0L) {
            Log.d(TAG, "Reminder is no longer active.");
            return;
        }

        String dueDate = prefs.getString("dueDate", "");
        String dueTime = prefs.getString("dueTime", "09:00");
        java.util.Calendar dueCalendar =
                LoanCalendarManager.parseDueDate(dueDate, dueTime);

        if (dueCalendar == null
                || dueCalendar.getTimeInMillis() != alarmDueAt) {
            Log.d(TAG, "Ignoring an outdated loan reminder alarm.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.POST_NOTIFICATIONS
                ) != PackageManager.PERMISSION_GRANTED) {
            Log.w(TAG, "Notification permission is not granted.");
            return;
        }

        showReminder(context, prefs);
    }

    private void showReminder(Context context, SharedPreferences prefs) {

        NotificationManager notificationManager =
                (NotificationManager) context.getSystemService(
                        Context.NOTIFICATION_SERVICE
                );

        if (notificationManager == null) {
            Log.e(TAG, "Notification service is unavailable.");
            return;
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(
                    CHANNEL_ID,
                    "Loan payment reminders",
                    NotificationManager.IMPORTANCE_HIGH
            );
            channel.setDescription("Reminders for upcoming loan payments.");
            notificationManager.createNotificationChannel(channel);
        }

        Intent launchIntent = context.getPackageManager()
                .getLaunchIntentForPackage(context.getPackageName());
        PendingIntent contentIntent = null;

        if (launchIntent != null) {
            launchIntent.addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK
                            | Intent.FLAG_ACTIVITY_CLEAR_TOP
            );
            contentIntent = PendingIntent.getActivity(
                    context,
                    NOTIFICATION_ID,
                    launchIntent,
                    PendingIntent.FLAG_UPDATE_CURRENT
                            | PendingIntent.FLAG_IMMUTABLE
            );
        }

        String amount = prefs.getString("amount", "Payment due");
        String bankName = prefs.getString("bankName", "");
        String message = bankName.isEmpty()
                ? amount
                : amount + " - " + bankName;

        NotificationCompat.Builder notification =
                new NotificationCompat.Builder(context, CHANNEL_ID)
                        .setSmallIcon(context.getApplicationInfo().icon)
                        .setContentTitle("Loan payment due")
                        .setContentText(message)
                        .setStyle(new NotificationCompat.BigTextStyle().bigText(
                                message + "\nOpen MenuMoney to view your loan details."
                        ))
                        .setPriority(NotificationCompat.PRIORITY_HIGH)
                        .setAutoCancel(true);

        if (contentIntent != null) {
            notification.setContentIntent(contentIntent);
        }

        try {
            notificationManager.notify(NOTIFICATION_ID, notification.build());
        } catch (SecurityException e) {
            Log.e(TAG, "Could not post loan reminder notification.", e);
        }
    }
}

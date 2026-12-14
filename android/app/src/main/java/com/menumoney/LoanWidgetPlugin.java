
package com.menumoney;

import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashSet;
import java.util.Set;
import java.util.UUID;

@CapacitorPlugin(name = "LoanWidget")
public class LoanWidgetPlugin extends Plugin {

    private static final String TAG = "LoanWidgetPlugin";

    private static final String PREFS = "menumoney_loan_widget";

    private static final String CONSENT_PREFS =
            "menumoney_floating_consent";

    private static final String PREF_SNOOZE_COUNT =
            "reminderSnoozeCount";

    public static final String ACTION_REFRESH_REPAYMENT =
            "com.menumoney.REFRESH_REPAYMENT";

    // =========================================================
    // UPDATE LOAN AND FLOATING REMINDER DATA
    // =========================================================

    @PluginMethod
    public void updateData(PluginCall call) {

        String userId = call.getString("userId");

        if (userId == null || userId.trim().isEmpty()) {
            call.reject("User ID is required.");
            return;
        }

        Context context = getContext();

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        // -----------------------------------------------------
        // CUSTOMER REPAYMENT DATA
        // -----------------------------------------------------

        String amount = call.getString(
                "amount",
                "No payment due"
        );

        String dueDate = call.getString(
                "dueDate",
                "—"
        );

        String accountNumber = call.getString(
                "accountNumber",
                ""
        );

        String bankName = call.getString(
                "bankName",
                ""
        );

        String message = call.getString(
                "message",
                "Check your next loan installment and repayment details."
        );

        boolean requestedPaymentDue = Boolean.TRUE.equals(
                call.getBoolean("paymentDue", false)
        );

        boolean floatingEnabled = Boolean.TRUE.equals(
                call.getBoolean("floatingReminderEnabled", false)
        );

        // -----------------------------------------------------
        // UNPAID INSTALLMENTS
        // -----------------------------------------------------

        JSArray ids = call.getArray("unpaidInstallmentIds");

        if (ids == null) {
            call.reject("Unpaid installment IDs are required.");
            return;
        }

        Set<String> currentIds = new HashSet<>();

        for (int i = 0; i < ids.length(); i++) {

            String id = ids.optString(i, "");

            if (id != null && !id.trim().isEmpty()) {
                currentIds.add(id.trim());
            }
        }

        boolean paymentDue = requestedPaymentDue
                || !currentIds.isEmpty();

        if (!requestedPaymentDue && !currentIds.isEmpty()) {
            Log.w(
                    TAG,
                    "Payment due flag did not match unpaid installment IDs."
            );
        }

        // -----------------------------------------------------
        // PREVIOUS PAYMENT TRACKING
        // -----------------------------------------------------

        String previousUserId = prefs.getString(
                "activeUserId",
                ""
        );

        long nextReminderAt = prefs.getLong(
                "nextReminderAt",
                0L
        );

        String nextInstallmentId = call.getString(
                "nextInstallmentId",
                ""
        );

        long nextInstallmentDueAt = call.getLong(
                "nextInstallmentDueAt",
                0L
        );

        String previousReminderInstallmentId = prefs.getString(
                "nextReminderInstallmentId",
                ""
        );

        long previousInstallmentDueAt = prefs.getLong(
                "nextInstallmentDueAt",
                0L
        );

        long reminderSnoozeUntil = prefs.getLong(
                "reminderSnoozeUntil",
                0L
        );

        boolean accountChanged = !userId.equals(previousUserId);
        boolean previouslyDue = prefs.getBoolean(
                "paymentDue",
                false
        );

        if (accountChanged) {

            Log.d(
                    TAG,
                    "Account changed. Resetting previous payment tracking."
            );

            nextReminderAt = 0L;
            reminderSnoozeUntil = 0L;
        }

        boolean reminderAnchorChanged =
                !nextInstallmentId.equals(previousReminderInstallmentId)
                        || nextInstallmentDueAt != previousInstallmentDueAt;

        boolean reminderCurrentlyShown = prefs.getBoolean(
                "reminderCurrentlyShown",
                false
        );

        if (!paymentDue) {
            nextReminderAt = 0L;
            reminderSnoozeUntil = 0L;
            reminderCurrentlyShown = false;
        } else if (accountChanged
                || !previouslyDue
                || nextReminderAt <= 0L
                || reminderAnchorChanged) {

            nextReminderAt = nextInstallmentDueAt > 0L
                    ? nextInstallmentDueAt
                    : System.currentTimeMillis();
            reminderSnoozeUntil = 0L;
            reminderCurrentlyShown = false;

            Log.d(
                    TAG,
                    "Reminder scheduled for installment due time: "
                            + nextReminderAt
            );
        }

        // -----------------------------------------------------
        // SAVE CUSTOMER DATA
        // -----------------------------------------------------

        SharedPreferences.Editor editor = prefs.edit();

        editor.putString("amount", amount);
        editor.putString("dueDate", dueDate);
        editor.putString("accountNumber", accountNumber);
        editor.putString("bankName", bankName);
        editor.putString("message", message);

        editor.putString("activeUserId", userId);

        editor.putBoolean("paymentDue", paymentDue);
        editor.putBoolean("floatingReminderEnabled", floatingEnabled);
        editor.putBoolean("hasCustomerData", true);

        editor.putStringSet(
                "unpaidInstallmentIds",
                new HashSet<>(currentIds)
        );

        editor.putLong(
                "nextReminderAt",
                nextReminderAt
        );

        editor.putString(
                "nextReminderInstallmentId",
                paymentDue ? nextInstallmentId : ""
        );

        editor.putLong(
                "nextInstallmentDueAt",
                paymentDue ? nextInstallmentDueAt : 0L
        );

        editor.putLong(
                "reminderSnoozeUntil",
                reminderSnoozeUntil
        );

        editor.putBoolean(
                "reminderCurrentlyShown",
                reminderCurrentlyShown
        );

        // -----------------------------------------------------
        // SAVE ADMIN APPEARANCE SETTINGS
        //
        // These arguments are optional.
        // If omitted, existing saved settings are preserved.
        // -----------------------------------------------------

        saveAppearanceSettings(call, prefs, editor);

        boolean saved = editor.commit();

        if (!saved) {

            call.reject("Could not save loan reminder data.");
            return;
        }

        Log.d(TAG, "Loan widget data saved successfully.");
        Log.d(TAG, "User ID: " + userId);
        Log.d(TAG, "Payment due: " + paymentDue);
        Log.d(TAG, "Unpaid installments: " + currentIds.size());
        Log.d(TAG, "Admin enabled: " + floatingEnabled);

        // -----------------------------------------------------
        // UPDATE WIDGET AND RECONCILE FLOATING REMINDER
        // -----------------------------------------------------

        try {

            LoanWidget.updateWidget(context);

            reconcileFloatingReminder(context, false);

            call.resolve(
                    new JSObject()
                            .put("success", true)
                            .put("paymentDue", paymentDue)
                            .put("floatingReminderEnabled", floatingEnabled)
                            .put("appearanceSaved", true)
            );

        } catch (Exception e) {

            Log.e(
                    TAG,
                    "Error updating native loan widget.",
                    e
            );

            call.reject(
                    "Widget update failed: " + e.getMessage()
            );
        }
    }

    // =========================================================
    // SAVE ADMIN APPEARANCE SETTINGS
    // =========================================================

    private void saveAppearanceSettings(
            PluginCall call,
            SharedPreferences prefs,
            SharedPreferences.Editor editor
    ) {

        // Width
        int width = call.getInt(
                "reminderWidth",
                prefs.getInt("reminderWidth", 320)
        );

        // Background colour
        String backgroundHex = call.getString(
                "reminderBackgroundHex",
                prefs.getString("reminderBackgroundHex", "#173B68")
        );

        // Text colour
        String textColor = call.getString(
                "reminderTextColor",
                prefs.getString("reminderTextColor", "#FFFFFF")
        );

        // Text size
        Double textSizeValue = call.getDouble(
                "reminderTextSize",
                (double) prefs.getFloat("reminderTextSize", 14f)
        );

        float textSize = textSizeValue == null
                ? 14f
                : textSizeValue.floatValue();

        // Corner radius
        int cornerRadius = call.getInt(
                "reminderCornerRadius",
                prefs.getInt("reminderCornerRadius", 18)
        );

        // Horizontal padding
        int horizontalPadding = call.getInt(
                "reminderHorizontalPadding",
                prefs.getInt("reminderHorizontalPadding", 20)
        );

        // Vertical padding
        int verticalPadding = call.getInt(
                "reminderVerticalPadding",
                prefs.getInt("reminderVerticalPadding", 16)
        );

        // Vertical screen position
        int positionY = call.getInt(
                "reminderPositionY",
                prefs.getInt("reminderPositionY", 100)
        );

        // -----------------------------------------------------
        // VALIDATE NUMERIC VALUES
        // -----------------------------------------------------

        width = Math.max(200, Math.min(width, 600));

        textSize = Math.max(
                10f,
                Math.min(textSize, 30f)
        );

        cornerRadius = Math.max(
                0,
                Math.min(cornerRadius, 50)
        );

        horizontalPadding = Math.max(
                0,
                Math.min(horizontalPadding, 60)
        );

        verticalPadding = Math.max(
                0,
                Math.min(verticalPadding, 60)
        );

        positionY = Math.max(
                0,
                Math.min(positionY, 2000)
        );

        // -----------------------------------------------------
        // VALIDATE HEX COLOURS
        // -----------------------------------------------------

        if (!isValidHexColor(backgroundHex)) {

            Log.w(
                    TAG,
                    "Invalid background colour. Using default."
            );

            backgroundHex = "#173B68";
        }

        if (!isValidHexColor(textColor)) {

            Log.w(
                    TAG,
                    "Invalid text colour. Using default."
            );

            textColor = "#FFFFFF";
        }

        backgroundHex = backgroundHex.toUpperCase();
        textColor = textColor.toUpperCase();

        // -----------------------------------------------------
        // SAVE APPEARANCE PREFERENCES
        // -----------------------------------------------------

        editor.putInt("reminderWidth", width);

        editor.putString(
                "reminderBackgroundHex",
                backgroundHex
        );

        editor.putString(
                "reminderTextColor",
                textColor
        );

        editor.putFloat(
                "reminderTextSize",
                textSize
        );

        editor.putInt(
                "reminderCornerRadius",
                cornerRadius
        );

        editor.putInt(
                "reminderHorizontalPadding",
                horizontalPadding
        );

        editor.putInt(
                "reminderVerticalPadding",
                verticalPadding
        );

        editor.putInt(
                "reminderPositionY",
                positionY
        );

        Log.d(
                TAG,
                "Floating reminder appearance settings prepared."
        );
    }

    private boolean isValidHexColor(String color) {

        return color != null
                && color.matches("^#[0-9A-Fa-f]{6}$");
    }

    // =========================================================
    // CLEAR LOAN DATA
    // =========================================================

    @PluginMethod
    public void getReminderDeviceId(PluginCall call) {

        SharedPreferences prefs = getContext().getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        String deviceId = prefs.getString("reminderDeviceId", "");

        if (deviceId.isEmpty()) {
            deviceId = UUID.randomUUID().toString();

            boolean saved = prefs.edit()
                    .putString("reminderDeviceId", deviceId)
                    .commit();

            if (!saved) {
                call.reject("Could not save the reminder device ID.");
                return;
            }
        }

        call.resolve(
                new JSObject().put("deviceId", deviceId)
        );
    }

    @PluginMethod
    public void consumeRepaymentRefreshRequest(PluginCall call) {

        Intent intent = getActivity().getIntent();
        boolean refreshRequested = intent != null
                && intent.getBooleanExtra(
                        ACTION_REFRESH_REPAYMENT,
                        false
                );

        if (refreshRequested) {
            intent.removeExtra(ACTION_REFRESH_REPAYMENT);
            getActivity().setIntent(intent);
        }

        SharedPreferences prefs = getContext().getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        String userId = prefs.getString("activeUserId", "");
        SharedPreferences consentPrefs = getContext().getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );
        boolean pending = refreshRequested
                && !userId.isEmpty()
                && consentPrefs.getBoolean("enabled_" + userId, false);

        JSObject result = new JSObject();
        result.put("pending", pending);
        result.put("userId", userId);

        call.resolve(result);
    }

    @PluginMethod
    public void updateRepaymentData(PluginCall call) {

        Context context = getContext();

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        String userId = prefs.getString("activeUserId", "");

        if (userId.isEmpty()) {
            call.reject("No saved repayment account is available.");
            return;
        }

        SharedPreferences consentPrefs = context.getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );

        if (!consentPrefs.getBoolean("enabled_" + userId, false)) {
            call.reject("Floating repayment reminder consent is disabled.");
            return;
        }

        JSArray ids = call.getArray("unpaidInstallmentIds");

        if (ids == null) {
            call.reject("Unpaid installment IDs are required.");
            return;
        }

        Set<String> unpaidIds = new HashSet<>();

        for (int i = 0; i < ids.length(); i++) {
            String id = ids.optString(i, "");

            if (id != null && !id.trim().isEmpty()) {
                unpaidIds.add(id.trim());
            }
        }

        boolean paymentDue = Boolean.TRUE.equals(
                call.getBoolean("paymentDue", false)
        );

        String nextInstallmentId = call.getString(
                "nextInstallmentId",
                ""
        );

        long nextInstallmentDueAt = call.getLong(
                "nextInstallmentDueAt",
                0L
        );

        if (paymentDue != !unpaidIds.isEmpty()
                || (paymentDue
                && (nextInstallmentId.trim().isEmpty()
                || nextInstallmentDueAt <= 0L))) {
            call.reject("Refreshed repayment data is inconsistent.");
            return;
        }

        boolean previouslyDue = prefs.getBoolean(
                "paymentDue",
                false
        );

        boolean anchorChanged =
                !nextInstallmentId.equals(
                        prefs.getString("nextReminderInstallmentId", "")
                )
                        || nextInstallmentDueAt != prefs.getLong(
                                "nextInstallmentDueAt",
                                0L
                        );

        long nextReminderAt = prefs.getLong("nextReminderAt", 0L);
        long snoozeUntil = prefs.getLong("reminderSnoozeUntil", 0L);
        boolean currentlyShown = prefs.getBoolean(
                "reminderCurrentlyShown",
                false
        );

        boolean resetSnoozeCount = false;

        if (!paymentDue) {
            nextReminderAt = 0L;
            snoozeUntil = 0L;
            currentlyShown = false;
            resetSnoozeCount = true;
        } else if (!previouslyDue || anchorChanged) {
            nextReminderAt = nextInstallmentDueAt > 0L
                    ? nextInstallmentDueAt
                    : System.currentTimeMillis();
            snoozeUntil = 0L;
            currentlyShown = false;
            resetSnoozeCount = true;
        }

        SharedPreferences.Editor editor = prefs.edit()
                .putString(
                        "amount",
                        call.getString("amount", "No payment due")
                )
                .putString(
                        "dueDate",
                        call.getString("dueDate", "—")
                )
                .putBoolean("paymentDue", paymentDue)
                .putBoolean("hasCustomerData", true)
                .putStringSet("unpaidInstallmentIds", unpaidIds)
                .putString(
                        "nextReminderInstallmentId",
                        paymentDue ? nextInstallmentId : ""
                )
                .putLong(
                        "nextInstallmentDueAt",
                        paymentDue ? nextInstallmentDueAt : 0L
                )
                .putLong("nextReminderAt", nextReminderAt)
                .putLong("reminderSnoozeUntil", snoozeUntil)
                .putBoolean("reminderCurrentlyShown", currentlyShown);

        if (resetSnoozeCount) {
            editor.putInt(PREF_SNOOZE_COUNT, 0);
        }

        if (!editor.commit()) {
            call.reject("Could not save refreshed repayment data.");
            return;
        }

        LoanWidget.updateWidget(context);

        if (paymentDue) {
            reconcileFloatingReminder(context, false);
        } else {
            FloatingReminderService.cancelReminderRecheck(context);
            stopFloatingReminder(context);
        }

        call.resolve(
                new JSObject().put("success", true)
        );
    }

    @PluginMethod
    public void clearData(PluginCall call) {

        Context context = getContext();

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        // Keep global appearance settings and the per-installation
        // reminder device ID when customer data is cleared.

        SharedPreferences.Editor editor = prefs.edit();

        editor.remove("amount");
        editor.remove("dueDate");
        editor.remove("dueTime");
        editor.remove("accountNumber");
        editor.remove("bankName");
        editor.remove("message");

        editor.remove("activeUserId");

        editor.remove("paymentDue");
        editor.remove("floatingReminderEnabled");
        editor.remove("hasCustomerData");

        editor.remove("unpaidInstallmentIds");
        editor.remove("reminderSnoozeUntil");
        editor.remove("nextReminderAt");
        editor.remove("reminderCurrentlyShown");
        editor.remove("nextReminderInstallmentId");
        editor.remove("nextInstallmentDueAt");
        editor.remove("lastLoanTransactionAt");
        editor.remove("lastReminderTransactionId");

        LoanCalendarManager.cancelLocalReminder(context);

        boolean cleared = editor.commit();

        stopFloatingReminder(context);

        FloatingReminderService.cancelReminderRecheck(context);

        LoanWidget.updateWidget(context);

        Log.w(TAG, "Loan widget customer data cleared.");

        if (!cleared) {

            call.reject("Could not clear loan widget data.");
            return;
        }

        call.resolve(
                new JSObject().put("success", true)
        );
    }

    // =========================================================
    // GET FLOATING REMINDER CONSENT STATUS
    // =========================================================

    @PluginMethod
    public void getFloatingReminderConsentStatus(PluginCall call) {

        String userId = call.getString("userId");

        if (userId == null || userId.trim().isEmpty()) {

            call.reject("User ID is required.");
            return;
        }

        SharedPreferences consentPrefs = getContext()
                .getSharedPreferences(
                        CONSENT_PREFS,
                        Context.MODE_PRIVATE
                );

        boolean overlayGranted =
                Settings.canDrawOverlays(getContext());

        AlarmManager alarmManager =
                (AlarmManager) getContext().getSystemService(
                        Context.ALARM_SERVICE
                );

        boolean exactAlarmGranted =
                Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                        || (alarmManager != null
                        && alarmManager.canScheduleExactAlarms());

        JSObject result = new JSObject()
                .put(
                        "asked",
                        consentPrefs.getBoolean(
                                "asked_" + userId,
                                false
                        )
                )
                .put(
                        "enabled",
                        consentPrefs.getBoolean(
                                "enabled_" + userId,
                                false
                        )
                )
                .put("overlayGranted", overlayGranted)
                .put("exactAlarmGranted", exactAlarmGranted);

        Log.d(
                TAG,
                "Consent status for " + userId + ": " + result
        );

        call.resolve(result);
    }

    // =========================================================
    // CHECK OVERLAY PERMISSION
    // =========================================================

    @PluginMethod
    public void checkOverlayPermission(PluginCall call) {

        boolean granted =
                Settings.canDrawOverlays(getContext());

        Log.d(TAG, "Overlay permission: " + granted);

        call.resolve(
                new JSObject().put("granted", granted)
        );
    }

    // =========================================================
    // REQUEST OVERLAY PERMISSION
    // =========================================================

    @PluginMethod
    public void requestOverlayPermission(PluginCall call) {

        Context context = getContext();

        if (Settings.canDrawOverlays(context)) {

            call.resolve(
                    new JSObject().put("granted", true)
            );

            return;
        }

        try {

            Intent intent = new Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:" + context.getPackageName())
            );

            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);

            context.startActivity(intent);

            Log.d(
                    TAG,
                    "Opened Android overlay permission settings."
            );

            call.resolve(
                    new JSObject().put("granted", false)
            );

        } catch (Exception e) {

            Log.e(
                    TAG,
                    "Could not open overlay settings.",
                    e
            );

            call.reject(
                    "Could not open overlay settings: " + e.getMessage()
            );
        }
    }

    // =========================================================
    // CHECK EXACT ALARM ACCESS
    // =========================================================

    @PluginMethod
    public void checkExactAlarmPermission(PluginCall call) {

        AlarmManager alarmManager =
                (AlarmManager) getContext().getSystemService(
                        Context.ALARM_SERVICE
                );

        boolean granted =
                Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                        || (alarmManager != null
                        && alarmManager.canScheduleExactAlarms());

        call.resolve(
                new JSObject().put("granted", granted)
        );
    }

    // =========================================================
    // REQUEST EXACT ALARM ACCESS
    // =========================================================

    @PluginMethod
    public void requestExactAlarmPermission(PluginCall call) {

        Context context = getContext();

        AlarmManager alarmManager =
                (AlarmManager) context.getSystemService(
                        Context.ALARM_SERVICE
                );

        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || (alarmManager != null
                && alarmManager.canScheduleExactAlarms())) {

            call.resolve(
                    new JSObject().put("granted", true)
            );

            return;
        }

        try {

            Intent intent = new Intent(
                    Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                    Uri.parse("package:" + context.getPackageName())
            );

            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            context.startActivity(intent);

            call.resolve(
                    new JSObject().put("granted", false)
            );

        } catch (Exception e) {

            Log.e(TAG, "Could not open exact alarm settings.", e);
            call.reject(
                    "Could not open exact alarm settings: " + e.getMessage()
            );
        }
    }

    // =========================================================
    // SET FLOATING REMINDER CONSENT
    // =========================================================

    @PluginMethod
    public void setFloatingReminderConsent(PluginCall call) {

        String userId = call.getString("userId");

        Boolean enabled = call.getBoolean("enabled");

        if (userId == null
                || userId.trim().isEmpty()
                || enabled == null) {

            call.reject(
                    "User ID and enabled value are required."
            );

            return;
        }

        Context context = getContext();

        SharedPreferences consentPrefs = context.getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );

        boolean saved = consentPrefs.edit()
                .putBoolean("asked_" + userId, true)
                .putBoolean("enabled_" + userId, enabled)
                .commit();

        if (!saved) {

            call.reject(
                    "Could not save reminder preference."
            );

            return;
        }

        Log.d(
                TAG,
                "Consent saved. User: " + userId
                        + ", enabled: " + enabled
        );

        if (!enabled) {

            stopFloatingReminder(context);

            FloatingReminderService.cancelReminderRecheck(context);

        } else {

            reconcileFloatingReminder(context, false);
        }

        call.resolve(
                new JSObject().put("success", true)
        );
    }

    // =========================================================
    // STOP FLOATING REMINDER
    // =========================================================

    @PluginMethod
    public void stopFloatingReminder(PluginCall call) {

        stopFloatingReminder(getContext());

        call.resolve(
                new JSObject().put("success", true)
        );
    }

    private void stopFloatingReminder(Context context) {

        Log.d(TAG, "Stopping floating reminder service.");

        context.stopService(
                new Intent(
                        context,
                        FloatingReminderService.class
                )
        );
    }

    // =========================================================
    // TEST FLOATING REMINDER
    // =========================================================

    @PluginMethod
    public void testFloatingReminder(PluginCall call) {

        Context context = getContext();

        String userId = call.getString("userId");

        if (userId == null || userId.trim().isEmpty()) {

            call.reject(
                    "Provide userId to test the floating reminder."
            );

            return;
        }

        SharedPreferences consentPrefs = context.getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );

        boolean consent = consentPrefs.getBoolean(
                "enabled_" + userId,
                false
        );

        boolean overlayGranted =
                Settings.canDrawOverlays(context);

        Log.w(TAG, "========== FLOATING REMINDER TEST ==========");
        Log.w(TAG, "User: " + userId);
        Log.w(TAG, "Consent: " + consent);
        Log.w(TAG, "Overlay permission: " + overlayGranted);

        if (!consent) {

            call.reject(
                    "User has not enabled floating reminder consent."
            );

            return;
        }

        if (!overlayGranted) {

            call.reject(
                    "Android overlay permission has not been granted."
            );

            return;
        }

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        // Temporary test display data.
        long testReminderAt = System.currentTimeMillis();

        prefs.edit()
                .putString("activeUserId", userId)
                .putString("amount", "TEST: ₦5,000")
                .putString("dueDate", "TEST REMINDER")
                .putString(
                        "message",
                        "Your floating reminder is working!"
                )
                .putBoolean("paymentDue", true)
                .putBoolean("hasCustomerData", true)
                .putBoolean("floatingReminderEnabled", true)
                .putString("nextReminderInstallmentId", "floating-reminder-test")
                .putLong("nextInstallmentDueAt", testReminderAt)
                .putLong("nextReminderAt", testReminderAt)
                .putLong("reminderSnoozeUntil", 0L)
                .commit();

        try {

            startFloatingReminderService(context);

            Log.w(
                    TAG,
                    "Test service start requested successfully."
            );

            call.resolve(
                    new JSObject()
                            .put("success", true)
                            .put(
                                    "message",
                                    "Floating reminder test started."
                            )
            );

        } catch (Exception e) {

            Log.e(
                    TAG,
                    "Floating reminder test failed.",
                    e
            );

            call.reject(
                    "Test failed: " + e.getMessage()
            );
        }
    }

    // =========================================================
    // DIAGNOSTIC METHOD
    // =========================================================

    @PluginMethod
    public void diagnoseFloatingReminder(PluginCall call) {

        Context context = getContext();

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        SharedPreferences consentPrefs = context.getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );

        String userId = prefs.getString(
                "activeUserId",
                ""
        );

        boolean adminEnabled = prefs.getBoolean(
                "floatingReminderEnabled",
                false
        );

        boolean paymentDue = prefs.getBoolean(
                "paymentDue",
                false
        );

        boolean hasData = prefs.getBoolean(
                "hasCustomerData",
                false
        );

        boolean consent = !userId.isEmpty()
                && consentPrefs.getBoolean(
                "enabled_" + userId,
                false
        );

        boolean overlayGranted =
                Settings.canDrawOverlays(context);

        AlarmManager alarmManager =
                (AlarmManager) context.getSystemService(
                        Context.ALARM_SERVICE
                );

        boolean exactAlarmGranted =
                Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                        || (alarmManager != null
                        && alarmManager.canScheduleExactAlarms());

        long snoozeUntil = prefs.getLong(
                "reminderSnoozeUntil",
                0L
        );

        long nextReminderAt = prefs.getLong(
                "nextReminderAt",
                0L
        );

        long nextInstallmentDueAt = prefs.getLong(
                "nextInstallmentDueAt",
                0L
        );

        boolean reminderCurrentlyShown = prefs.getBoolean(
                "reminderCurrentlyShown",
                false
        );

        boolean scheduleDue = nextReminderAt > 0L
                && System.currentTimeMillis() >= nextReminderAt;

        boolean cooldownFinished =
                System.currentTimeMillis() >= snoozeUntil;

        boolean allowed = adminEnabled
                && consent
                && paymentDue
                && hasData
                && overlayGranted
                && cooldownFinished;

        JSObject result = new JSObject()
                .put("userId", userId)
                .put("adminEnabled", adminEnabled)
                .put("consent", consent)
                .put("paymentDue", paymentDue)
                .put("hasData", hasData)
                .put("overlayGranted", overlayGranted)
                .put("exactAlarmGranted", exactAlarmGranted)
                .put("cooldownFinished", cooldownFinished)
                .put("allowed", allowed)
                .put("snoozeUntil", snoozeUntil)
                .put("nextReminderAt", nextReminderAt)
                .put("nextInstallmentDueAt", nextInstallmentDueAt)
                .put("scheduleDue", scheduleDue)
                .put("reminderCurrentlyShown", reminderCurrentlyShown)
                .put(
                        "nextReminderInstallmentId",
                        prefs.getString("nextReminderInstallmentId", "")
                )
                .put(
                        "reminderWidth",
                        prefs.getInt("reminderWidth", 320)
                )
                .put(
                        "reminderBackgroundHex",
                        prefs.getString(
                                "reminderBackgroundHex",
                                "#173B68"
                        )
                )
                .put(
                        "reminderTextColor",
                        prefs.getString(
                                "reminderTextColor",
                                "#FFFFFF"
                        )
                )
                .put(
                        "reminderTextSize",
                        prefs.getFloat("reminderTextSize", 14f)
                );

        Log.w(
                TAG,
                "========== FLOATING REMINDER DIAGNOSTICS =========="
        );

        Log.w(TAG, result.toString());

        Log.w(
                TAG,
                "==================================================="
        );

        call.resolve(result);
    }

    // =========================================================
    // RECONCILE FLOATING REMINDER
    // =========================================================

    private void reconcileFloatingReminder(
            Context context,
            boolean testMode
    ) {

        SharedPreferences prefs = context.getSharedPreferences(
                PREFS,
                Context.MODE_PRIVATE
        );

        SharedPreferences consentPrefs = context.getSharedPreferences(
                CONSENT_PREFS,
                Context.MODE_PRIVATE
        );

        String userId = prefs.getString(
                "activeUserId",
                ""
        );

        boolean adminEnabled = prefs.getBoolean(
                "floatingReminderEnabled",
                false
        );

        boolean consent = !userId.isEmpty()
                && consentPrefs.getBoolean(
                "enabled_" + userId,
                false
        );

        boolean paymentDue = prefs.getBoolean(
                "paymentDue",
                false
        );

        boolean hasData = prefs.getBoolean(
                "hasCustomerData",
                false
        );

        boolean overlayGranted =
                Settings.canDrawOverlays(context);

        long snoozeUntil = prefs.getLong(
                "reminderSnoozeUntil",
                0L
        );

        boolean cooldownFinished =
                System.currentTimeMillis() >= snoozeUntil;

        boolean allowed = adminEnabled
                && consent
                && paymentDue
                && hasData
                && overlayGranted
                && cooldownFinished;

        Log.w(TAG, "========== FLOATING REMINDER CHECK ==========");
        Log.w(TAG, "User ID: " + userId);
        Log.w(TAG, "Admin enabled: " + adminEnabled);
        Log.w(TAG, "User consent: " + consent);
        Log.w(TAG, "Payment due: " + paymentDue);
        Log.w(TAG, "Has data: " + hasData);
        Log.w(TAG, "Overlay permission: " + overlayGranted);
        Log.w(TAG, "Cooldown finished: " + cooldownFinished);
        Log.w(TAG, "Allowed: " + allowed);
        Log.w(TAG, "==============================================");

        if (!allowed) {

            Log.w(
                    TAG,
                    "Floating reminder blocked. Stopping service."
            );

            stopFloatingReminder(context);

            if (!cooldownFinished && adminEnabled && consent
                    && paymentDue && hasData && overlayGranted) {

                LoanReminderScheduler.scheduleNextWake(context);
            } else {

                FloatingReminderService.cancelReminderRecheck(
                        context
                );
            }

            return;
        }

        try {

            startFloatingReminderService(context);

        } catch (Exception e) {

            Log.e(
                    TAG,
                    "Unable to start floating reminder.",
                    e
            );
        }
    }

    // =========================================================
    // START FLOATING REMINDER SERVICE
    // =========================================================

    private void startFloatingReminderService(Context context) {

        Intent intent = new Intent(
                context,
                FloatingReminderService.class
        );

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {

            Log.d(
                    TAG,
                    "Starting foreground floating reminder service."
            );

            context.startForegroundService(intent);

        } else {

            Log.d(
                    TAG,
                    "Starting floating reminder service."
            );

            context.startService(intent);
        }
    }
}


import { Capacitor, registerPlugin } from "@capacitor/core";
import { SecureStorage } from "@aparajita/capacitor-secure-storage";
import API from "./Api";
import authApi from "./AuthService";
import repaymentApi, {
  type RepaymentSchedule,
  type RepaymentInstallment,
} from "./repaymentApi";

interface FloatingReminderAppearance {
  reminderWidth: number;
  reminderBackgroundHex: string;
  reminderTextColor: string;
  reminderTextSize: number;
  reminderCornerRadius: number;
  reminderHorizontalPadding: number;
  reminderVerticalPadding: number;
  reminderPositionY: number;
}

const DEFAULT_REMINDER_APPEARANCE: FloatingReminderAppearance = {
  reminderWidth: 320,
  reminderBackgroundHex: "#173B68",
  reminderTextColor: "#FFFFFF",
  reminderTextSize: 14,
  reminderCornerRadius: 18,
  reminderHorizontalPadding: 20,
  reminderVerticalPadding: 16,
  reminderPositionY: 100,
};

const REMINDER_CREDENTIAL_KEY_PREFIX =
  "loan_widget_reminder_credential_";

const credentialProvisioning = new Map<string, Promise<void>>();

interface LoanWidgetPlugin {
  updateData(options: {
    userId: string;
    amount: string;
    dueDate: string;
    accountNumber: string;
    bankName: string;
    message: string;
    paymentDue: boolean;
    floatingReminderEnabled: boolean;
    unpaidInstallmentIds: string[];
    nextInstallmentId: string;
    nextInstallmentDueAt: number;

    reminderWidth: number;
    reminderBackgroundHex: string;
    reminderTextColor: string;
    reminderTextSize: number;
    reminderCornerRadius: number;
    reminderHorizontalPadding: number;
    reminderVerticalPadding: number;
    reminderPositionY: number;
  }): Promise<{ success: boolean }>;

  clearData(): Promise<{ success: boolean }>;

  getReminderDeviceId(): Promise<{ deviceId: string }>;

  consumeRepaymentRefreshRequest(): Promise<{
    pending: boolean;
    userId: string;
  }>;

  updateRepaymentData(options: {
    amount: string;
    dueDate: string;
    paymentDue: boolean;
    unpaidInstallmentIds: string[];
    nextInstallmentId: string;
    nextInstallmentDueAt: number;
  }): Promise<{ success: boolean }>;

  checkOverlayPermission(): Promise<{ granted: boolean }>;

  requestOverlayPermission(): Promise<{ granted: boolean }>;

  checkExactAlarmPermission(): Promise<{ granted: boolean }>;

  requestExactAlarmPermission(): Promise<{ granted: boolean }>;

  getFloatingReminderConsentStatus(options: {
    userId: string;
  }): Promise<{
    asked: boolean;
    enabled: boolean;
    overlayGranted: boolean;
    exactAlarmGranted: boolean;
  }>;

  setFloatingReminderConsent(options: {
    userId: string;
    enabled: boolean;
  }): Promise<{ success: boolean }>;

  stopFloatingReminder(): Promise<{ success: boolean }>;

  testFloatingReminder(options: {
    userId: string;
  }): Promise<{ success: boolean }>;

  diagnoseFloatingReminder(): Promise<{
    success: boolean;
    [key: string]: any;
  }>;
}

interface LoanCalendarPlugin {
  syncLoan(options: {
    dueDate: string;
    dueTime: string;
    amount: string;
    bankName: string;
    message: string;
    accountNumber: string;
    hasCustomerData: boolean;
    paymentDue: boolean;
  }): Promise<{
    synced: boolean;
    permissionRequired: boolean;
    message: string;
  }>;

  requestCalendarPermission(): Promise<{
    synced: boolean;
    permissionRequired: boolean;
    message: string;
  }>;

  requestNotificationPermission(): Promise<{ granted: boolean }>;
}

const NativeLoanWidget =
  registerPlugin<LoanWidgetPlugin>("LoanWidget");

const NativeLoanCalendar =
  registerPlugin<LoanCalendarPlugin>("LoanCalendar");

const isNative = (): boolean =>
  Capacitor.isNativePlatform();

const provisionReminderCredential = (
  userId: string,
  deviceId: string,
): Promise<void> => {
  const inFlight = credentialProvisioning.get(userId);

  if (inFlight) return inFlight;

  const credentialKey =
    `${REMINDER_CREDENTIAL_KEY_PREFIX}${userId}`;

  const task = (async (): Promise<void> => {
    const response = await API.post<{
      success: boolean;
      data?: { token?: string };
      message?: string;
    }>("/repayments/reminder-refresh/credential", { deviceId });

    const token = response.data?.data?.token;

    if (!response.data?.success || !token) {
      throw new Error(
        response.data?.message ||
          "Could not authorize repayment refresh on this device.",
      );
    }

    await SecureStorage.set(credentialKey, token);
  })();

  const promise = task.finally(() => {
    credentialProvisioning.delete(userId);
  });

  credentialProvisioning.set(userId, promise);
  return promise;
};

const getNativeDueDateTime = (
  value?: string,
): { dueDate: string; dueTime: string } | null => {
  if (!value) return null;

  const dayFirstDate = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);

  if (dayFirstDate) {
    return {
      dueDate: `${dayFirstDate[3]}-${dayFirstDate[2]}-${dayFirstDate[1]}`,
      dueTime: "09:00",
    };
  }

  const parsedDate = new Date(value);

  if (Number.isNaN(parsedDate.getTime())) return null;

  const timeMatch = /[T ](\d{2}):(\d{2})/.exec(value);
  const includesTime = Boolean(
    timeMatch && (timeMatch[1] !== "00" || timeMatch[2] !== "00")
  );
  const sourceDate = /^(\d{4}-\d{2}-\d{2})/.exec(value);
  const dateParts = sourceDate && !includesTime
    ? sourceDate[1].split("-")
    : [
        String(parsedDate.getFullYear()),
        String(parsedDate.getMonth() + 1).padStart(2, "0"),
        String(parsedDate.getDate()).padStart(2, "0"),
      ];

  return {
    dueDate: `${dateParts[0]}-${dateParts[1]}-${dateParts[2]}`,
    dueTime: includesTime
      ? `${String(parsedDate.getHours()).padStart(2, "0")}:${String(
          parsedDate.getMinutes(),
        ).padStart(2, "0")}`
      : "09:00",
  };
};

const formatMoney = (
  amount: number,
  currency: string,
): string => {
  try {
    return new Intl.NumberFormat("en-NG", {
      style: "currency",
      currency: currency || "NGN",
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency || "NGN"} ${amount.toLocaleString("en-NG")}`;
  }
};

const getInstallmentAmount = (
  installment: RepaymentInstallment,
): number => {
  const total =
    installment.totalAmount ??
    installment.total ??
    installment.amount;

  const paid = installment.paidAmount ?? installment.paid;

  if (
    typeof total === "number" &&
    Number.isFinite(total) &&
    typeof paid === "number" &&
    Number.isFinite(paid)
  ) {
    return Math.max(0, total - paid);
  }

  const remaining = installment.remainingAmount;

  if (typeof remaining === "number" && Number.isFinite(remaining)) {
    return Math.max(0, remaining);
  }

  return typeof total === "number" && Number.isFinite(total)
    ? Math.max(0, total)
    : 0;
};

const getInstallmentId = (
  installment: RepaymentInstallment,
): string => {
  const item = installment as RepaymentInstallment & {
    _id?: string;
    id?: string;
    installmentId?: string;
  };

  return String(
    item._id ??
    item.id ??
    item.installmentId ??
    ""
  );
};

const getInstallmentDate = (
  installment: RepaymentInstallment,
  schedule: RepaymentSchedule,
): string | undefined =>
  installment.dueDate ??
  installment.dueAt ??
  installment.finalDueDate ??
  schedule.finalDueDate;

const getUnpaidInstallmentIds = (
  schedules: RepaymentSchedule[],
): string[] => {
  const ids = schedules.flatMap((schedule) =>
    (schedule.status === "paid" || schedule.status === "cancelled"
      ? []
      : schedule.installments ?? [])
      .filter((installment) => {
        const status = String(
          installment.status ?? ""
        ).toLowerCase();

        return (
          status !== "paid" &&
          status !== "waived" &&
          getInstallmentAmount(installment) > 0
        );
      })
      .map(getInstallmentId)
      .filter(Boolean)
  );

  return [...new Set(ids)];
};

const getNextInstallment = (
  schedules: RepaymentSchedule[],
) => {
  const candidates = schedules.flatMap((schedule) =>
    (schedule.status === "paid" || schedule.status === "cancelled"
      ? []
      : schedule.installments ?? []).map((installment) => ({
        schedule,
        installment,
        amount: getInstallmentAmount(installment),
        date: getInstallmentDate(installment, schedule),
        id: getInstallmentId(installment),
      }))
  );

  return candidates
    .filter(({ installment, amount }) => {
      const status = String(
        installment.status ?? ""
      ).toLowerCase();

      return (
        status !== "paid" &&
        status !== "waived" &&
        amount > 0
      );
    })
    .sort((a, b) => {
      const aParsed = a.date ? new Date(a.date).getTime() : NaN;
      const bParsed = b.date ? new Date(b.date).getTime() : NaN;
      const aTime = Number.isFinite(aParsed)
        ? aParsed
        : Number.MAX_SAFE_INTEGER;
      const bTime = Number.isFinite(bParsed)
        ? bParsed
        : Number.MAX_SAFE_INTEGER;

      return aTime - bTime;
    })[0];
};

/**
 * Validate and normalize global reminder appearance.
 * Invalid or missing values fall back to the defaults.
 */
const normalizeReminderAppearance = (
  appearance?: Partial<FloatingReminderAppearance> | null,
): FloatingReminderAppearance => {
  const source = appearance ?? {};

  const validColor = (
    value: unknown,
    fallback: string,
  ): string => {
    if (
      typeof value === "string" &&
      /^#[0-9A-Fa-f]{6}$/.test(value)
    ) {
      return value.toUpperCase();
    }

    return fallback;
  };

  const validNumber = (
    value: unknown,
    fallback: number,
    min: number,
    max: number,
  ): number => {
    if (
      typeof value !== "number" ||
      !Number.isFinite(value)
    ) {
      return fallback;
    }

    return Math.min(max, Math.max(min, value));
  };

  return {
    reminderWidth: validNumber(
      source.reminderWidth,
      DEFAULT_REMINDER_APPEARANCE.reminderWidth,
      200,
      600
    ),

    reminderBackgroundHex: validColor(
      source.reminderBackgroundHex,
      DEFAULT_REMINDER_APPEARANCE.reminderBackgroundHex
    ),

    reminderTextColor: validColor(
      source.reminderTextColor,
      DEFAULT_REMINDER_APPEARANCE.reminderTextColor
    ),

    reminderTextSize: validNumber(
      source.reminderTextSize,
      DEFAULT_REMINDER_APPEARANCE.reminderTextSize,
      10,
      30
    ),

    reminderCornerRadius: validNumber(
      source.reminderCornerRadius,
      DEFAULT_REMINDER_APPEARANCE.reminderCornerRadius,
      0,
      50
    ),

    reminderHorizontalPadding: validNumber(
      source.reminderHorizontalPadding,
      DEFAULT_REMINDER_APPEARANCE.reminderHorizontalPadding,
      0,
      60
    ),

    reminderVerticalPadding: validNumber(
      source.reminderVerticalPadding,
      DEFAULT_REMINDER_APPEARANCE.reminderVerticalPadding,
      0,
      60
    ),

    reminderPositionY: validNumber(
      source.reminderPositionY,
      DEFAULT_REMINDER_APPEARANCE.reminderPositionY,
      0,
      2000
    ),
  };
};

/**
 * Synchronize floating reminder and home-screen widget.
 * Works for every authenticated user, regardless of role.
 */
export async function syncLoanWidget(): Promise<void> {
  if (!isNative()) return;

  const currentUser = authApi.getUser();

  if (!currentUser?._id) {
    console.log(
      "[LoanWidget] No authenticated user. Keeping device repayment access and cached data."
    );

    return;
  }

  console.log("[LoanWidget] Sync started", {
    userId: currentUser._id,
  });

  try {
    const [
      scheduleResult,
      accountResult,
      settingsResult,
      appearanceResult,
    ] = await Promise.allSettled([
      repaymentApi.getMyRepaymentSchedules(),

      repaymentApi.getRepaymentAccount(),

      API.get<{
        success?: boolean;
        data?: {
          widgetMessage?: string;
          floatingReminderEnabled?: boolean;
        };
      }>("/settings/widget"),

      // Customer-accessible authenticated GET endpoint.
      API.get<{
        success?: boolean;
        data?: FloatingReminderAppearance;
      }>("/settings/floating-reminder-appearance"),
    ]);

    if (scheduleResult.status === "rejected") {
      console.warn(
        "[LoanWidget] Repayment schedules unavailable:",
        scheduleResult.reason
      );
      return;
    }

    if (!Array.isArray(scheduleResult.value.data)) {
      console.warn(
        "[LoanWidget] Repayment schedules response was invalid."
      );
      return;
    }

    const schedules = scheduleResult.value.data;

    const account =
      accountResult.status === "fulfilled"
        ? accountResult.value.data
        : null;

    if (accountResult.status === "rejected") {
      console.warn(
        "[LoanWidget] Repayment account unavailable:",
        accountResult.reason
      );
      return;
    }

    if (settingsResult.status === "rejected") {
      console.error(
        "[LoanWidget] Settings request failed:",
        settingsResult.reason
      );
      return;
    }

    const settings = settingsResult.value.data?.data;

    if (!settings) {
      console.warn(
        "[LoanWidget] Widget settings response was invalid."
      );
      return;
    }

    const appearanceData =
      appearanceResult.status === "fulfilled"
        ? appearanceResult.value.data?.data
        : undefined;

    if (appearanceResult.status === "rejected") {
      console.warn(
        "[LoanWidget] Reminder appearance unavailable. Using defaults:",
        appearanceResult.reason
      );
    }

    const appearance =
      normalizeReminderAppearance(appearanceData);

    const adminMessage = settings?.widgetMessage;

    const adminFloatingReminderEnabled =
      settings?.floatingReminderEnabled === true;

    const unpaidInstallmentIds =
      getUnpaidInstallmentIds(schedules);

    const next = getNextInstallment(schedules);

    let amount = "No payment due";
    let dueDate = "—";
    let nextInstallmentDueAt = 0;

    if (next) {
      amount = formatMoney(
        next.amount,
        next.schedule.currency || "NGN"
      );

      if (next.date) {
        const parsedDate = new Date(next.date);

        if (!Number.isNaN(parsedDate.getTime())) {
          nextInstallmentDueAt = parsedDate.getTime();
          dueDate = new Intl.DateTimeFormat("en-NG", {
            day: "numeric",
            month: "short",
            year: "numeric",
          }).format(parsedDate);
        }
      }
    }

    const nativeDueDateTime = next
      ? getNativeDueDateTime(next.date)
      : null;

    if (next && !nativeDueDateTime) {
      throw new Error(
        "The next loan installment does not have a valid due date."
      );
    }

    const result = await NativeLoanWidget.updateData({
      userId: currentUser._id,
      amount,
      dueDate,
      accountNumber: account?.accountNumber ?? "",
      bankName: account?.bankName ?? "",

      message:
        adminMessage?.trim() ||
        "Check your next loan installment and repayment details.",

      paymentDue: Boolean(next),

      floatingReminderEnabled:
        adminFloatingReminderEnabled,

      unpaidInstallmentIds,
      nextInstallmentId: next?.id ?? "",
      nextInstallmentDueAt,

      // Global admin-configured appearance.
      reminderWidth: appearance.reminderWidth,
      reminderBackgroundHex: appearance.reminderBackgroundHex,
      reminderTextColor: appearance.reminderTextColor,
      reminderTextSize: appearance.reminderTextSize,
      reminderCornerRadius: appearance.reminderCornerRadius,
      reminderHorizontalPadding:
        appearance.reminderHorizontalPadding,
      reminderVerticalPadding:
        appearance.reminderVerticalPadding,
      reminderPositionY: appearance.reminderPositionY,
    });

    const consent =
      await NativeLoanWidget.getFloatingReminderConsentStatus({
        userId: currentUser._id,
      });

    if (consent.enabled) {
      const { deviceId } =
        await NativeLoanWidget.getReminderDeviceId();
      await provisionReminderCredential(
        currentUser._id,
        deviceId,
      );
    }

    const calendarResult = await NativeLoanCalendar.syncLoan({
      dueDate: nativeDueDateTime?.dueDate ?? "",
      dueTime: nativeDueDateTime?.dueTime ?? "09:00",
      amount,
      bankName: account?.bankName ?? "",
      message:
        adminMessage?.trim() ||
        "Check your next loan installment and repayment details.",
      accountNumber: account?.accountNumber ?? "",
      hasCustomerData: true,
      paymentDue: Boolean(next),
    });

    if (calendarResult.permissionRequired) {
      console.info(
        "[LoanCalendar] Local reminder is scheduled; calendar access is needed to add the phone calendar event."
      );
    }

    console.log("[LoanWidget] Sync completed", {
      userId: currentUser._id,
      success: result.success,
      unpaidInstallments: unpaidInstallmentIds.length,
      floatingReminderEnabled:
        adminFloatingReminderEnabled,
      appearance,
      calendarSynced: calendarResult.synced,
    });

  } catch (error) {
    console.error(
      "[LoanWidget] Sync failed:",
      error
    );

    throw error;
  }
}

/**
 * Refresh repayment data requested from the floating reminder.
 * The scoped device credential remains available after logout.
 */
export async function refreshLoanWidgetFromReminder(): Promise<boolean> {
  if (!isNative()) return false;

  const request =
    await NativeLoanWidget.consumeRepaymentRefreshRequest();

  if (!request.pending) return false;

  if (!request.userId) {
    throw new Error("No saved repayment account is available to refresh.");
  }

  const credential = await SecureStorage.get(
    `${REMINDER_CREDENTIAL_KEY_PREFIX}${request.userId}`,
  );

  if (typeof credential !== "string" || !credential) {
    throw new Error(
      "This device is not authorized to refresh repayment data. Sign in and enable payment reminders again.",
    );
  }

  const response = await API.get<{
    success: boolean;
    userId?: string;
    data?: RepaymentSchedule[];
    message?: string;
  }>("/repayments/reminder-refresh", {
    headers: {
      Authorization: `Bearer ${credential}`,
    },
    skipAuth: true,
  });

  if (
    !response.data?.success ||
    response.data.userId !== request.userId ||
    !Array.isArray(response.data.data)
  ) {
    throw new Error(
      response.data?.message || "The repayment refresh response was invalid.",
    );
  }

  const schedules = response.data.data;
  const unpaidInstallmentIds = getUnpaidInstallmentIds(schedules);
  const next = getNextInstallment(schedules);

  let amount = "No payment due";
  let dueDate = "—";
  let nextInstallmentDueAt = 0;

  if (next) {
    if (!next.id || !next.date) {
      throw new Error(
        "The next repayment is missing its installment ID or due date.",
      );
    }

    amount = formatMoney(
      next.amount,
      next.schedule.currency || "NGN",
    );

    const parsedDate = new Date(next.date);

    if (Number.isNaN(parsedDate.getTime())) {
      throw new Error(
        "The next repayment has an invalid due date.",
      );
    }

    nextInstallmentDueAt = parsedDate.getTime();
    dueDate = new Intl.DateTimeFormat("en-NG", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(parsedDate);
  }

  await NativeLoanWidget.updateRepaymentData({
    amount,
    dueDate,
    paymentDue: Boolean(next),
    unpaidInstallmentIds,
    nextInstallmentId: next?.id ?? "",
    nextInstallmentDueAt,
  });

  return true;
}

export async function requestLoanCalendarPermission(): Promise<{
  permissionRequired: boolean;
}> {
  if (!isNative()) return { permissionRequired: false };

  const result = await NativeLoanCalendar.requestCalendarPermission();
  return { permissionRequired: result.permissionRequired };
}

export async function requestLoanReminderNotificationPermission(): Promise<boolean> {
  if (!isNative()) return false;

  const result =
    await NativeLoanCalendar.requestNotificationPermission();

  return result.granted;
}

/**
 * Get consent for any authenticated user.
 */
export async function getFloatingReminderConsentStatus(
  userId: string,
): Promise<{
  asked: boolean;
  enabled: boolean;
  overlayGranted: boolean;
  exactAlarmGranted: boolean;
}> {
  if (!isNative() || !userId) {
    return {
      asked: false,
      enabled: false,
      overlayGranted: false,
      exactAlarmGranted: false,
    };
  }

  return NativeLoanWidget.getFloatingReminderConsentStatus({
    userId,
  });
}

/**
 * Save individual user consent.
 */
export async function setFloatingReminderConsent(
  userId: string,
  enabled: boolean,
): Promise<void> {
  if (!isNative() || !userId) return;

  if (authApi.getUser()?._id !== userId) {
    throw new Error(
      "Sign in to the repayment account before changing reminder access.",
    );
  }

  const { deviceId } = await NativeLoanWidget.getReminderDeviceId();
  const credentialKey =
    `${REMINDER_CREDENTIAL_KEY_PREFIX}${userId}`;

  if (enabled) {
    try {
      await provisionReminderCredential(userId, deviceId);
      await NativeLoanWidget.setFloatingReminderConsent({
        userId,
        enabled: true,
      });
    } catch (error) {
      try {
        await API.delete(
          "/repayments/reminder-refresh/credential",
          { data: { deviceId } },
        );
      } catch (revokeError) {
        console.error(
          "[LoanWidget] Could not revoke an incomplete reminder credential:",
          revokeError,
        );
      }

      try {
        await SecureStorage.remove(credentialKey);
      } catch (storageError) {
        console.error(
          "[LoanWidget] Could not remove an incomplete reminder credential:",
          storageError,
        );
      }

      throw error;
    }

    return;
  }

  await NativeLoanWidget.setFloatingReminderConsent({
    userId,
    enabled: false,
  });

  await NativeLoanWidget.stopFloatingReminder();

  const token = await SecureStorage.get(credentialKey);

  if (typeof token === "string" && token) {
    await API.delete(
      "/repayments/reminder-refresh/credential",
      { data: { deviceId } },
    );

    await SecureStorage.remove(credentialKey);
  }
}

/**
 * Check Android overlay permission.
 */
export async function checkFloatingOverlayPermission(): Promise<boolean> {
  if (!isNative()) return false;

  const result =
    await NativeLoanWidget.checkOverlayPermission();

  return result.granted;
}

export async function checkExactAlarmPermission(): Promise<boolean> {
  if (!isNative()) return false;

  const result =
    await NativeLoanWidget.checkExactAlarmPermission();

  return result.granted;
}

export async function requestExactAlarmPermission(): Promise<void> {
  if (!isNative()) return;

  const result =
    await NativeLoanWidget.checkExactAlarmPermission();

  if (!result.granted) {
    await NativeLoanWidget.requestExactAlarmPermission();
  }
}

/**
 * Request Android overlay permission.
 */
export async function requestFloatingOverlayPermission(): Promise<void> {
  if (!isNative()) return;

  const result =
    await NativeLoanWidget.checkOverlayPermission();

  if (!result.granted) {
    await NativeLoanWidget.requestOverlayPermission();
  }
}

/**
 * Clear widget data.
 */
export async function clearLoanWidget(): Promise<void> {
  if (!isNative()) return;

  await NativeLoanWidget.clearData();
}

/**
 * Stop floating reminder.
 */
export async function stopFloatingReminder(): Promise<void> {
  if (!isNative()) return;

  await NativeLoanWidget.stopFloatingReminder();
}

/**
 * Test floating reminder.
 */
export async function testFloatingReminder(userId: string) {
  if (!isNative()) {
    throw new Error("Floating reminder test requires the native app.");
  }

  const result = await NativeLoanWidget.testFloatingReminder({ userId });

  console.log("[LoanWidget TEST] Result:", result);

  return result;
}

/**
 * Diagnose floating reminder.
 */
export async function diagnoseFloatingReminder() {
  if (!isNative()) {
    throw new Error("Diagnostics require the native app.");
  }

  const result = await NativeLoanWidget.diagnoseFloatingReminder();

  console.log("[LoanWidget DIAGNOSTICS]", result);

  return result;
}

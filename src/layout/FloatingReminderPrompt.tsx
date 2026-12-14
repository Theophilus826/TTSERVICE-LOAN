
import { useCallback, useEffect, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { useAuth } from "../context/AuthContext";
import { useLoanProtection } from "../services/useLoanProtection";

import {
  checkFloatingOverlayPermission,
  checkExactAlarmPermission,
  getFloatingReminderConsentStatus,
  requestExactAlarmPermission,
  requestLoanCalendarPermission,
  requestLoanReminderNotificationPermission,
  requestFloatingOverlayPermission,
  setFloatingReminderConsent,
  syncLoanWidget,
} from "../services/loanWidget";

type SetupStep = "consent" | "overlay" | "exact" | "protection";

export default function FloatingReminderPrompt() {
  const { user, initializing } = useAuth();

  const {
    active: protectionActive,
    loading: protectionLoading,
    available: protectionAvailable,
    requestActivation,
  } = useLoanProtection();

  const [showPrompt, setShowPrompt] = useState(false);
  const [busy, setBusy] = useState(false);
  const [adminEnabled, setAdminEnabled] = useState(false);
  const [message, setMessage] = useState("");
  const [waitingForSettings, setWaitingForSettings] = useState(false);
  const [step, setStep] = useState<SetupStep>("consent");

  const userId = user?._id;
  const checkingRef = useRef(false);

  const stepNumber =
    step === "consent"
      ? 1
      : step === "overlay"
      ? 2
      : step === "exact"
      ? 3
      : 4;

  // Check every mandatory setup requirement.
  const checkStatus = useCallback(async () => {
    if (
      initializing ||
      !userId ||
      !Capacitor.isNativePlatform()
    ) {
      setShowPrompt(false);
      return;
    }

    if (checkingRef.current) return;

    checkingRef.current = true;

    try {
      const response = await fetchWidgetSetting();

      setAdminEnabled(response);

      if (!response) {
        setShowPrompt(false);
        return;
      }

      const status =
        await getFloatingReminderConsentStatus(userId);

      // Consent is compulsory.
      if (!status.asked || !status.enabled) {
        setStep("consent");
        setShowPrompt(true);
        return;
      }

      // Requirement 2: Display over other apps.
      if (!status.overlayGranted) {
        setStep("overlay");
        setShowPrompt(true);
        return;
      }

      // Requirement 3: Exact alarms.
      if (!status.exactAlarmGranted) {
        setStep("exact");
        setShowPrompt(true);
        return;
      }

      // Requirement 4: Loan Reminder Protection.
      if (!protectionAvailable) {
        setStep("protection");
        setMessage(
          "Loan Reminder Protection is not available on this device. A supported Android device is required."
        );
        setShowPrompt(true);
        return;
      }

      if (!protectionActive) {
        setStep("protection");
        setShowPrompt(true);
        return;
      }

      // ALL REQUIREMENTS COMPLETED.
      await syncLoanWidget();

      setShowPrompt(false);
      setMessage("");
    } catch (error) {
      console.error("[FloatingReminder] Check failed", error);

      setMessage(
        "We couldn't verify your setup. Please try again."
      );

      setShowPrompt(true);
    } finally {
      checkingRef.current = false;
    }
  }, [
    initializing,
    userId,
    protectionActive,
    protectionAvailable,
  ]);

  // Fetch administrator widget setting.
  async function fetchWidgetSetting(): Promise<boolean> {
    const API = (await import("../services/Api")).default;

    const response = await API.get<{
      data?: {
        floatingReminderEnabled?: boolean;
      };
    }>("/settings/widget");

    return (
      response.data?.data?.floatingReminderEnabled === true
    );
  }

  // Initial check after login.
  useEffect(() => {
    if (initializing) return;

    if (!userId) {
      setShowPrompt(false);
      setMessage("");
      setAdminEnabled(false);
      return;
    }

    if (!Capacitor.isNativePlatform()) return;

    void checkStatus();
  }, [initializing, userId, checkStatus]);

  // Recheck when the user returns from Android Settings.
  useEffect(() => {
    if (!userId || !Capacitor.isNativePlatform()) return;

    const onVisibilityChange = async () => {
      if (document.visibilityState !== "visible") return;
      if (!waitingForSettings) return;

      setBusy(true);
      setMessage("Checking your permissions...");

      try {
        const [overlayGranted, exactAlarmGranted] =
          await Promise.all([
            checkFloatingOverlayPermission(),
            checkExactAlarmPermission(),
          ]);

        setWaitingForSettings(false);

        if (!overlayGranted) {
          setStep("overlay");
          setMessage(
            "Display over other apps permission is still required."
          );
          setShowPrompt(true);
        } else if (!exactAlarmGranted) {
          setStep("exact");
          setMessage(
            "Please enable exact alarms to continue."
          );
          setShowPrompt(true);
        } else if (!protectionActive) {
          setStep("protection");
          setMessage(
            "Activate Loan Reminder Protection to complete setup."
          );
          setShowPrompt(true);
        } else {
          await syncLoanWidget();
          setMessage(
            "All requirements are successfully enabled."
          );
          setShowPrompt(false);
        }

        await checkStatus();
      } catch (error) {
        console.error(
          "[FloatingReminder] Permission check failed",
          error
        );

        setMessage(
          "We couldn't verify your permissions. Please try again."
        );
      } finally {
        setBusy(false);
      }
    };

    document.addEventListener(
      "visibilitychange",
      onVisibilityChange
    );

    return () => {
      document.removeEventListener(
        "visibilitychange",
        onVisibilityChange
      );
    };
  }, [
    userId,
    waitingForSettings,
    protectionActive,
    checkStatus,
  ]);

  // Handle the four compulsory setup steps.
  const handleContinue = async () => {
    if (!userId || busy || !adminEnabled) return;

    setBusy(true);
    setMessage("");

    try {
      // STEP 1: Notifications and calendar.
      if (step === "consent") {
        await setFloatingReminderConsent(userId, true);

        const notificationsGranted =
          await requestLoanReminderNotificationPermission();

        const calendarPermission =
          await requestLoanCalendarPermission();

        if (
          !notificationsGranted ||
          calendarPermission.permissionRequired
        ) {
          setMessage(
            !notificationsGranted
              ? "Notification permission is required. Please grant notification access before continuing."
              : "Calendar permission is required. Please grant calendar access before continuing."
          );

          return;
        }

        setStep("overlay");

        const overlayGranted =
          await checkFloatingOverlayPermission();

        if (overlayGranted) {
          setStep("exact");
          setMessage(
            "Notifications, calendar and display permissions are ready. Continue with exact alarms."
          );
        } else {
          setMessage(
            "Great! Now allow MenuMoney to display over other apps."
          );
        }

        return;
      }

      // STEP 2: Floating overlay permission.
      if (step === "overlay") {
        const granted =
          await checkFloatingOverlayPermission();

        if (granted) {
          setStep("exact");
          setMessage(
            "Display permission granted. Enable exact alarms next."
          );
          return;
        }

        setWaitingForSettings(true);

        setMessage(
          "Opening Android Settings. Allow MenuMoney to display over other apps, then return here."
        );

        try {
          await requestFloatingOverlayPermission();
        } catch (error) {
          setWaitingForSettings(false);

          setMessage(
            "Go to Settings > Apps > MenuMoney > Display over other apps and enable permission."
          );

          console.error(error);
        }

        return;
      }

      // STEP 3: Exact alarm permission.
      if (step === "exact") {
        const granted = await checkExactAlarmPermission();

        if (granted) {
          setStep("protection");
          setMessage(
            "Exact alarms enabled. One final requirement remains: Loan Reminder Protection."
          );
          return;
        }

        setWaitingForSettings(true);

        setMessage(
          "Opening Android Settings. Allow exact alarms, then return here."
        );

        try {
          await requestExactAlarmPermission();
        } catch (error) {
          setWaitingForSettings(false);

          setMessage(
            "Please enable exact alarms in Android Settings."
          );

          console.error(error);
        }

        return;
      }

      // STEP 4: COMPULSORY LOAN REMINDER PROTECTION.
      if (step === "protection") {
        if (!protectionAvailable) {
          setMessage(
            "Loan Reminder Protection is unavailable on this device. You cannot complete this setup on this device."
          );
          return;
        }

        if (protectionActive) {
          await syncLoanWidget();
          setShowPrompt(false);
          setMessage(
            "All requirements are successfully enabled!"
          );
          return;
        }

        const enabled = await requestActivation();

        if (!enabled) {
          setMessage(
            "Loan Reminder Protection was not activated. Please approve the Android Device Administrator request to complete setup."
          );

          setShowPrompt(true);
          return;
        }

        await syncLoanWidget();

        setMessage(
          "All payment reminders and Loan Reminder Protection are successfully enabled!"
        );

        setShowPrompt(false);
      }
    } catch (error) {
      console.error(
        "[FloatingReminder] Setup failed",
        error
      );

      setMessage(
        "Something went wrong. Please try again."
      );

      setShowPrompt(true);
    } finally {
      setBusy(false);
    }
  };

  if (
    initializing ||
    !userId ||
    !Capacitor.isNativePlatform() ||
    !adminEnabled ||
    !showPrompt
  ) {
    return message && userId ? (
      <div
        role="status"
        className="fixed bottom-24 left-4 right-4 z-[1000] mx-auto max-w-md rounded-xl bg-slate-900 p-4 text-sm text-white shadow-lg"
      >
        {message}
      </div>
    ) : null;
  }

  const steps = [
    {
      number: 1,
      title: "Enable payment reminders",
      description:
        "Allow MenuMoney to refresh this device's repayment schedule after logout, send payment notifications, and add payment dates to your calendar. You can turn this off at any time.",
      icon: "🔔",
      active: step === "consent",
      completed:
        step === "overlay" ||
        step === "exact" ||
        step === "protection",
      button: "Enable notifications and calendar",
    },
    {
      number: 2,
      title: "Display over other apps",
      description:
        "Allow MenuMoney to display floating payment reminders while you use other applications.",
      icon: "📱",
      active: step === "overlay",
      completed:
        step === "exact" || step === "protection",
      button: "Allow display permission",
    },
    {
      number: 3,
      title: "Allow exact alarms",
      description:
        "Allow payment reminders and snoozed reminders to trigger at their correct scheduled times.",
      icon: "⏰",
      active: step === "exact",
      completed: step === "protection",
      button: "Enable exact alarms",
    },
    {
      number: 4,
      title: "Loan Reminder Protection",
      description:
        "Activate Android Device Administrator protection. This adds an extra confirmation step before MenuMoney can be uninstalled. It does not lock your phone or enforce loan repayment.",
      icon: "🛡️",
      active: step === "protection",
      completed: protectionActive,
      button: "Activate Loan Reminder Protection",
    },
  ];

  return (
    <div className="fixed inset-0 z-[1000] overflow-y-auto bg-slate-50">
      <div className="mx-auto flex min-h-full w-full max-w-lg flex-col px-5 py-8 sm:justify-center sm:px-8">

        {/* Header */}
        <div className="mb-7 text-center">
          <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-100 text-3xl">
            🔔
          </div>

          <h1 className="text-2xl font-bold text-slate-900">
            Complete your MenuMoney setup
          </h1>

          <p className="mt-2 text-sm leading-6 text-slate-500">
            Enable all four required features to activate
            your payment reminders and loan protection.
          </p>
        </div>

        {/* Progress */}
        <div className="mb-6 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-semibold text-slate-800">
              Setup progress
            </span>

            <span className="text-sm font-bold text-blue-700">
              Step {stepNumber} of 4
            </span>
          </div>

          <div className="h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-blue-600 transition-all duration-500"
              style={{
                width: `${(steps.filter(
                  (item) => item.completed
                ).length / 4) * 100}%`,
              }}
            />
          </div>
        </div>

        {/* Mandatory setup steps */}
        <div className="space-y-4">
          {steps.map((item) => (
            <div
              key={item.number}
              className={`rounded-2xl border bg-white p-5 transition-all ${
                item.active
                  ? "border-blue-500 shadow-md ring-1 ring-blue-100"
                  : item.completed
                  ? "border-green-200"
                  : "border-slate-200 opacity-65"
              }`}
            >
              <div className="flex items-start gap-4">
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl text-2xl ${
                    item.completed
                      ? "bg-green-100"
                      : item.active
                      ? "bg-blue-100"
                      : "bg-slate-100"
                  }`}
                >
                  {item.completed ? "✓" : item.icon}
                </div>

                <div className="min-w-0 flex-1">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold uppercase tracking-wide text-slate-400">
                      Requirement {item.number}
                    </span>

                    {item.completed && (
                      <span className="text-xs font-semibold text-green-600">
                        Enabled
                      </span>
                    )}

                    {item.active && (
                      <span className="rounded-full bg-blue-100 px-2 py-1 text-xs font-semibold text-blue-700">
                        Required
                      </span>
                    )}
                  </div>

                  <h2 className="font-bold text-slate-900">
                    {item.title}
                  </h2>

                  <p className="mt-2 text-sm leading-6 text-slate-500">
                    {item.description}
                  </p>

                  {item.active && (
                    <>
                      {step === "protection" &&
                        !protectionAvailable && (
                          <p className="mt-3 text-sm font-semibold text-red-600">
                            This device does not support the required protection.
                          </p>
                        )}

                      <button
                        type="button"
                        disabled={
                          busy ||
                          waitingForSettings ||
                          protectionLoading ||
                          (step === "protection" &&
                            !protectionAvailable)
                        }
                        onClick={() => void handleContinue()}
                        className="mt-4 w-full rounded-xl bg-blue-700 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        {busy || protectionLoading
                          ? "Please wait..."
                          : waitingForSettings
                          ? "Waiting for Settings..."
                          : item.button}
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Status message */}
        {message && (
          <div
            role="status"
            className="mt-5 rounded-xl border border-blue-100 bg-blue-50 p-4 text-sm leading-6 text-blue-800"
          >
            {message}
          </div>
        )}

        {/* No skip button: all requirements are compulsory */}
        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <p className="text-center text-sm leading-6 text-amber-800">
            All four requirements must be enabled before
            setup can be completed. Please complete each
            step to continue.
          </p>
        </div>

      </div>
    </div>
  );
}

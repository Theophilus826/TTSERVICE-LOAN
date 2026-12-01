
import { useEffect } from "react";
import { Outlet } from "react-router-dom";
import { Capacitor } from "@capacitor/core";

import CustomerBottomNav from "../dashboard/ButtomNarve";
import FloatingReminderPrompt from "./FloatingReminderPrompt";
import { initializeNativePushNotifications } from "../services/NativePushNotifications";
import {
  startAppMonitoring,
  stopAppMonitoring,
} from "../services/appMonitoringService";

export default function MainLayout() {
  useEffect(() => {
    void initializeNativePushNotifications();

    if (!Capacitor.isNativePlatform()) return;

    void startAppMonitoring().catch((error: unknown) => {
      console.error("Could not start app activity monitoring:", error);
    });

    return () => {
      void stopAppMonitoring().catch((error: unknown) => {
        console.error("Could not stop app activity monitoring:", error);
      });
    };
  }, []);

  return (
    <div className="min-h-screen bg-gray-100">
      <main
        id="main-content"
        className="mx-auto w-full max-w-7xl px-4 pt-6 pb-24 sm:px-6 lg:px-8"
      >
        <Outlet />
      </main>

      <CustomerBottomNav />

      <FloatingReminderPrompt />

      
    </div>
  );
}

import { App } from "@capacitor/app";
import type { PluginListenerHandle } from "@capacitor/core";
import { sendAppHeartbeat } from "./AppActivity";

let listenerHandle: PluginListenerHandle | undefined;
let started = false;
let appIsActive = true;
let heartbeatInterval: ReturnType<typeof setInterval> | undefined;

const HEARTBEAT_INTERVAL_MS = 15 * 60 * 1000;

function sendHeartbeatIfActive(): void {
  if (!appIsActive) return;

  void sendAppHeartbeat().catch((error: unknown) => {
    console.warn(
      "App activity check-in failed:",
      error instanceof Error ? error.message : error,
    );
  });
}

/**
 * Starts monitoring app activity.
 * Sends heartbeats immediately, on resume, and every 15 minutes while active.
 */
export async function startAppMonitoring(): Promise<void> {
  if (started) {
    return;
  }

  started = true;

  try {
    listenerHandle = await App.addListener(
      "appStateChange",
      ({ isActive }) => {
        appIsActive = isActive;
        sendHeartbeatIfActive();
      },
    );

    appIsActive = true;
    sendHeartbeatIfActive();
    heartbeatInterval = setInterval(
      sendHeartbeatIfActive,
      HEARTBEAT_INTERVAL_MS,
    );
  } catch (error: unknown) {
    started = false;
    if (heartbeatInterval) {
      clearInterval(heartbeatInterval);
      heartbeatInterval = undefined;
    }

    console.error(
      "Failed to start app monitoring:",
      error instanceof Error ? error.message : error,
    );

    throw error;
  }
}

/**
 * Stops JavaScript app monitoring and removes its listener.
 * This does not stop the native Android WorkManager heartbeat.
 */
export async function stopAppMonitoring(): Promise<void> {
  const handle = listenerHandle;

  listenerHandle = undefined;
  started = false;
  appIsActive = false;

  if (heartbeatInterval) {
    clearInterval(heartbeatInterval);
    heartbeatInterval = undefined;
  }

  if (handle) {
    await handle.remove();
  }
}
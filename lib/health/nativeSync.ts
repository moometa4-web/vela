import { sanitizeHealthSnapshot } from "@/lib/health/logic";
import type { HealthSyncSnapshot } from "@/types/health";

export interface NativeHealthSyncStatus {
  available: boolean;
  platform: string;
  permissionRequested: boolean;
  permissionRequestedAt: null | string;
}

interface NativeHealthSyncPlugin {
  getStatus(): Promise<NativeHealthSyncStatus>;
  requestAuthorization(): Promise<NativeHealthSyncStatus>;
  syncDate(options: { dateKey: string }): Promise<unknown>;
}

interface CapacitorLike {
  Plugins?: Record<string, unknown>;
  getPlatform?: () => string;
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
}

function getCapacitor(): CapacitorLike | undefined {
  return (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
}

function getPlatform(): string {
  return getCapacitor()?.getPlatform?.() ?? "web";
}

function getWebFallbackStatus(): NativeHealthSyncStatus {
  return {
    available: false,
    platform: getPlatform(),
    permissionRequested: false,
    permissionRequestedAt: null,
  };
}

function getHealthSyncPlugin(): null | NativeHealthSyncPlugin {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<NativeHealthSyncPlugin>("HealthSync");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.HealthSync;
  return plugin && typeof plugin === "object" ? (plugin as NativeHealthSyncPlugin) : null;
}

function isHealthSyncAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor) return false;

  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isNativePlatform?.() === true && capacitor.isPluginAvailable("HealthSync");
  }

  return capacitor.isNativePlatform?.() === true && Boolean(getHealthSyncPlugin());
}

export async function getNativeHealthStatus(): Promise<NativeHealthSyncStatus> {
  const plugin = getHealthSyncPlugin();
  if (!isHealthSyncAvailable() || !plugin) return getWebFallbackStatus();

  try {
    return await plugin.getStatus();
  } catch {
    return getWebFallbackStatus();
  }
}

export async function requestNativeHealthPermissions(): Promise<NativeHealthSyncStatus> {
  const plugin = getHealthSyncPlugin();
  if (!isHealthSyncAvailable() || !plugin) {
    throw new Error("Apple Health sync works in the iPhone app build.");
  }

  return plugin.requestAuthorization();
}

export async function syncNativeHealthDate(dateKey: string): Promise<HealthSyncSnapshot> {
  const plugin = getHealthSyncPlugin();
  if (!isHealthSyncAvailable() || !plugin) {
    throw new Error("Apple Health sync works in the iPhone app build.");
  }

  const snapshot = sanitizeHealthSnapshot(await plugin.syncDate({ dateKey }));
  if (!snapshot) {
    throw new Error("Apple Health returned data Vela could not read.");
  }

  return snapshot;
}

export type NativeReminderPermission =
  | "unsupported"
  | "notDetermined"
  | "denied"
  | "authorized"
  | "provisional"
  | "ephemeral"
  | "unknown";

export interface NativeReminderStatus {
  available: boolean;
  platform: string;
  status: NativeReminderPermission;
}

export interface NativeReminderConfig {
  id: string;
  enabled: boolean;
  time: string;
  title: string;
  body: string;
}

interface NativeReminderPlugin {
  getStatus(): Promise<NativeReminderStatus>;
  requestPermission(): Promise<NativeReminderStatus>;
  scheduleDaily(options: Omit<NativeReminderConfig, "enabled">): Promise<unknown>;
  cancel(options: { id: string }): Promise<unknown>;
  cancelAll(): Promise<unknown>;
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

function getWebFallbackStatus(): NativeReminderStatus {
  return {
    available: false,
    platform: getPlatform(),
    status: "unsupported",
  };
}

function getReminderPlugin(): null | NativeReminderPlugin {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<NativeReminderPlugin>("VelaReminders");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.VelaReminders;
  return plugin && typeof plugin === "object" ? (plugin as NativeReminderPlugin) : null;
}

function isNativeReminderAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor) return false;

  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isNativePlatform?.() === true && capacitor.isPluginAvailable("VelaReminders");
  }

  return capacitor.isNativePlatform?.() === true && Boolean(getReminderPlugin());
}

export function canScheduleNativeReminders(status: NativeReminderPermission): boolean {
  return status === "authorized" || status === "provisional" || status === "ephemeral";
}

export async function getNativeReminderStatus(): Promise<NativeReminderStatus> {
  const plugin = getReminderPlugin();
  if (!isNativeReminderAvailable() || !plugin) return getWebFallbackStatus();

  try {
    return await plugin.getStatus();
  } catch {
    return getWebFallbackStatus();
  }
}

export async function requestNativeReminderPermission(): Promise<NativeReminderStatus> {
  const plugin = getReminderPlugin();
  if (!isNativeReminderAvailable() || !plugin) {
    throw new Error("Native reminders work in the iPhone app build.");
  }

  return plugin.requestPermission();
}

export async function syncNativeDailyReminders(configs: NativeReminderConfig[]): Promise<NativeReminderStatus> {
  const plugin = getReminderPlugin();
  if (!isNativeReminderAvailable() || !plugin) return getWebFallbackStatus();

  const status = await plugin.getStatus();
  if (!canScheduleNativeReminders(status.status)) return status;

  await Promise.all(
    configs.map((config) =>
      config.enabled
        ? plugin.scheduleDaily({
            id: config.id,
            time: config.time,
            title: config.title,
            body: config.body,
          })
        : plugin.cancel({ id: config.id }),
    ),
  );

  return status;
}

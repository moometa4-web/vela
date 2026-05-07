export interface NativeWatchSnapshot {
  name: string;
  level: number;
  exp: number;
  score: number;
  mood: string;
  streak: number;
  steps: number;
  water: number;
  sleepHours: number;
  workoutMinutes: number;
  activeEnergyKcal: number;
  updatedAt: string;
}

export interface NativeWatchSyncStatus {
  available: boolean;
  paired?: boolean;
  watchAppInstalled?: boolean;
  reachable?: boolean;
  activationState?: string;
}

export interface NativeWatchWaterLoggedEvent {
  amount: number;
  water?: number;
  updatedAt?: string;
  source?: string;
}

export interface NativeWatchListenerHandle {
  remove: () => Promise<void>;
}

interface NativeWatchSyncPlugin {
  addListener?: (
    eventName: 'waterLogged',
    listenerFunc: (event: NativeWatchWaterLoggedEvent) => void,
  ) => Promise<NativeWatchListenerHandle>;
  getStatus(): Promise<NativeWatchSyncStatus>;
  update(snapshot: NativeWatchSnapshot): Promise<NativeWatchSyncStatus>;
}

interface CapacitorLike {
  Plugins?: Record<string, unknown>;
  isNativePlatform?: () => boolean;
  isPluginAvailable?: (name: string) => boolean;
  registerPlugin?: <T>(name: string) => T;
}

function getCapacitor(): CapacitorLike | undefined {
  return (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
}

function getWatchSyncPlugin(): null | NativeWatchSyncPlugin {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<NativeWatchSyncPlugin>("WatchSync");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.WatchSync;
  return plugin && typeof plugin === "object" ? (plugin as NativeWatchSyncPlugin) : null;
}

function isWatchSyncAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor) return false;

  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isNativePlatform?.() === true && capacitor.isPluginAvailable("WatchSync");
  }

  return capacitor.isNativePlatform?.() === true && Boolean(getWatchSyncPlugin());
}

export async function syncNativeWatchSnapshot(snapshot: NativeWatchSnapshot): Promise<NativeWatchSyncStatus> {
  const plugin = getWatchSyncPlugin();
  if (!isWatchSyncAvailable() || !plugin) {
    return { available: false };
  }

  try {
    return await plugin.update(snapshot);
  } catch {
    return { available: false };
  }
}

export async function addNativeWatchWaterListener(
  listener: (event: NativeWatchWaterLoggedEvent) => void,
): Promise<NativeWatchListenerHandle | null> {
  const plugin = getWatchSyncPlugin();
  if (!isWatchSyncAvailable() || !plugin || typeof plugin.addListener !== 'function') {
    return null;
  }

  try {
    return await plugin.addListener('waterLogged', listener);
  } catch {
    return null;
  }
}

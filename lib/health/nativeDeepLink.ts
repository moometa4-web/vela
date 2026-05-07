interface CapacitorLike {
  isNativePlatform?: () => boolean;
  registerPlugin?: <T>(name: string) => T;
}

interface PluginListenerHandle {
  remove(): Promise<void>;
}

interface VelaDeepLinkPlugin {
  getLaunchUrl(): Promise<{ url?: string | null }>;
  addListener(
    eventName: "deepLinkOpen",
    listener: (event: { url?: string | null }) => void,
  ): Promise<PluginListenerHandle>;
}

function getCapacitor(): CapacitorLike | undefined {
  return (globalThis as { Capacitor?: CapacitorLike }).Capacitor;
}

function getDeepLinkPlugin(): VelaDeepLinkPlugin | null {
  const capacitor = getCapacitor();
  if (!capacitor || capacitor.isNativePlatform?.() !== true || typeof capacitor.registerPlugin !== "function") {
    return null;
  }

  try {
    return capacitor.registerPlugin<VelaDeepLinkPlugin>("VelaDeepLink");
  } catch {
    return null;
  }
}

export async function getInitialVelaDeepLink(): Promise<string> {
  const plugin = getDeepLinkPlugin();
  if (!plugin) return "";

  try {
    const result = await plugin.getLaunchUrl();
    return result.url?.trim() ?? "";
  } catch {
    return "";
  }
}

export async function listenForVelaDeepLinks(listener: (url: string) => void): Promise<PluginListenerHandle | null> {
  const plugin = getDeepLinkPlugin();
  if (!plugin) return null;

  try {
    return await plugin.addListener("deepLinkOpen", (event) => {
      const url = event.url?.trim();
      if (url) listener(url);
    });
  } catch {
    return null;
  }
}

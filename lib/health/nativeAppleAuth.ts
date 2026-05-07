export interface NativeAppleAuthStatus {
  available: boolean;
  platform: string;
  message: string;
}

export interface NativeAppleSignInResult extends NativeAppleAuthStatus {
  idToken: string;
  nonce: string;
  authorizationCode: string;
  user: string;
  email: string;
  fullName: string;
}

interface NativeAppleAuthPlugin {
  getStatus(): Promise<NativeAppleAuthStatus>;
  signIn(): Promise<NativeAppleSignInResult>;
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

function getWebFallbackStatus(): NativeAppleAuthStatus {
  return {
    available: false,
    platform: getPlatform(),
    message: "Sign in with Apple is available only in the iPhone app build.",
  };
}

function getAppleAuthPlugin(): null | NativeAppleAuthPlugin {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<NativeAppleAuthPlugin>("VelaAppleAuth");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.VelaAppleAuth;
  return plugin && typeof plugin === "object" ? (plugin as NativeAppleAuthPlugin) : null;
}

function isNativeAppleAuthAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor) return false;

  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isNativePlatform?.() === true && capacitor.isPluginAvailable("VelaAppleAuth");
  }

  return capacitor.isNativePlatform?.() === true && Boolean(getAppleAuthPlugin());
}

export async function getNativeAppleAuthStatus(): Promise<NativeAppleAuthStatus> {
  const plugin = getAppleAuthPlugin();
  if (!isNativeAppleAuthAvailable() || !plugin) return getWebFallbackStatus();

  try {
    return await plugin.getStatus();
  } catch (error) {
    return {
      ...getWebFallbackStatus(),
      platform: getPlatform(),
      message: error instanceof Error ? error.message : "Could not check Sign in with Apple.",
    };
  }
}

export async function signInWithNativeAppleId(): Promise<NativeAppleSignInResult> {
  const plugin = getAppleAuthPlugin();
  if (!isNativeAppleAuthAvailable() || !plugin) {
    throw new Error("Sign in with Apple works in the iPhone app build after the Apple capability is enabled.");
  }

  return plugin.signIn();
}

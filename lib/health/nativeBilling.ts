import { VELA_PREMIUM_PRODUCT_ID } from "@/lib/health/constants";
import type { SubscriptionState } from "@/types/health";

export interface NativeBillingStatus extends Partial<SubscriptionState> {
  available: boolean;
  platform: string;
  productId: string;
  displayPrice: string;
  displayName: string;
  message: string;
  signedTransactionJws?: string;
}

interface NativeBillingPlugin {
  getStatus(options?: { productId?: string }): Promise<NativeBillingStatus>;
  purchaseMonthly(options?: { appAccountToken?: string; productId?: string }): Promise<NativeBillingStatus>;
  restore(options?: { productId?: string }): Promise<NativeBillingStatus>;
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

function getWebFallbackStatus(): NativeBillingStatus {
  return {
    available: false,
    platform: getPlatform(),
    productId: VELA_PREMIUM_PRODUCT_ID,
    displayPrice: "",
    displayName: "",
    message: "StoreKit billing is available only in the iPhone app build.",
  };
}

function getBillingPlugin(): null | NativeBillingPlugin {
  const capacitor = getCapacitor();
  if (!capacitor) return null;

  try {
    if (typeof capacitor.registerPlugin === "function") {
      return capacitor.registerPlugin<NativeBillingPlugin>("VelaBilling");
    }
  } catch {
    // Fall back to the plugin object directly when registerPlugin is not available.
  }

  const plugin = capacitor.Plugins?.VelaBilling;
  return plugin && typeof plugin === "object" ? (plugin as NativeBillingPlugin) : null;
}

function isNativeBillingAvailable(): boolean {
  const capacitor = getCapacitor();
  if (!capacitor) return false;

  if (typeof capacitor.isPluginAvailable === "function") {
    return capacitor.isNativePlatform?.() === true && capacitor.isPluginAvailable("VelaBilling");
  }

  return capacitor.isNativePlatform?.() === true && Boolean(getBillingPlugin());
}

export async function getNativeBillingStatus(productId = VELA_PREMIUM_PRODUCT_ID): Promise<NativeBillingStatus> {
  const plugin = getBillingPlugin();
  if (!isNativeBillingAvailable() || !plugin) return getWebFallbackStatus();

  try {
    return await plugin.getStatus({ productId });
  } catch (error) {
    return {
      ...getWebFallbackStatus(),
      platform: getPlatform(),
      message: error instanceof Error ? error.message : "Could not check StoreKit subscription.",
    };
  }
}

export async function purchaseNativeMonthly(
  productId = VELA_PREMIUM_PRODUCT_ID,
  appAccountToken = "",
): Promise<NativeBillingStatus> {
  const plugin = getBillingPlugin();
  if (!isNativeBillingAvailable() || !plugin) {
    throw new Error("StoreKit billing works in the iPhone app build after App Store Connect is configured.");
  }

  return plugin.purchaseMonthly({ appAccountToken, productId });
}

export async function restoreNativePurchases(productId = VELA_PREMIUM_PRODUCT_ID): Promise<NativeBillingStatus> {
  const plugin = getBillingPlugin();
  if (!isNativeBillingAvailable() || !plugin) {
    throw new Error("Purchase restore works in the iPhone app build after App Store Connect is configured.");
  }

  return plugin.restore({ productId });
}

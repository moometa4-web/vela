import { AdMob, RewardAdOptions, RewardAdPluginEvents } from '@capacitor-community/admob';
import { Capacitor } from '@capacitor/core';

const TEST_REWARDED_AD_UNIT_IOS = "ca-app-pub-3940256099942544/1712485313";
const TEST_REWARDED_AD_UNIT_ANDROID = "ca-app-pub-3940256099942544/5224354917";

// Production ad unit IDs. Public AdMob unit IDs are safe in the client bundle.
const REWARDED_AD_UNIT_IOS =
  process.env.NEXT_PUBLIC_VELA_ADMOB_IOS_REWARDED_ID || "ca-app-pub-9735756055112385/1707376096";
const REWARDED_AD_UNIT_ANDROID =
  process.env.NEXT_PUBLIC_VELA_ADMOB_ANDROID_REWARDED_ID || "";

function shouldUseTestAds(): boolean {
  return process.env.NEXT_PUBLIC_VELA_ADMOB_MODE === "test" || process.env.NODE_ENV !== "production";
}

function getRewardedAdUnitId(platform: string): string {
  if (shouldUseTestAds()) {
    return platform === "ios" ? TEST_REWARDED_AD_UNIT_IOS : TEST_REWARDED_AD_UNIT_ANDROID;
  }

  return platform === "ios" ? REWARDED_AD_UNIT_IOS : REWARDED_AD_UNIT_ANDROID;
}

export async function initializeAdMob(): Promise<void> {
  const platform = Capacitor.getPlatform();
  if (platform !== 'ios' && platform !== 'android') {
    console.log('AdMob is only supported on native devices. Running in mock mode.');
    return;
  }

  try {
    const useTestAds = shouldUseTestAds();
    await AdMob.initialize({
      ...(useTestAds
        ? {
            testingDevices: ["2077ef9a63d2b398840261c8221a0c9b"],
            initializeForTesting: true,
          }
        : {}),
    });

    if (platform === "ios") {
      const trackingInfo = await AdMob.trackingAuthorizationStatus();
      if (trackingInfo.status === "notDetermined") {
        await AdMob.requestTrackingAuthorization();
      }
    }

    console.log('AdMob initialized successfully');
  } catch (error) {
    console.error('Failed to initialize AdMob:', error);
  }
}

export async function showRewardedAd(): Promise<boolean> {
  return new Promise((resolve) => {
    void (async () => {
    const platform = Capacitor.getPlatform();
    // If not on a native device, simulate the ad after a short delay
    if (platform !== 'ios' && platform !== 'android') {
      console.log('Simulating Rewarded Ad on web...');
      setTimeout(() => resolve(true), 3000);
      return;
    }

    let rewardEarned = false;
    let settled = false;
    const listeners: { remove: () => Promise<void> }[] = [];

    const cleanup = async () => {
      await Promise.allSettled(listeners.map((listener) => listener.remove()));
    };

    const finish = (success: boolean) => {
      if (settled) return;
      settled = true;
      void cleanup();
      resolve(success);
    };

    try {
      const adId = getRewardedAdUnitId(platform);
      if (!adId) {
        console.error(`Missing rewarded AdMob unit ID for ${platform}.`);
        finish(false);
        return;
      }
      
      const options: RewardAdOptions = {
        adId,
        isTesting: shouldUseTestAds(),
      };

      // Listen for the reward event
      listeners.push(await AdMob.addListener(RewardAdPluginEvents.Rewarded, (rewardItem) => {
        console.log('User earned reward:', rewardItem);
        rewardEarned = true;
      }));

      // Listen for when the ad is dismissed
      listeners.push(await AdMob.addListener(RewardAdPluginEvents.Dismissed, () => {
        console.log('Ad dismissed. Reward earned?', rewardEarned);
        finish(rewardEarned);
      }));

      listeners.push(await AdMob.addListener(RewardAdPluginEvents.FailedToLoad, (error) => {
        console.error('Rewarded ad failed to load:', error);
        finish(false);
      }));

      listeners.push(await AdMob.addListener(RewardAdPluginEvents.FailedToShow, (error) => {
        console.error('Rewarded ad failed to show:', error);
        finish(false);
      }));

      // Prepare and show the ad
      await AdMob.prepareRewardVideoAd(options);
      await AdMob.showRewardVideoAd();

    } catch (error) {
      console.error('Failed to show rewarded ad:', error);
      finish(false);
    }
    })();
  });
}

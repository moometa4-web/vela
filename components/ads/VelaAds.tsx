'use client';

import { useState, useCallback, useEffect, type CSSProperties, type ReactNode } from 'react';
import type { AppLanguage } from '@/types/health';
import {
  type AdCampaign,
  type AdGatedFeature,
  type AdPlacement,
  type AdRewardGrant,
  type AdWatchState,
  canWatchRewardedAd,
  claimAdReward,
  DEMO_CAMPAIGNS,
  formatTimeRemaining,
  getAvailableCampaigns,
  getFeatureExpiresAt,
  isFeatureUnlocked,
  loadAdState,
  MAX_REWARDED_ADS_PER_DAY,
  GATED_FEATURE_LABELS_TH,
  GATED_FEATURE_LABELS_EN,
  REWARD_LABELS_TH,
  REWARD_LABELS_EN,
  saveAdState,
} from '@/lib/health/ads';
import { showRewardedAd } from '@/lib/health/admob';

/* ═══════════════════════════════════════
   Shared styles
   ═══════════════════════════════════════ */

const CARD_BASE: CSSProperties = {
  background: 'linear-gradient(135deg, rgba(255,107,0,0.08), rgba(255,179,71,0.04))',
  border: '1px solid rgba(255,107,0,0.16)',
  borderRadius: 18,
  padding: 18,
  position: 'relative',
  overflow: 'hidden',
};

const AD_BADGE: CSSProperties = {
  position: 'absolute',
  top: 10,
  right: 10,
  fontSize: '0.62rem',
  fontWeight: 900,
  color: 'rgba(255,179,71,0.65)',
  letterSpacing: '0.1em',
  textTransform: 'uppercase',
};

const REWARD_ICON_STYLE: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 36,
  height: 36,
  borderRadius: '50%',
  background: 'linear-gradient(135deg, #FF6B00, #FFB347)',
  color: '#FFF',
  fontSize: '1.1rem',
  flexShrink: 0,
};

/* ═══════════════════════════════════════
   RewardedAdButton
   ═══════════════════════════════════════ */

interface RewardedAdButtonProps {
  campaign: AdCampaign;
  adState: AdWatchState;
  language: AppLanguage;
  isPremium: boolean;
  onRewardClaimed: (reward: AdRewardGrant, nextState: AdWatchState) => void;
}

export function RewardedAdButton({
  campaign,
  adState,
  language,
  isPremium,
  onRewardClaimed,
}: RewardedAdButtonProps) {
  const [watching, setWatching] = useState(false);
  const [progress, setProgress] = useState(0);
  const [showReward, setShowReward] = useState(false);
  const [lastReward, setLastReward] = useState<AdRewardGrant | null>(null);

  if (isPremium) return null;

  const { allowed, reason } = canWatchRewardedAd(adState);
  const title = language === 'th' ? campaign.titleTh : campaign.titleEn;
  const body = language === 'th' ? campaign.bodyTh : campaign.bodyEn;
  const ctaLabel = language === 'th' ? campaign.ctaLabelTh : campaign.ctaLabelEn;
  const rewardLabel = language === 'th'
    ? REWARD_LABELS_TH[campaign.rewardType]
    : REWARD_LABELS_EN[campaign.rewardType];
  const featureLabel = campaign.gatedFeature
    ? (language === 'th'
      ? GATED_FEATURE_LABELS_TH[campaign.gatedFeature]
      : GATED_FEATURE_LABELS_EN[campaign.gatedFeature])
    : null;

  const rewardEmoji =
    campaign.rewardType === 'temp_skin' ? '🎨' :
    '🔓';

  const watchAdMobAd = useCallback(async () => {
    if (!allowed || watching) return;
    setWatching(true);
    setProgress(50); // Show loading state

    // Call real AdMob (or simulate if on web)
    const success = await showRewardedAd();

    if (success) {
      const { nextState, reward } = claimAdReward(adState, campaign);
      saveAdState(nextState);
      setLastReward(reward);
      setShowReward(true);
      onRewardClaimed(reward, nextState);

      // hide reward toast after 3s
      setTimeout(() => setShowReward(false), 3000);
    }
    
    setWatching(false);
    setProgress(0);
  }, [allowed, watching, adState, campaign, onRewardClaimed]);

  return (
    <div style={{ ...CARD_BASE, marginBottom: 14 }}>

      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontSize: '0.92rem', fontWeight: 850, color: '#FFF', marginBottom: 4 }}>
            {title}
          </div>
          <div style={{ fontSize: '0.78rem', color: '#a1a1aa', lineHeight: 1.5, marginBottom: 10 }}>
            {body}
          </div>
          {featureLabel && (
            <div style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '4px 10px',
              borderRadius: 999,
              background: 'rgba(175,82,222,0.14)',
              border: '1px solid rgba(175,82,222,0.24)',
              color: '#AF52DE',
              fontSize: '0.72rem',
              fontWeight: 800,
              marginBottom: 10,
            }}>
              {featureLabel}
            </div>
          )}

          {/* Watching state */}
          {watching && (
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: '0.7rem', color: '#FFB347', marginTop: 4 }}>
                {language === 'th' ? 'กำลังโหลดโฆษณา...' : 'Loading Ad...'}
              </div>
            </div>
          )}

          {/* Reward claimed toast */}
          {showReward && lastReward && (
            <div style={{
              padding: '10px 14px',
              borderRadius: 14,
              background: 'rgba(74,222,128,0.12)',
              border: '1px solid rgba(74,222,128,0.2)',
              color: '#4ade80',
              fontSize: '0.82rem',
              fontWeight: 800,
              marginBottom: 10,
              animation: 'fadeInScale 0.3s ease-out',
            }}>
              {language === 'th' ? 'ได้รับ' : 'Earned'} {rewardLabel}
              {lastReward.expiresAt && ` (${formatTimeRemaining(lastReward.expiresAt)})`}
            </div>
          )}

          {/* CTA */}
          {!watching && !showReward && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                onClick={watchAdMobAd}
                disabled={!allowed}
                style={{
                  border: 0,
                  borderRadius: 999,
                  padding: '9px 18px',
                  fontWeight: 900,
                  fontSize: '0.82rem',
                  cursor: allowed ? 'pointer' : 'not-allowed',
                  background: allowed
                    ? 'linear-gradient(135deg, #FF6B00, #FFB347)'
                    : 'rgba(255,255,255,0.06)',
                  color: allowed ? '#FFF' : '#666',
                  transition: 'transform 0.15s, opacity 0.15s',
                }}
              >
                ▶ {ctaLabel}
              </button>
              {!allowed && (
                <span style={{ fontSize: '0.72rem', color: '#77777f' }}>{reason}</span>
              )}
              <span style={{
                marginLeft: 'auto',
                fontSize: '0.68rem',
                color: '#77777f',
              }}>
                {adState.todayCount}/{MAX_REWARDED_ADS_PER_DAY}
              </span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   AdGatedOverlay — แสดงเมื่อฟีเจอร์ถูก lock
   ═══════════════════════════════════════ */

interface AdGatedOverlayProps {
  feature: AdGatedFeature;
  isPremium: boolean;
  adState: AdWatchState;
  language: AppLanguage;
  placement?: AdPlacement;
  compact?: boolean;
  onRewardClaimed: (reward: AdRewardGrant, nextState: AdWatchState) => void;
  children: ReactNode;
}

export function AdGatedOverlay({
  feature,
  isPremium,
  adState,
  language,
  placement,
  compact = false,
  onRewardClaimed,
  children,
}: AdGatedOverlayProps) {
  const unlocked = isFeatureUnlocked(feature, isPremium, adState);

  if (unlocked) {
    // ถ้าปลดล็อกแล้ว แสดงเนื้อหาเลย ไม่ต้องมี badge ลอยๆ อีก
    return <>{children}</>;
  }

  // หาโฆษณาที่ปลดล็อกฟีเจอร์นี้ได้จากตำแหน่งปัจจุบันก่อน แล้ว fallback ไปทุกแคมเปญ
  const campaign =
    getAvailableCampaigns(placement ?? 'home', false, adState).find((c) => c.gatedFeature === feature) ??
    DEMO_CAMPAIGNS.find((c) => c.gatedFeature === feature);
  const watchStatus = canWatchRewardedAd(adState);

  const featureLabel = language === 'th'
    ? GATED_FEATURE_LABELS_TH[feature]
    : GATED_FEATURE_LABELS_EN[feature];

  return (
    <div style={{ position: 'relative' }}>
      {/* Blurred content */}
      <div style={{
        filter: 'blur(6px)',
        opacity: 0.3,
        pointerEvents: 'none',
        userSelect: 'none',
      }}>
        {children}
      </div>

      {/* Lock overlay */}
      <div style={{
        position: 'absolute',
        inset: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: compact ? 7 : 12,
        borderRadius: 18,
        background: 'rgba(10,10,12,0.75)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        padding: compact ? 12 : 20,
        overflow: 'hidden',
      }}>
        <div style={{
          width: compact ? 38 : 52,
          height: compact ? 38 : 52,
          borderRadius: '50%',
          background: 'linear-gradient(135deg, rgba(255,107,0,0.2), rgba(175,82,222,0.15))',
          border: '2px solid rgba(255,107,0,0.3)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <svg width={compact ? "20" : "24"} height={compact ? "20" : "24"} viewBox="0 0 24 24" fill="none" stroke="#FFB347" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>
        <div style={{
          fontSize: compact ? '0.86rem' : '0.92rem',
          fontWeight: 850,
          color: '#FFF',
          textAlign: 'center',
          lineHeight: 1.2,
        }}>
          {featureLabel}
        </div>
        <div style={{
          fontSize: compact ? '0.68rem' : '0.76rem',
          color: '#a1a1aa',
          textAlign: 'center',
          lineHeight: compact ? 1.35 : 1.5,
          maxWidth: compact ? 230 : 260,
        }}>
          {language === 'th'
            ? 'ดูโฆษณาสั้นเพื่อปลดล็อก 24 ชม. หรืออัปเกรด Premium'
            : 'Watch a short ad to unlock for 24h, or upgrade to Premium'}
        </div>

        {campaign && (
          <button
            type="button"
            onClick={async () => {
              if (!watchStatus.allowed) return;
              const success = await showRewardedAd();
              if (success) {
                const { nextState, reward } = claimAdReward(adState, campaign);
                saveAdState(nextState);
                onRewardClaimed(reward, nextState);
              }
            }}
            disabled={!watchStatus.allowed}
            style={{
              border: 0,
              borderRadius: 999,
              padding: compact ? '8px 18px' : '10px 24px',
              fontWeight: 900,
              fontSize: compact ? '0.78rem' : '0.84rem',
              cursor: watchStatus.allowed ? 'pointer' : 'not-allowed',
              background: watchStatus.allowed
                ? 'linear-gradient(135deg, #FF6B00, #FFB347)'
                : 'rgba(255,255,255,0.08)',
              color: watchStatus.allowed ? '#FFF' : '#77777f',
              marginTop: compact ? 2 : 4,
            }}
          >
            ▶ {language === 'th' ? 'ดูโฆษณาปลดล็อก' : 'Watch Ad to Unlock'}
          </button>
        )}

        {campaign && !watchStatus.allowed && (
          <div style={{ fontSize: compact ? '0.64rem' : '0.7rem', color: '#77777f', marginTop: compact ? -4 : -6 }}>
            {watchStatus.reason}
          </div>
        )}

        <div style={{
          fontSize: compact ? '0.62rem' : '0.68rem',
          color: '#77777f',
          marginTop: compact ? 0 : 2,
          textAlign: 'center',
          lineHeight: 1.25,
        }}>
          {language === 'th' ? 'หรือ ' : 'or '}
          <span style={{ color: '#FFB347', fontWeight: 800 }}>
            {language === 'th' ? 'อัปเกรด Premium ปลดล็อกทุกอย่าง' : 'Upgrade to Premium for full access'}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   ExpiryBadge — แสดงเวลาเหลือ
   ═══════════════════════════════════════ */

function ExpiryBadge({ expiresAt, language }: { expiresAt: string; language: AppLanguage }) {
  const [timeLeft, setTimeLeft] = useState(() => formatTimeRemaining(expiresAt));

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft(formatTimeRemaining(expiresAt));
    }, 60_000);
    return () => clearInterval(timer);
  }, [expiresAt]);

  return (
    <div style={{
      position: 'absolute',
      top: -12,
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 5,
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '4px 10px',
      borderRadius: 999,
      background: 'rgba(255,107,0,0.14)',
      border: '1px solid rgba(255,107,0,0.2)',
      color: '#FFB347',
      fontSize: '0.65rem',
      fontWeight: 850,
    }}>
      {timeLeft}
    </div>
  );
}

/* ═══════════════════════════════════════
   AdRewardSummary — สรุปรางวัลที่ active
   ═══════════════════════════════════════ */

interface AdRewardSummaryProps {
  adState: AdWatchState;
  language: AppLanguage;
  isPremium: boolean;
}

export function AdRewardSummary({ adState, language, isPremium }: AdRewardSummaryProps) {
  if (isPremium || adState.activeRewards.length === 0) return null;

  const rewardLabels = language === 'th' ? REWARD_LABELS_TH : REWARD_LABELS_EN;
  const featureLabels = language === 'th' ? GATED_FEATURE_LABELS_TH : GATED_FEATURE_LABELS_EN;

  return (
    <div style={{
      background: 'linear-gradient(135deg, rgba(74,222,128,0.08), rgba(255,107,0,0.06))',
      border: '1px solid rgba(74,222,128,0.16)',
      borderRadius: 16,
      padding: 14,
      marginBottom: 14,
    }}>
      <div style={{
        fontSize: '0.72rem',
        fontWeight: 900,
        color: '#4ade80',
        textTransform: 'uppercase',
        letterSpacing: '0.08em',
        marginBottom: 8,
      }}>
        {language === 'th' ? 'รางวัลที่ใช้ได้' : 'Active Rewards'}
      </div>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {adState.activeRewards.map((reward) => (
          <div key={reward.id} style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            borderRadius: 12,
            background: 'rgba(255,255,255,0.05)',
            border: '1px solid rgba(255,255,255,0.08)',
            fontSize: '0.74rem',
            color: '#d4d4d8',
          }}>
            <span style={{ fontWeight: 850 }}>
              {reward.gatedFeature
                ? featureLabels[reward.gatedFeature]
                : rewardLabels[reward.rewardType]}
            </span>
            {reward.expiresAt && (
              <span style={{ color: '#FFB347', fontSize: '0.66rem' }}>
                {formatTimeRemaining(reward.expiresAt)}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/* ═══════════════════════════════════════
   AdPlacementSlot — wrapper สำหรับแต่ละ placement
   ═══════════════════════════════════════ */

interface AdPlacementSlotProps {
  placement: AdPlacement;
  adState: AdWatchState;
  language: AppLanguage;
  isPremium: boolean;
  onRewardClaimed: (reward: AdRewardGrant, nextState: AdWatchState) => void;
  /** แสดงเฉพาะ rewarded ads */
  rewardedOnly?: boolean;
  /** จำกัดจำนวนที่แสดง */
  maxAds?: number;
}

export function AdPlacementSlot({
  placement,
  adState,
  language,
  isPremium,
  onRewardClaimed,
  rewardedOnly = true,
  maxAds = 2,
}: AdPlacementSlotProps) {
  if (isPremium) return null;

  const campaigns = getAvailableCampaigns(placement, false, adState)
    .filter((c) => !rewardedOnly || c.adType === 'rewarded')
    .slice(0, maxAds);

  if (campaigns.length === 0) return null;

  return (
    <div>
      {campaigns.map((campaign) => (
        <RewardedAdButton
          key={campaign.id}
          campaign={campaign}
          adState={adState}
          language={language}
          isPremium={isPremium}
          onRewardClaimed={onRewardClaimed}
        />
      ))}
    </div>
  );
}

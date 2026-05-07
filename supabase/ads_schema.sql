-- Vela Health — Ad System Schema
-- Run this in the Supabase SQL editor after the main schema.

-- ═══════════════════════════════════════════
-- Ad Campaigns — จัดการแคมเปญโฆษณา
-- ═══════════════════════════════════════════

create table if not exists public.vela_ad_campaigns (
  id uuid primary key default gen_random_uuid(),

  -- ข้อมูลแคมเปญ
  name text not null,
  advertiser text not null default '',
  ad_type text not null default 'rewarded'
    check (ad_type in ('rewarded', 'native_card')),

  -- เนื้อหาโฆษณา
  title_th text not null default '',
  title_en text not null default '',
  body_th text not null default '',
  body_en text not null default '',
  image_url text not null default '',
  cta_label_th text not null default 'ดูเลย',
  cta_label_en text not null default 'Watch Now',
  cta_url text not null default '',

  -- รางวัล
  reward_type text not null default 'exp_bonus'
    check (reward_type in ('exp_bonus', 'double_score', 'temp_skin', 'feature_unlock')),
  reward_value integer not null default 50,
  reward_duration_hours integer not null default 0,
  gated_feature text default null
    check (gated_feature is null or gated_feature in (
      'detailed_stats', 'weekly_review', 'food_favorites',
      'export_backup', 'progress_photo_daily', 'progress_photo_compare'
    )),

  -- สถานะ
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'ended')),
  starts_at timestamptz,
  ends_at timestamptz,

  -- ตำแหน่ง
  placement text[] not null default '{home}',
  priority integer not null default 50,

  -- Tracking
  total_impressions integer not null default 0,
  total_completions integer not null default 0,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.vela_ad_campaigns add column if not exists name text not null default '';
alter table public.vela_ad_campaigns add column if not exists advertiser text not null default '';
alter table public.vela_ad_campaigns add column if not exists ad_type text not null default 'rewarded';
alter table public.vela_ad_campaigns add column if not exists title_th text not null default '';
alter table public.vela_ad_campaigns add column if not exists title_en text not null default '';
alter table public.vela_ad_campaigns add column if not exists body_th text not null default '';
alter table public.vela_ad_campaigns add column if not exists body_en text not null default '';
alter table public.vela_ad_campaigns add column if not exists image_url text not null default '';
alter table public.vela_ad_campaigns add column if not exists cta_label_th text not null default 'ดูเลย';
alter table public.vela_ad_campaigns add column if not exists cta_label_en text not null default 'Watch Now';
alter table public.vela_ad_campaigns add column if not exists cta_url text not null default '';
alter table public.vela_ad_campaigns add column if not exists reward_type text not null default 'exp_bonus';
alter table public.vela_ad_campaigns add column if not exists reward_value integer not null default 50;
alter table public.vela_ad_campaigns add column if not exists reward_duration_hours integer not null default 0;
alter table public.vela_ad_campaigns add column if not exists gated_feature text;
alter table public.vela_ad_campaigns add column if not exists status text not null default 'draft';
alter table public.vela_ad_campaigns add column if not exists starts_at timestamptz;
alter table public.vela_ad_campaigns add column if not exists ends_at timestamptz;
alter table public.vela_ad_campaigns add column if not exists placement text[] not null default '{home}';
alter table public.vela_ad_campaigns add column if not exists priority integer not null default 50;
alter table public.vela_ad_campaigns add column if not exists total_impressions integer not null default 0;
alter table public.vela_ad_campaigns add column if not exists total_completions integer not null default 0;
alter table public.vela_ad_campaigns add column if not exists created_at timestamptz not null default now();
alter table public.vela_ad_campaigns add column if not exists updated_at timestamptz not null default now();

-- ═══════════════════════════════════════════
-- Ad Events — บันทึก impression/completion
-- ═══════════════════════════════════════════

create table if not exists public.vela_ad_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.vela_ad_campaigns(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,

  event_type text not null default 'impression'
    check (event_type in ('impression', 'start', 'complete', 'dismiss')),

  placement text not null default '',
  reward_type text,
  reward_value integer,

  created_at timestamptz not null default now()
);

alter table public.vela_ad_events add column if not exists campaign_id uuid references public.vela_ad_campaigns(id) on delete cascade;
alter table public.vela_ad_events add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.vela_ad_events add column if not exists event_type text not null default 'impression';
alter table public.vela_ad_events add column if not exists placement text not null default '';
alter table public.vela_ad_events add column if not exists reward_type text;
alter table public.vela_ad_events add column if not exists reward_value integer;
alter table public.vela_ad_events add column if not exists created_at timestamptz not null default now();

create index if not exists vela_ad_events_campaign_idx
  on public.vela_ad_events (campaign_id, created_at desc);

create index if not exists vela_ad_events_user_idx
  on public.vela_ad_events (user_id, created_at desc);

-- ═══════════════════════════════════════════
-- RLS
-- ═══════════════════════════════════════════

alter table public.vela_ad_campaigns enable row level security;
alter table public.vela_ad_events enable row level security;

-- แคมเปญ active อ่านได้โดยผู้ใช้ทุกคน
drop policy if exists "Active campaigns are readable" on public.vela_ad_campaigns;
create policy "Active campaigns are readable"
  on public.vela_ad_campaigns
  for select
  to authenticated
  using (status = 'active');

-- Users can insert their own ad events
drop policy if exists "Users can log ad events" on public.vela_ad_events;
create policy "Users can log ad events"
  on public.vela_ad_events
  for insert
  to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- Vela Health backend foundation.
-- Run this in the Supabase SQL editor after creating a project.
-- The app only needs NEXT_PUBLIC_VELA_SUPABASE_URL and NEXT_PUBLIC_VELA_SUPABASE_ANON_KEY on the client.

create extension if not exists pgcrypto;

create table if not exists public.vela_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  display_name text not null default 'Vela',
  username text not null default '',
  player_code text not null unique,
  app_state jsonb not null default '{}'::jsonb,
  public_card jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.vela_profiles add column if not exists email text not null default '';
alter table public.vela_profiles add column if not exists display_name text not null default 'Vela';
alter table public.vela_profiles add column if not exists username text not null default '';
alter table public.vela_profiles add column if not exists player_code text;
alter table public.vela_profiles add column if not exists app_state jsonb not null default '{}'::jsonb;
alter table public.vela_profiles add column if not exists public_card jsonb not null default '{}'::jsonb;
alter table public.vela_profiles add column if not exists created_at timestamptz not null default now();
alter table public.vela_profiles add column if not exists updated_at timestamptz not null default now();
create unique index if not exists vela_profiles_player_code_unique
  on public.vela_profiles (player_code)
  where player_code is not null and player_code <> '';
create unique index if not exists vela_profiles_id_unique
  on public.vela_profiles (id);

create table if not exists public.vela_public_cards (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  player_code text not null unique,
  display_name text not null default 'Friend',
  level integer not null default 1 check (level >= 1),
  exp integer not null default 0 check (exp >= 0),
  mood text not null default 'happy' check (mood in ('happy', 'sad', 'angry', 'sleepy')),
  profile_photo jsonb,
  updated_at timestamptz not null default now()
);

alter table public.vela_public_cards add column if not exists player_code text;
alter table public.vela_public_cards add column if not exists display_name text not null default 'Friend';
alter table public.vela_public_cards add column if not exists level integer not null default 1;
alter table public.vela_public_cards add column if not exists exp integer not null default 0;
alter table public.vela_public_cards add column if not exists mood text not null default 'happy';
alter table public.vela_public_cards add column if not exists profile_photo jsonb;
alter table public.vela_public_cards add column if not exists updated_at timestamptz not null default now();
create unique index if not exists vela_public_cards_player_code_unique
  on public.vela_public_cards (player_code)
  where player_code is not null and player_code <> '';
create unique index if not exists vela_public_cards_owner_id_unique
  on public.vela_public_cards (owner_id);

do $$
declare
  legacy_column record;
begin
  for legacy_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'vela_public_cards'
      and is_nullable = 'NO'
      and column_name not in ('id', 'owner_id', 'player_code', 'display_name', 'level', 'exp', 'mood', 'updated_at')
  loop
    execute format('alter table public.vela_public_cards alter column %I drop not null', legacy_column.column_name);
  end loop;
end $$;

create table if not exists public.vela_friendships (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid not null references auth.users(id) on delete cascade,
  addressee_id uuid not null references auth.users(id) on delete cascade,
  status text not null default 'accepted' check (status in ('pending', 'accepted', 'blocked')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (requester_id <> addressee_id),
  unique (requester_id, addressee_id)
);

alter table public.vela_friendships add column if not exists requester_id uuid references auth.users(id) on delete cascade;
alter table public.vela_friendships add column if not exists addressee_id uuid references auth.users(id) on delete cascade;
alter table public.vela_friendships add column if not exists status text not null default 'accepted';
alter table public.vela_friendships add column if not exists created_at timestamptz not null default now();
alter table public.vela_friendships add column if not exists updated_at timestamptz not null default now();

do $$
declare
  legacy_column record;
begin
  for legacy_column in
    select column_name
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'vela_friendships'
      and is_nullable = 'NO'
      and column_name not in ('id', 'requester_id', 'addressee_id', 'status', 'created_at', 'updated_at')
  loop
    execute format('alter table public.vela_friendships alter column %I drop not null', legacy_column.column_name);
  end loop;
end $$;

create unique index if not exists vela_friendships_requester_addressee_unique
  on public.vela_friendships (requester_id, addressee_id)
  where requester_id is not null and addressee_id is not null;
create unique index if not exists vela_friendships_requester_addressee_full_unique
  on public.vela_friendships (requester_id, addressee_id);

create unique index if not exists vela_friendships_pair_unique
  on public.vela_friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id))
  where requester_id is not null and addressee_id is not null;

create table if not exists public.vela_daily_entries (
  user_id uuid not null references auth.users(id) on delete cascade,
  date_key date not null,
  entry jsonb not null default '{}'::jsonb,
  source text not null default 'manual' check (source in ('manual', 'apple_health', 'import', 'sync')),
  updated_at timestamptz not null default now(),
  primary key (user_id, date_key)
);

alter table public.vela_daily_entries add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.vela_daily_entries add column if not exists date_key date;
alter table public.vela_daily_entries add column if not exists entry jsonb not null default '{}'::jsonb;
alter table public.vela_daily_entries add column if not exists source text not null default 'manual';
alter table public.vela_daily_entries add column if not exists updated_at timestamptz not null default now();
create unique index if not exists vela_daily_entries_user_date_unique
  on public.vela_daily_entries (user_id, date_key)
  where user_id is not null and date_key is not null;
create unique index if not exists vela_daily_entries_user_date_full_unique
  on public.vela_daily_entries (user_id, date_key);

create table if not exists public.vela_progress_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  date_key date not null,
  storage_path text not null,
  width integer not null default 0,
  height integer not null default 0,
  size_bytes integer not null default 0,
  captured_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (user_id, date_key)
);

alter table public.vela_progress_photos add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.vela_progress_photos add column if not exists date_key date;
alter table public.vela_progress_photos add column if not exists storage_path text not null default '';
alter table public.vela_progress_photos add column if not exists width integer not null default 0;
alter table public.vela_progress_photos add column if not exists height integer not null default 0;
alter table public.vela_progress_photos add column if not exists size_bytes integer not null default 0;
alter table public.vela_progress_photos add column if not exists captured_at timestamptz not null default now();
alter table public.vela_progress_photos add column if not exists created_at timestamptz not null default now();
create unique index if not exists vela_progress_photos_user_date_unique
  on public.vela_progress_photos (user_id, date_key)
  where user_id is not null and date_key is not null;
create unique index if not exists vela_progress_photos_user_date_full_unique
  on public.vela_progress_photos (user_id, date_key);

create table if not exists public.vela_notification_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  body text not null,
  kind text not null default 'reminder' check (kind in ('reminder', 'system')),
  created_at timestamptz not null default now()
);

alter table public.vela_notification_events add column if not exists user_id uuid references auth.users(id) on delete cascade;
alter table public.vela_notification_events add column if not exists title text not null default '';
alter table public.vela_notification_events add column if not exists body text not null default '';
alter table public.vela_notification_events add column if not exists kind text not null default 'reminder';
alter table public.vela_notification_events add column if not exists created_at timestamptz not null default now();

create table if not exists public.vela_subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  product_id text not null default 'com.vela.health.premium.monthly',
  status text not null default 'free',
  entitlement text not null default 'free',
  source text not null default 'server',
  original_transaction_id text not null default '',
  environment text not null default 'unknown',
  provider text not null default 'manual',
  apple_transaction_id text not null default '',
  apple_original_transaction_id text not null default '',
  apple_web_order_line_item_id text not null default '',
  raw_verification jsonb not null default '{}'::jsonb,
  trial_ends_at timestamptz,
  current_period_ends_at timestamptz,
  last_verified_at timestamptz,
  updated_at timestamptz not null default now()
);

alter table public.vela_subscriptions add column if not exists product_id text not null default 'com.vela.health.premium.monthly';
alter table public.vela_subscriptions add column if not exists status text not null default 'free';
alter table public.vela_subscriptions add column if not exists entitlement text not null default 'free';
alter table public.vela_subscriptions add column if not exists source text not null default 'server';
alter table public.vela_subscriptions add column if not exists original_transaction_id text not null default '';
alter table public.vela_subscriptions add column if not exists environment text not null default 'unknown';
alter table public.vela_subscriptions add column if not exists provider text not null default 'manual';
alter table public.vela_subscriptions add column if not exists apple_transaction_id text not null default '';
alter table public.vela_subscriptions add column if not exists apple_original_transaction_id text not null default '';
alter table public.vela_subscriptions add column if not exists apple_web_order_line_item_id text not null default '';
alter table public.vela_subscriptions add column if not exists raw_verification jsonb not null default '{}'::jsonb;
alter table public.vela_subscriptions add column if not exists trial_ends_at timestamptz;
alter table public.vela_subscriptions add column if not exists current_period_ends_at timestamptz;
alter table public.vela_subscriptions add column if not exists last_verified_at timestamptz;
alter table public.vela_subscriptions add column if not exists updated_at timestamptz not null default now();
create index if not exists vela_subscriptions_provider_idx
  on public.vela_subscriptions (provider, updated_at desc);
create index if not exists vela_subscriptions_apple_original_tx_idx
  on public.vela_subscriptions (apple_original_transaction_id)
  where apple_original_transaction_id <> '';
create unique index if not exists vela_subscriptions_apple_transaction_unique
  on public.vela_subscriptions (apple_transaction_id)
  where apple_transaction_id <> '';

create table if not exists public.vela_admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor text not null default 'owner',
  action text not null,
  outcome text not null check (outcome in ('success', 'failure', 'blocked')),
  target_user_id uuid references auth.users(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  ip_hash text not null default '',
  user_agent text not null default '',
  created_at timestamptz not null default now()
);

alter table public.vela_admin_audit_logs add column if not exists actor text not null default 'owner';
alter table public.vela_admin_audit_logs add column if not exists action text not null default '';
alter table public.vela_admin_audit_logs add column if not exists outcome text not null default 'success';
alter table public.vela_admin_audit_logs add column if not exists target_user_id uuid references auth.users(id) on delete set null;
alter table public.vela_admin_audit_logs add column if not exists metadata jsonb not null default '{}'::jsonb;
alter table public.vela_admin_audit_logs add column if not exists ip_hash text not null default '';
alter table public.vela_admin_audit_logs add column if not exists user_agent text not null default '';
alter table public.vela_admin_audit_logs add column if not exists created_at timestamptz not null default now();

create index if not exists vela_admin_audit_logs_created_at_idx
  on public.vela_admin_audit_logs (created_at desc);

create table if not exists public.vela_support_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  player_code text not null default '',
  email text not null default '',
  display_name text not null default '',
  category text not null default 'other' check (category in ('login', 'sync', 'ads', 'friends', 'notifications', 'billing', 'other')),
  message text not null default '',
  app_version integer not null default 0,
  device jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open', 'read', 'closed')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.vela_support_messages add column if not exists user_id uuid references auth.users(id) on delete set null;
alter table public.vela_support_messages add column if not exists player_code text not null default '';
alter table public.vela_support_messages add column if not exists email text not null default '';
alter table public.vela_support_messages add column if not exists display_name text not null default '';
alter table public.vela_support_messages add column if not exists category text not null default 'other';
alter table public.vela_support_messages add column if not exists message text not null default '';
alter table public.vela_support_messages add column if not exists app_version integer not null default 0;
alter table public.vela_support_messages add column if not exists device jsonb not null default '{}'::jsonb;
alter table public.vela_support_messages add column if not exists status text not null default 'open';
alter table public.vela_support_messages add column if not exists created_at timestamptz not null default now();
alter table public.vela_support_messages add column if not exists updated_at timestamptz not null default now();

create index if not exists vela_support_messages_created_at_idx
  on public.vela_support_messages (created_at desc);

create index if not exists vela_support_messages_status_idx
  on public.vela_support_messages (status, created_at desc);

create table if not exists public.vela_support_replies (
  id uuid primary key default gen_random_uuid(),
  support_id text not null default '',
  target_user_id uuid references auth.users(id) on delete set null,
  player_code text not null default '',
  email text not null default '',
  display_name text not null default '',
  reply text not null default '',
  admin_actor text not null default 'owner',
  created_at timestamptz not null default now()
);

alter table public.vela_support_replies add column if not exists support_id text not null default '';
alter table public.vela_support_replies add column if not exists target_user_id uuid references auth.users(id) on delete set null;
alter table public.vela_support_replies add column if not exists player_code text not null default '';
alter table public.vela_support_replies add column if not exists email text not null default '';
alter table public.vela_support_replies add column if not exists display_name text not null default '';
alter table public.vela_support_replies add column if not exists reply text not null default '';
alter table public.vela_support_replies add column if not exists admin_actor text not null default 'owner';
alter table public.vela_support_replies add column if not exists created_at timestamptz not null default now();

create index if not exists vela_support_replies_player_code_idx
  on public.vela_support_replies (player_code, created_at desc);

create index if not exists vela_support_replies_support_id_idx
  on public.vela_support_replies (support_id, created_at desc);

alter table public.vela_profiles enable row level security;
alter table public.vela_public_cards enable row level security;
alter table public.vela_friendships enable row level security;
alter table public.vela_daily_entries enable row level security;
alter table public.vela_progress_photos enable row level security;
alter table public.vela_notification_events enable row level security;
alter table public.vela_subscriptions enable row level security;
alter table public.vela_admin_audit_logs enable row level security;
alter table public.vela_support_messages enable row level security;
alter table public.vela_support_replies enable row level security;

drop policy if exists "Vela profiles are owned by the signed-in user" on public.vela_profiles;
create policy "Vela profiles are owned by the signed-in user"
  on public.vela_profiles
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = id);

drop policy if exists "Vela public cards can be read by signed-in users" on public.vela_public_cards;
create policy "Vela public cards can be read by signed-in users"
  on public.vela_public_cards
  for select
  to authenticated
  using ((select auth.uid()) is not null);

drop policy if exists "Vela public cards are written by owner" on public.vela_public_cards;
create policy "Vela public cards are written by owner"
  on public.vela_public_cards
  for all
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = owner_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

drop policy if exists "Vela friendships are visible to participants" on public.vela_friendships;
create policy "Vela friendships are visible to participants"
  on public.vela_friendships
  for select
  to authenticated
  using (
    (select auth.uid()) is not null
    and ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id)
  );

drop policy if exists "Vela users can create outgoing friendships" on public.vela_friendships;
create policy "Vela users can create outgoing friendships"
  on public.vela_friendships
  for insert
  to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = requester_id);

drop policy if exists "Vela friendship participants can update status" on public.vela_friendships;
create policy "Vela friendship participants can update status"
  on public.vela_friendships
  for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id)
  )
  with check (
    (select auth.uid()) is not null
    and ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id)
  );

drop policy if exists "Vela friendship participants can delete" on public.vela_friendships;
create policy "Vela friendship participants can delete"
  on public.vela_friendships
  for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and ((select auth.uid()) = requester_id or (select auth.uid()) = addressee_id)
  );

drop policy if exists "Vela daily entries are owned by user" on public.vela_daily_entries;
create policy "Vela daily entries are owned by user"
  on public.vela_daily_entries
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists "Vela progress photos are owned by user" on public.vela_progress_photos;
create policy "Vela progress photos are owned by user"
  on public.vela_progress_photos
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists "Vela notification events are owned by user" on public.vela_notification_events;
create policy "Vela notification events are owned by user"
  on public.vela_notification_events
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = user_id);

drop policy if exists "Vela subscriptions are readable by owner" on public.vela_subscriptions;
create policy "Vela subscriptions are readable by owner"
  on public.vela_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- Private image bucket. Keep health/progress photos private and generate signed URLs when showing them.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'vela-progress',
  'vela-progress',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Vela users can read their own progress photos" on storage.objects;
create policy "Vela users can read their own progress photos"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'vela-progress'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Vela users can upload their own progress photos" on storage.objects;
create policy "Vela users can upload their own progress photos"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'vela-progress'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Vela users can update their own progress photos" on storage.objects;
create policy "Vela users can update their own progress photos"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'vela-progress'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  )
  with check (
    bucket_id = 'vela-progress'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

drop policy if exists "Vela users can delete their own progress photos" on storage.objects;
create policy "Vela users can delete their own progress photos"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'vela-progress'
    and (select auth.uid())::text = (storage.foldername(name))[1]
  );

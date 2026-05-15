-- Vela Health security hardening.
-- Run after supabase/schema.sql and supabase/ads_schema.sql.

create extension if not exists pgcrypto;

-- Normalize indexes used by the support API. Reads are still performed by the
-- server route with the service-role key, but these keep lookups narrow.
create index if not exists vela_support_messages_user_created_idx
  on public.vela_support_messages (user_id, created_at desc)
  where user_id is not null;

create index if not exists vela_support_messages_email_created_idx
  on public.vela_support_messages (lower(email), created_at desc)
  where email <> '';

create index if not exists vela_support_replies_target_created_idx
  on public.vela_support_replies (target_user_id, created_at desc)
  where target_user_id is not null;

create index if not exists vela_support_replies_email_created_idx
  on public.vela_support_replies (lower(email), created_at desc)
  where email <> '';

-- Public card lookup by code. This intentionally returns one public card so
-- users can add friends by Vela code without scanning the whole table.
create or replace function public.vela_find_public_card_by_code(lookup_code text)
returns table (
  owner_id uuid,
  player_code text,
  display_name text,
  level integer,
  exp integer,
  mood text,
  profile_photo jsonb,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    card.owner_id,
    card.player_code,
    card.display_name,
    card.level,
    card.exp,
    card.mood,
    card.profile_photo,
    card.updated_at
  from public.vela_public_cards as card
  where (select auth.uid()) is not null
    and card.player_code = upper(trim(lookup_code))
  limit 1
$$;

-- Public cards for accepted friends only. This replaces direct client reads
-- against arbitrary owner_id lists.
create or replace function public.vela_public_cards_by_owner_ids(owner_ids uuid[])
returns table (
  owner_id uuid,
  player_code text,
  display_name text,
  level integer,
  exp integer,
  mood text,
  profile_photo jsonb,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    card.owner_id,
    card.player_code,
    card.display_name,
    card.level,
    card.exp,
    card.mood,
    card.profile_photo,
    card.updated_at
  from public.vela_public_cards as card
  where (select auth.uid()) is not null
    and card.owner_id = any(owner_ids)
    and (
      card.owner_id = (select auth.uid())
      or exists (
        select 1
        from public.vela_friendships as friendship
        where friendship.status = 'accepted'
          and (
            (friendship.requester_id = (select auth.uid()) and friendship.addressee_id = card.owner_id)
            or (friendship.addressee_id = (select auth.uid()) and friendship.requester_id = card.owner_id)
          )
      )
    )
  order by card.updated_at desc
$$;

-- Leaderboard read. Keep the global read constrained to the specific columns
-- and bounded row count instead of allowing select * on all public cards.
create or replace function public.vela_global_leaderboard(row_limit integer default 50)
returns table (
  owner_id uuid,
  player_code text,
  display_name text,
  level integer,
  exp integer,
  mood text,
  profile_photo jsonb,
  updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
  select
    card.owner_id,
    card.player_code,
    card.display_name,
    card.level,
    card.exp,
    card.mood,
    card.profile_photo,
    card.updated_at
  from public.vela_public_cards as card
  where (select auth.uid()) is not null
  order by card.exp desc, card.level desc, card.updated_at desc
  limit least(greatest(coalesce(row_limit, 50), 5), 50)
$$;

revoke all on function public.vela_find_public_card_by_code(text) from public;
revoke all on function public.vela_public_cards_by_owner_ids(uuid[]) from public;
revoke all on function public.vela_global_leaderboard(integer) from public;

grant execute on function public.vela_find_public_card_by_code(text) to authenticated;
grant execute on function public.vela_public_cards_by_owner_ids(uuid[]) to authenticated;
grant execute on function public.vela_global_leaderboard(integer) to authenticated;

-- Once the RPCs above exist and the app is deployed with RPC-first reads, stop
-- exposing every public card row to every signed-in user.
drop policy if exists "Vela public cards can be read by signed-in users" on public.vela_public_cards;

-- Keep owner write/read access. This replaces the broad FOR ALL policy with
-- operation-specific policies so future changes are easier to reason about.
drop policy if exists "Vela public cards are written by owner" on public.vela_public_cards;

create policy "Vela public cards are readable by owner"
  on public.vela_public_cards
  for select
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

create policy "Vela public cards are insertable by owner"
  on public.vela_public_cards
  for insert
  to authenticated
  with check ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

create policy "Vela public cards are updatable by owner"
  on public.vela_public_cards
  for update
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = owner_id)
  with check ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

create policy "Vela public cards are deletable by owner"
  on public.vela_public_cards
  for delete
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = owner_id);

-- Direct support-table reads remain closed to clients. The app reads replies
-- through /api/support, which verifies a Supabase access token before using the
-- server-only service role.

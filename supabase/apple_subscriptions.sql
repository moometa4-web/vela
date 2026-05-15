-- Vela Health Apple subscription verification.
-- Run after supabase/schema.sql.

alter table public.vela_subscriptions
  add column if not exists provider text not null default 'manual',
  add column if not exists apple_transaction_id text not null default '',
  add column if not exists apple_original_transaction_id text not null default '',
  add column if not exists apple_web_order_line_item_id text not null default '',
  add column if not exists raw_verification jsonb not null default '{}'::jsonb;

create index if not exists vela_subscriptions_provider_idx
  on public.vela_subscriptions (provider, updated_at desc);

create index if not exists vela_subscriptions_apple_original_tx_idx
  on public.vela_subscriptions (apple_original_transaction_id)
  where apple_original_transaction_id <> '';

create unique index if not exists vela_subscriptions_apple_transaction_unique
  on public.vela_subscriptions (apple_transaction_id)
  where apple_transaction_id <> '';

drop policy if exists "Vela subscriptions are readable by owner" on public.vela_subscriptions;
create policy "Vela subscriptions are readable by owner"
  on public.vela_subscriptions
  for select
  to authenticated
  using ((select auth.uid()) is not null and (select auth.uid()) = user_id);

-- No authenticated insert/update/delete policy is added on purpose.
-- Apple entitlements must be written only by server routes using the service-role key.

-- Additive migration for Milky /gacha/ PVP Arena (XuHuan-inspired 3v3 Async PVP)
-- Safe to run after gacha_security_and_v2.sql and gacha_v3_part3.sql

create table if not exists public.gacha_pvp_decks (
  anon_id text primary key,
  display_name text not null default '匿名应援团',
  rating integer not null default 1000 check (rating >= 100 and rating <= 9999),
  wins integer not null default 0 check (wins >= 0),
  losses integer not null default 0 check (losses >= 0),
  deck_card_ids text[] not null check (cardinality(deck_card_ids) = 3),
  deck_copies integer[] not null default '{1,1,1}',
  protocols text[] not null default '{}',
  total_cost integer not null check (total_cost >= 3 and total_cost <= 12),
  tendency text not null default 'balanced',
  updated_at timestamptz not null default now()
);

create index if not exists idx_gacha_pvp_decks_rating
  on public.gacha_pvp_decks (rating desc, updated_at desc);

alter table public.gacha_pvp_decks enable row level security;

drop policy if exists "pvp_decks_anon_read" on public.gacha_pvp_decks;
create policy "pvp_decks_anon_read"
  on public.gacha_pvp_decks
  for select
  to anon, authenticated
  using (true);

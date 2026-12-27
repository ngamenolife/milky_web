-- ============================================================
-- Milky Gacha v2 安全加固与全表 RLS 迁移脚本
-- 适用环境：Supabase PostgreSQL (免费版)
-- ============================================================

-- 0. 若 custom_vups 尚不存在则兜底建表；已存在则平滑追加字段
create table if not exists public.custom_vups (
  uid text primary key,
  name text not null,
  face text not null default '',
  fans bigint not null default 0,
  room bigint not null default 0,
  guard int not null default 0,
  sign text not null default '',
  rarity text not null default 'N'
);

-- 1. 加固 custom_vups：新增 status / created_at / updated_at / submitted_ip_hash / room / guard
alter table public.custom_vups
  add column if not exists room bigint not null default 0,
  add column if not exists guard int not null default 0,
  add column if not exists status text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists submitted_ip_hash text not null default '';

-- 历史已存在的卡片默认视为已审核通过，避免上线瞬间丢失老自定义卡
update public.custom_vups
set status = 'approved'
where status is null;

alter table public.custom_vups
  alter column status set default 'pending',
  alter column status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'custom_vups_status_check'
  ) then
    alter table public.custom_vups
      add constraint custom_vups_status_check
      check (status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

create index if not exists idx_custom_vups_status_created
  on public.custom_vups (status, created_at desc);

alter table public.custom_vups enable row level security;
revoke all on public.custom_vups from anon, authenticated;
grant select on public.custom_vups to anon, authenticated;
grant all on public.custom_vups to service_role;

drop policy if exists "public_read_custom_vups" on public.custom_vups;
drop policy if exists "anon_read_approved_custom_vups" on public.custom_vups;
create policy "anon_read_approved_custom_vups"
  on public.custom_vups for select
  to anon, authenticated
  using (status = 'approved');

-- 2. 限流日志表 add_vup_log（对 anon/authenticated 完全不可见）
create table if not exists public.add_vup_log (
  id bigint generated always as identity primary key,
  ip_hash text not null,
  uid text not null default '',
  result text not null default 'attempt',
  created_at timestamptz not null default now()
);

create index if not exists idx_add_vup_log_ip_time
  on public.add_vup_log (ip_hash, created_at desc);
create index if not exists idx_add_vup_log_time
  on public.add_vup_log (created_at desc);

alter table public.add_vup_log enable row level security;
revoke all on public.add_vup_log from anon, authenticated;
grant all on public.add_vup_log to service_role;

-- 3. 24 小时 UID 抓取缓存表（避免重复打 B 站接口）
create table if not exists public.vup_fetch_cache (
  uid text primary key,
  payload jsonb not null,
  fetched_at timestamptz not null default now()
);

alter table public.vup_fetch_cache enable row level security;
revoke all on public.vup_fetch_cache from anon, authenticated;
grant all on public.vup_fetch_cache to service_role;

-- 4. 系统状态标记表（用于 B 站 412/-352/-412 风控熔断暂停 1 小时）
create table if not exists public.system_flags (
  key text primary key,
  value jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.system_flags enable row level security;
revoke all on public.system_flags from anon, authenticated;
grant all on public.system_flags to service_role;

-- 5. 第 1~3 部分预留表（全部锁死 RLS，写入只允许通过 service_role Edge Function）

-- 5.1 玩家云端进度存档（第 1 部分）
create table if not exists public.gacha_player_saves (
  anon_id text primary key,
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.gacha_player_saves enable row level security;
revoke all on public.gacha_player_saves from anon, authenticated;
grant all on public.gacha_player_saves to service_role;

-- 5.2 送卡兑换码与领取记录（第 3 部分）
create table if not exists public.gacha_gift_codes (
  code text primary key,
  card_id text not null,
  creator_anon_id text not null,
  max_claims int not null default 1 check (max_claims > 0 and max_claims <= 20),
  claim_count int not null default 0 check (claim_count >= 0),
  created_at timestamptz not null default now()
);

alter table public.gacha_gift_codes enable row level security;
revoke all on public.gacha_gift_codes from anon, authenticated;
grant all on public.gacha_gift_codes to service_role;

create table if not exists public.gacha_gift_claims (
  id bigint generated always as identity primary key,
  code text not null references public.gacha_gift_codes(code) on delete cascade,
  claimer_anon_id text not null,
  claimed_at timestamptz not null default now()
);

create index if not exists idx_gacha_gift_claims_claimer_time
  on public.gacha_gift_claims (claimer_anon_id, claimed_at desc);

alter table public.gacha_gift_claims enable row level security;
revoke all on public.gacha_gift_claims from anon, authenticated;
grant all on public.gacha_gift_claims to service_role;

-- 5.3 全站单卡被抽次数统计（第 3 部分 VUP 专属页展示，anon 仅只读）
create table if not exists public.gacha_card_stats (
  uid text primary key,
  draw_count bigint not null default 0 check (draw_count >= 0),
  updated_at timestamptz not null default now()
);

alter table public.gacha_card_stats enable row level security;
revoke all on public.gacha_card_stats from anon, authenticated;
grant select on public.gacha_card_stats to anon, authenticated;
grant all on public.gacha_card_stats to service_role;

drop policy if exists "anon_read_card_stats" on public.gacha_card_stats;
create policy "anon_read_card_stats"
  on public.gacha_card_stats for select
  to anon, authenticated
  using (true);

-- 6. 服务器时间 RPC（第 1 部分防修改本地系统时间刷包/货架）
create or replace function public.get_server_time()
returns timestamptz
language sql
stable
as $$
  select now();
$$;

grant execute on function public.get_server_time() to anon, authenticated;

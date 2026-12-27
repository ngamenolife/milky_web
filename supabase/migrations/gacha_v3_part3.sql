-- ============================================================
-- Milky Gacha v2 第 3 部分追加迁移脚本（无破坏性，安全幂等）
-- 依赖：已执行 supabase/migrations/gacha_security_and_v2.sql
-- ============================================================

-- 1. 送卡码与领取记录查询索引优化
create index if not exists idx_gacha_gift_codes_creator_time
  on public.gacha_gift_codes (creator_anon_id, created_at desc);

create index if not exists idx_gacha_gift_claims_code_claimer
  on public.gacha_gift_claims (code, claimer_anon_id);

-- 2. 原子批量累加单卡全站被抽次数 RPC（仅允许 service_role 调用）
create or replace function public.increment_card_stats(p_uids text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid text;
begin
  if p_uids is null or array_length(p_uids, 1) is null then
    return;
  end if;

  foreach v_uid in array p_uids loop
    if v_uid ~ '^[0-9]{1,20}$' then
      insert into public.gacha_card_stats (uid, draw_count, updated_at)
      values (v_uid, 1, now())
      on conflict (uid) do update
        set draw_count = public.gacha_card_stats.draw_count + 1,
            updated_at = now();
    end if;
  end loop;
end;
$$;

revoke all on function public.increment_card_stats(text[]) from public, anon, authenticated;
grant execute on function public.increment_card_stats(text[]) to service_role;

-- 3. 原子领取送卡码 RPC（校验存在性、防自领、防重复领、24h 限领 3 张、行级锁防超发）
create or replace function public.claim_gift_code(
  p_code text,
  p_claimer_anon_id text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.gacha_gift_codes%rowtype;
  v_today_count int;
  v_already boolean;
begin
  select *
    into v_row
    from public.gacha_gift_codes
   where code = p_code
   for update;

  if not found then
    return jsonb_build_object('ok', false, 'error', '送卡码不存在或已失效');
  end if;

  if v_row.creator_anon_id = p_claimer_anon_id then
    return jsonb_build_object('ok', false, 'error', '不能领取自己生成的送卡码哦');
  end if;

  if v_row.claim_count >= v_row.max_claims then
    return jsonb_build_object('ok', false, 'error', '该送卡码已被领完啦');
  end if;

  select exists(
    select 1
      from public.gacha_gift_claims
     where code = p_code
       and claimer_anon_id = p_claimer_anon_id
  ) into v_already;

  if v_already then
    return jsonb_build_object('ok', false, 'error', '你已经领取过这张送卡码了');
  end if;

  select count(*)
    into v_today_count
    from public.gacha_gift_claims
   where claimer_anon_id = p_claimer_anon_id
     and claimed_at >= now() - interval '24 hours';

  if v_today_count >= 3 then
    return jsonb_build_object(
      'ok', false,
      'error', '今日领卡次数已达上限（24小时内最多领取 3 张）',
      'todayClaimed', v_today_count
    );
  end if;

  update public.gacha_gift_codes
     set claim_count = claim_count + 1
   where code = p_code;

  insert into public.gacha_gift_claims (code, claimer_anon_id)
  values (p_code, p_claimer_anon_id);

  return jsonb_build_object(
    'ok', true,
    'cardId', v_row.card_id,
    'remaining', greatest(0, v_row.max_claims - v_row.claim_count - 1),
    'todayClaimed', v_today_count + 1
  );
end;
$$;

revoke all on function public.claim_gift_code(text, text) from public, anon, authenticated;
grant execute on function public.claim_gift_code(text, text) to service_role;

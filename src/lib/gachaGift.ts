import { HAS_SUPABASE_CONFIG, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabaseEnv";

export const GIFT_DAILY_CLAIM_LIMIT = 3;
export const GIFT_CODE_RE = /^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/;

/** 规范化用户粘贴的 25 位送卡码（自动大写、补齐连字符） */
export function normalizeGiftCode(raw: string): string {
  const alnum = String(raw || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (alnum.length !== 25) return String(raw || "").trim().toUpperCase();
  return [
    alnum.slice(0, 5),
    alnum.slice(5, 10),
    alnum.slice(10, 15),
    alnum.slice(15, 20),
    alnum.slice(20, 25),
  ].join("-");
}

export function isValidGiftCode(code: string): boolean {
  return GIFT_CODE_RE.test(normalizeGiftCode(code));
}

/** 从 URL、扫码结果或任意文案中提取 25 位送卡码 */
export function extractGiftCodeFromText(raw: string): string | null {
  const text = String(raw || "").trim();
  if (!text) return null;

  // 1. 尝试解析 ?gift=... 参数
  try {
    if (/^https?:\/\//i.test(text)) {
      const u = new URL(text);
      const q = u.searchParams.get("gift");
      if (q) {
        const norm = normalizeGiftCode(q);
        if (GIFT_CODE_RE.test(norm)) return norm;
      }
    }
  } catch {}

  // 2. 正则匹配带连字符格式
  const hyphenMatch = text.toUpperCase().match(/[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}/);
  if (hyphenMatch) return hyphenMatch[0];

  // 3. 尝试纯 25 位字符
  const norm = normalizeGiftCode(text);
  if (GIFT_CODE_RE.test(norm)) return norm;

  return null;
}

export function countRecentClaims24h(timestamps: number[], nowMs = Date.now()): number {
  const cutoff = nowMs - 24 * 60 * 60 * 1000;
  return timestamps.filter((t) => typeof t === "number" && t >= cutoff).length;
}

export interface CreateGiftResponse {
  ok: boolean;
  code?: string;
  cardId?: string;
  maxClaims?: number;
  error?: string;
}

export interface PreviewGiftResponse {
  ok: boolean;
  code?: string;
  cardId?: string;
  maxClaims?: number;
  claimCount?: number;
  remaining?: number;
  todayClaimed?: number;
  alreadyClaimed?: boolean;
  isOwnCode?: boolean;
  error?: string;
}

export interface ClaimGiftResponse {
  ok: boolean;
  cardId?: string;
  remaining?: number;
  todayClaimed?: number;
  error?: string;
}

export async function createGiftCodeApi(
  anonId: string,
  cardId: string,
  maxClaims = 5
): Promise<CreateGiftResponse> {
  if (!HAS_SUPABASE_CONFIG) {
    return { ok: false, error: "当前为离线静态模式，暂无法生成云端送卡码" };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/gift-card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", anonId, cardId, maxClaims }),
      signal: AbortSignal.timeout(7000),
    });
    return (await res.json().catch(() => ({ ok: false, error: "响应解析失败" }))) as CreateGiftResponse;
  } catch {
    return { ok: false, error: "网络异常，请稍后再试" };
  }
}

export async function previewGiftCodeApi(
  code: string,
  claimerAnonId?: string
): Promise<PreviewGiftResponse> {
  const normalized = normalizeGiftCode(code);
  if (!GIFT_CODE_RE.test(normalized)) {
    return { ok: false, error: "送卡码格式不正确（应为 25 位字母数字）" };
  }
  if (!HAS_SUPABASE_CONFIG) {
    return { ok: false, error: "当前为离线静态模式，暂无法校验云端送卡码" };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/gift-card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "preview", code: normalized, claimerAnonId }),
      signal: AbortSignal.timeout(7000),
    });
    return (await res.json().catch(() => ({ ok: false, error: "响应解析失败" }))) as PreviewGiftResponse;
  } catch {
    return { ok: false, error: "网络异常，请稍后再试" };
  }
}

export async function claimGiftCodeApi(
  code: string,
  claimerAnonId: string
): Promise<ClaimGiftResponse> {
  const normalized = normalizeGiftCode(code);
  if (!GIFT_CODE_RE.test(normalized)) {
    return { ok: false, error: "送卡码格式不正确" };
  }
  if (!HAS_SUPABASE_CONFIG) {
    return { ok: false, error: "当前为离线静态模式，暂无法领取云端送卡码" };
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/gift-card`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "claim", code: normalized, claimerAnonId }),
      signal: AbortSignal.timeout(7000),
    });
    return (await res.json().catch(() => ({ ok: false, error: "响应解析失败" }))) as ClaimGiftResponse;
  } catch {
    return { ok: false, error: "网络异常，请稍后再试" };
  }
}

export interface LiveStatusResult {
  room: number;
  live: boolean;
  title?: string;
  online?: number;
}

const liveCache = new Map<number, { data: LiveStatusResult; at: number }>();

export async function fetchBiliLiveStatus(room: number): Promise<LiveStatusResult> {
  if (!room || room <= 0 || !HAS_SUPABASE_CONFIG) {
    return { room, live: false };
  }
  const hit = liveCache.get(room);
  if (hit && Date.now() - hit.at < 5 * 60_000) {
    return hit.data;
  }
  try {
    const res = await fetch(
      `${SUPABASE_URL}/functions/v1/bili-live-check?room=${encodeURIComponent(String(room))}`,
      { signal: AbortSignal.timeout(4500) }
    );
    if (!res.ok) return { room, live: false };
    const d = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      live?: boolean;
      title?: string;
      online?: number;
    };
    const out: LiveStatusResult = {
      room,
      live: Boolean(d.ok && d.live),
      title: d.title,
      online: d.online,
    };
    liveCache.set(room, { data: out, at: Date.now() });
    return out;
  } catch {
    return { room, live: false };
  }
}

/** 构造通过 Edge Function 代理的 CORS 安全头像 URL（仅用于 Canvas 导出） */
export function buildCorsSafeFaceUrl(rawFaceUrl: string): string | null {
  if (!HAS_SUPABASE_CONFIG || !rawFaceUrl) return null;
  return `${SUPABASE_URL}/functions/v1/bili-live-check?action=face&url=${encodeURIComponent(rawFaceUrl)}`;
}

/** 抽卡结算时轻量上报全站单卡被抽次数增量（静默失败不阻塞主流程） */
export function reportCardDrawsToCloud(uids: string[]): void {
  if (!HAS_SUPABASE_CONFIG || uids.length === 0) return;
  const cleanUids = uids.filter((u) => /^\d{1,20}$/.test(u)).slice(0, 20);
  if (cleanUids.length === 0) return;
  fetch(`${SUPABASE_URL}/functions/v1/card-stats`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ uids: cleanUids }),
    signal: AbortSignal.timeout(5000),
  }).catch(() => {});
}

/** 读取单张 VUP 在 gacha_card_stats 表中的全站被抽次数（anon 只读） */
export async function fetchGlobalCardDrawCount(uid: string): Promise<number | null> {
  if (!HAS_SUPABASE_CONFIG || !/^\d{1,20}$/.test(uid)) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/gacha_card_stats?select=draw_count&uid=eq.${encodeURIComponent(uid)}&limit=1`,
      {
        headers: {
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) return null;
    const rows = (await res.json()) as Array<{ draw_count?: number }>;
    const hit = rows.at(0);
    return typeof hit?.draw_count === "number" ? hit.draw_count : 0;
  } catch {
    return null;
  }
}

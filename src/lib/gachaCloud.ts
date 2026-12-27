import { HAS_SUPABASE_CONFIG, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabaseEnv";
import type { ValidatedGachaSave } from "@/lib/gachaSafety";

const ANON_ID_KEY = "milky_gacha_anon_id_v1";

export function getOrCreateAnonId(): string {
  if (typeof window === "undefined") return "";
  try {
    const existing = localStorage.getItem(ANON_ID_KEY);
    if (existing && /^[0-9a-f-]{36}$/i.test(existing)) {
      return existing;
    }
    const next =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-000000000000`.slice(
            0,
            36
          );
    localStorage.setItem(ANON_ID_KEY, next);
    return next;
  } catch {
    return "";
  }
}

/** 校准服务器时间，返回 serverNow - Date.now() 偏移量（失败时静默返回 0） */
export async function fetchServerTimeOffsetMs(): Promise<{
  offsetMs: number;
  synced: boolean;
}> {
  if (!HAS_SUPABASE_CONFIG) return { offsetMs: 0, synced: false };
  try {
    const t0 = Date.now();
    const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/get_server_time`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_ANON_KEY,
        Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        "Content-Type": "application/json",
      },
      body: "{}",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return { offsetMs: 0, synced: false };
    const text = (await res.json()) as string;
    const serverMs = Date.parse(text);
    const t1 = Date.now();
    if (Number.isNaN(serverMs)) return { offsetMs: 0, synced: false };
    const rttMid = (t0 + t1) / 2;
    return { offsetMs: Math.round(serverMs - rttMid), synced: true };
  } catch {
    return { offsetMs: 0, synced: false };
  }
}

export async function syncSaveToCloud(
  anonId: string,
  save: ValidatedGachaSave
): Promise<boolean> {
  if (!HAS_SUPABASE_CONFIG || !anonId) return false;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/sync-save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "save", anonId, payload: save }),
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return false;
    const d = (await res.json().catch(() => ({}))) as { ok?: boolean };
    return d.ok === true;
  } catch {
    return false;
  }
}

export async function loadSaveFromCloud(
  anonId: string
): Promise<unknown | null> {
  if (!HAS_SUPABASE_CONFIG || !anonId) return null;
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/sync-save`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "load", anonId }),
      signal: AbortSignal.timeout(5500),
    });
    if (!res.ok) return null;
    const d = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      found?: boolean;
      payload?: unknown;
    };
    return d.ok && d.found ? d.payload ?? null : null;
  } catch {
    return null;
  }
}

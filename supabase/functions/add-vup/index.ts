// Supabase Edge Function: add-vup (Deno)
// 需在 Supabase Secrets 配置：
// - TURNSTILE_SECRET_KEY (必填，Cloudflare Turnstile Secret)
// - IP_HASH_SALT (建议配置，随机字符串)
// - BILIBILI_COOKIE (可选，降低 B 站风控概率)
// 注意：Enforce JWT Verification 保持关闭，鉴权由 Turnstile + IP 限流承担。

type Rarity = "LR" | "UR" | "SSR" | "SR" | "R" | "N";

interface VupPayload {
  uid: string;
  name: string;
  face: string;
  fans: number;
  room: number;
  guard: number;
  sign: string;
  rarity: Rarity;
}

interface ExistingVupRow extends VupPayload {
  status: "pending" | "approved" | "rejected";
}

interface FlagRow {
  value?: { until?: string };
}

interface CacheRow {
  payload?: VupPayload;
  fetched_at?: string;
}

const ALLOWED_ORIGINS = new Set([
  "https://milkyvtuber.space",
  "https://www.milkyvtuber.space",
  "https://stats.milkyvtuber.space",
  "https://ngamenolife.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

const IP_DAILY_LIMIT = 3;
const GLOBAL_DAILY_LIMIT = 200;
const MIN_FANS = 1000;
const COOLDOWN_MS = 60 * 60 * 1000; // 1 小时
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 小时
const BILI_TIMEOUT_MS = 7000;

const FACE_FALLBACK = "https://i0.hdslb.com/bfs/face/member/noface.jpg";
const ALLOWED_FACE_RE = /^https:\/\/i[012]\.hdslb\.com\//i;
const BAD_WORDS = [
  "代充",
  "菠菜",
  "博彩",
  "赌博",
  "色情",
  "裸聊",
  "私服",
  "办证",
  "发票",
  "兼职刷单",
];

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://milkyvtuber.space";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  };
}

function jsonRes(req: Request, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
    },
  });
}

function getRarity(fans: number): Rarity {
  if (fans >= 1_000_000) return "LR";
  if (fans >= 500_000) return "UR";
  if (fans >= 200_000) return "SSR";
  if (fans >= 50_000) return "SR";
  if (fans >= 10_000) return "R";
  return "N";
}

function cleanText(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function hasBadWord(text: string): boolean {
  const lower = text.toLowerCase();
  return BAD_WORDS.some((word) => lower.includes(word));
}

function sanitizeFace(raw: unknown): string {
  const normalized = String(raw ?? "").trim().replace(/^http:\/\//i, "https://");
  return ALLOWED_FACE_RE.test(normalized) ? normalized : FACE_FALLBACK;
}

function extractUid(input: string): string {
  const s = input.trim();
  if (/^\d{1,16}$/.test(s)) return s;
  const match = s.match(/space\.bilibili\.com\/(\d+)/i);
  return match?.at(1) ?? "";
}

async function sha256Hex(str: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function parseTotalFromContentRange(header: string | null): number {
  if (!header) return 0;
  const totalPart = header.split("/").at(1) ?? "0";
  const n = Number(totalPart);
  return Number.isFinite(n) ? n : 0;
}

async function sbRest(path: string, init: RequestInit = {}): Promise<Response> {
  const sbUrl = (Deno.env.get("SUPABASE_URL") ?? "").trim().replace(/\/$/, "");
  const sbKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (!sbUrl || !sbKey) {
    throw new Error("Supabase service credentials missing");
  }
  return fetch(`${sbUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: sbKey,
      Authorization: `Bearer ${sbKey}`,
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
}

async function verifyTurnstile(token: string, ip: string): Promise<boolean> {
  const secret = (Deno.env.get("TURNSTILE_SECRET_KEY") ?? "").trim();
  if (!secret || !token || token.length > 2048) return false;
  const form = new URLSearchParams({ secret, response: token });
  if (ip && ip !== "unknown") form.set("remoteip", ip);
  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      body: form,
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return false;
    const data = (await res.json().catch(() => ({}))) as { success?: boolean };
    return data.success === true;
  } catch {
    return false;
  }
}

async function triggerBiliCooldown(): Promise<void> {
  const until = new Date(Date.now() + COOLDOWN_MS).toISOString();
  await sbRest("system_flags?on_conflict=key", {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify({
      key: "bili_cooldown_until",
      value: { until },
      updated_at: new Date().toISOString(),
    }),
  });
}

async function checkBiliCooldown(): Promise<string | null> {
  const res = await sbRest("system_flags?select=value&key=eq.bili_cooldown_until&limit=1");
  if (!res.ok) return null;
  const rows = (await res.json().catch(() => [])) as FlagRow[];
  const until = rows.at(0)?.value?.until;
  if (until && new Date(until).getTime() > Date.now()) {
    return until;
  }
  return null;
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonRes(req, { ok: false, error: "Method Not Allowed" }, 405);
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      query?: unknown;
      turnstileToken?: unknown;
    };
    const rawQuery = cleanText(body.query, 120);
    const turnstileToken = String(body.turnstileToken ?? "").trim();

    if (!rawQuery) {
      return jsonRes(req, { ok: false, error: "请输入 B 站 UID、空间链接或昵称" }, 400);
    }

    // 1. 提取客户端 IP 并强制校验 Cloudflare Turnstile
    const rawForwarded =
      req.headers.get("cf-connecting-ip") ||
      req.headers.get("x-forwarded-for") ||
      "unknown";
    const ip = rawForwarded.split(",").at(0)?.trim() || "unknown";

    const humanOk = await verifyTurnstile(turnstileToken, ip);
    if (!humanOk) {
      return jsonRes(req, { ok: false, error: "人机验证未通过，请刷新验证后重试" }, 403);
    }

    // 2. IP 哈希限流（单 IP 每日 3 次 / 全站每日 200 次）
    const salt = (Deno.env.get("IP_HASH_SALT") ?? "milky-gacha-default-salt").trim();
    const ipHash = await sha256Hex(`${salt}:${ip}`);
    const since24h = new Date(Date.now() - CACHE_TTL_MS).toISOString();

    const [ipRes, globalRes] = await Promise.all([
      sbRest(
        `add_vup_log?select=id&ip_hash=eq.${ipHash}&created_at=gte.${encodeURIComponent(since24h)}`,
        { headers: { Prefer: "count=exact", Range: "0-0" } }
      ),
      sbRest(
        `add_vup_log?select=id&created_at=gte.${encodeURIComponent(since24h)}`,
        { headers: { Prefer: "count=exact", Range: "0-0" } }
      ),
    ]);

    const ipCount = parseTotalFromContentRange(ipRes.headers.get("content-range"));
    const globalCount = parseTotalFromContentRange(globalRes.headers.get("content-range"));

    if (ipCount >= IP_DAILY_LIMIT) {
      return jsonRes(
        req,
        { ok: false, error: `今日收录次数已达上限（每 IP 每天限 ${IP_DAILY_LIMIT} 次），明天再来吧` },
        429
      );
    }
    if (globalCount >= GLOBAL_DAILY_LIMIT) {
      return jsonRes(
        req,
        { ok: false, error: `今日全站收录名额已满（每日上限 ${GLOBAL_DAILY_LIMIT} 次），请明天再试` },
        429
      );
    }

    // 3. 检查 B 站风控熔断状态（避免重试风暴）
    const cooldownUntil = await checkBiliCooldown();
    if (cooldownUntil) {
      return jsonRes(
        req,
        { ok: false, error: "B 站接口正在风控冷却中（暂停 1 小时），请稍后再试" },
        503
      );
    }

    // 4. 在打任何外部 B 站接口前先记入限流日志，防止刷爆搜索接口额度
    let uid = extractUid(rawQuery);
    await sbRest("add_vup_log", {
      method: "POST",
      headers: { Prefer: "return=minimal" },
      body: JSON.stringify({
        ip_hash: ipHash,
        uid: uid || rawQuery.slice(0, 32),
        result: "attempt",
      }),
    });

    // 5. 解析 UID（支持 UID / 空间链接 / 按昵称搜索）
    const cookie = (Deno.env.get("BILIBILI_COOKIE") ?? "").trim();
    const biliHeaders: Record<string, string> = {
      "User-Agent": UA,
      Referer: "https://space.bilibili.com/",
    };
    if (cookie) biliHeaders.Cookie = cookie;

    if (!uid) {
      const searchRes = await fetch(
        `https://api.bilibili.com/x/web-interface/search/type?search_type=bili_user&keyword=${encodeURIComponent(rawQuery)}`,
        {
          headers: { ...biliHeaders, Referer: "https://search.bilibili.com/" },
          signal: AbortSignal.timeout(BILI_TIMEOUT_MS),
        }
      );
      if (searchRes.status === 412) {
        await triggerBiliCooldown();
        return jsonRes(
          req,
          { ok: false, error: "B 站搜索接口触发风控保护，请直接输入 B 站 UID 或 1 小时后再试" },
          503
        );
      }
      const searchJson = (searchRes.ok ? await searchRes.json().catch(() => ({})) : {}) as {
        code?: number;
        data?: { result?: Array<{ mid?: number }> };
      };
      if (searchJson.code === -412 || searchJson.code === -352) {
        await triggerBiliCooldown();
        return jsonRes(
          req,
          { ok: false, error: "B 站接口触发风控保护，收录已暂停 1 小时，请稍后再试" },
          503
        );
      }
      const firstMid = searchJson.data?.result?.at(0)?.mid;
      if (firstMid) uid = String(firstMid);
    }

    if (!uid) {
      return jsonRes(
        req,
        { ok: false, error: "未搜索到对应用户，请直接输入该 VUP 的 B 站 UID 或主页链接" },
        404
      );
    }

    // 6. 检查 custom_vups 是否已存在
    const existRes = await sbRest(
      `custom_vups?select=uid,name,face,fans,room,guard,sign,rarity,status&uid=eq.${encodeURIComponent(uid)}&limit=1`
    );
    const existRows = (existRes.ok ? await existRes.json().catch(() => []) : []) as ExistingVupRow[];
    const existing = existRows.at(0);
    if (existing) {
      if (existing.status === "rejected") {
        return jsonRes(req, { ok: false, error: "该账号此前未通过收录审核，暂不支持再次提交" }, 400);
      }
      return jsonRes(req, {
        ok: true,
        alreadyExists: true,
        pending: existing.status === "pending",
        status: existing.status,
        message:
          existing.status === "approved"
            ? "该 VUP 已在全站卡池中，无需重复收录（未扣除积分）"
            : "该 VUP 已在管理员审核队列中，请耐心等待审核通过（未扣除积分）",
        card: {
          id: `vup-${existing.uid}`,
          uid: existing.uid,
          name: existing.name,
          face: sanitizeFace(existing.face),
          fans: Number(existing.fans || 0),
          room: Number(existing.room || 0),
          guard: Number(existing.guard || 0),
          sign: cleanText(existing.sign, 80),
          rarity: existing.rarity,
        },
      });
    }

    // 7. 检查 24 小时 UID 抓取缓存，避免重复请求 B 站
    let vup: VupPayload | null = null;
    const cacheRes = await sbRest(
      `vup_fetch_cache?select=payload,fetched_at&uid=eq.${encodeURIComponent(uid)}&limit=1`
    );
    const cacheRows = (cacheRes.ok ? await cacheRes.json().catch(() => []) : []) as CacheRow[];
    const cached = cacheRows.at(0);
    if (
      cached?.payload &&
      cached.fetched_at &&
      Date.now() - new Date(cached.fetched_at).getTime() < CACHE_TTL_MS
    ) {
      vup = cached.payload;
    } else {
      const cardRes = await fetch(`https://api.bilibili.com/x/web-interface/card?mid=${uid}`, {
        headers: biliHeaders,
        signal: AbortSignal.timeout(BILI_TIMEOUT_MS),
      });
      if (cardRes.status === 412) {
        await triggerBiliCooldown();
        return jsonRes(
          req,
          { ok: false, error: "B 站接口触发风控保护（412），已暂停收录 1 小时" },
          503
        );
      }
      const cardJson = (await cardRes.json().catch(() => ({}))) as {
        code?: number;
        data?: {
          follower?: number;
          card?: { name?: string; face?: string; fans?: number; sign?: string };
        };
      };
      if (cardJson.code === -412 || cardJson.code === -352) {
        await triggerBiliCooldown();
        return jsonRes(
          req,
          { ok: false, error: "B 站接口触发风控保护，已暂停收录 1 小时" },
          503
        );
      }
      const info = cardJson.data?.card;
      if (cardJson.code !== 0 || !info?.name) {
        return jsonRes(req, { ok: false, error: `未找到 UID ${uid} 对应的 B 站用户` }, 404);
      }

      const fans = Math.max(0, Math.floor(Number(cardJson.data?.follower ?? info.fans ?? 0)));
      vup = {
        uid,
        name: cleanText(info.name, 30),
        face: sanitizeFace(info.face),
        fans,
        room: 0,
        guard: 0,
        sign: cleanText(info.sign, 80),
        rarity: getRarity(fans),
      };

      await sbRest("vup_fetch_cache?on_conflict=uid", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          uid,
          payload: vup,
          fetched_at: new Date().toISOString(),
        }),
      });
    }

    // 8. 准入门槛与内容安全校验
    if (vup.fans < MIN_FANS) {
      return jsonRes(
        req,
        { ok: false, error: `粉丝数不足 ${MIN_FANS}（当前 ${vup.fans}），暂不符合收录门槛` },
        400
      );
    }
    if (!vup.name || hasBadWord(vup.name) || hasBadWord(vup.sign)) {
      return jsonRes(req, { ok: false, error: "该账号信息触发安全词过滤，无法自动收录" }, 400);
    }

    // 9. 以 pending 状态写入 custom_vups，等待管理员审核通过后进入全站卡池
    const insertRes = await sbRest("custom_vups?on_conflict=uid", {
      method: "POST",
      headers: { Prefer: "resolution=ignore-duplicates,return=minimal" },
      body: JSON.stringify({
        ...vup,
        status: "pending",
        submitted_ip_hash: ipHash,
        updated_at: new Date().toISOString(),
      }),
    });
    if (!insertRes.ok) {
      const errText = await insertRes.text().catch(() => "");
      throw new Error(errText.slice(0, 160) || `HTTP ${insertRes.status}`);
    }

    return jsonRes(req, {
      ok: true,
      pending: true,
      status: "pending",
      message: "已提交至管理员审核队列！审核通过后将自动加入全站卡池（当前仅供预览，未扣除积分）。",
      card: { id: `vup-${vup.uid}`, ...vup },
    });
  } catch (err) {
    return jsonRes(
      req,
      { ok: false, error: "收录服务暂时不可用，请稍后再试：" + String(err).slice(0, 80) },
      500
    );
  }
});

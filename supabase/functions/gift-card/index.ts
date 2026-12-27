// Supabase Edge Function: gift-card (Deno)
// 支持 action: "create" | "preview" | "claim"
// 依赖表：gacha_gift_codes / gacha_gift_claims（可选原子 RPC claim_gift_code）
// 注意：Enforce JWT Verification 保持关闭。

const ALLOWED_ORIGINS = new Set([
  "https://milkyvtuber.space",
  "https://www.milkyvtuber.space",
  "https://stats.milkyvtuber.space",
  "https://ngamenolife.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const CARD_ID_RE = /^[a-z0-9_-]{3,64}$/i;
const GIFT_CODE_RE = /^[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}-[A-Z0-9]{5}$/;
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CREATOR_DAILY_LIMIT = 20;
const CLAIMER_DAILY_LIMIT = 3;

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

function normalizeCode(raw: unknown): string {
  const alnum = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (alnum.length !== 25) return String(raw ?? "").trim().toUpperCase();
  return [
    alnum.slice(0, 5),
    alnum.slice(5, 10),
    alnum.slice(10, 15),
    alnum.slice(15, 20),
    alnum.slice(20, 25),
  ].join("-");
}

function generateGiftCode(): string {
  const bytes = new Uint8Array(25);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < 25; i++) {
    if (i > 0 && i % 5 === 0) out += "-";
    out += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  }
  return out;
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
      action?: string;
      anonId?: string;
      claimerAnonId?: string;
      cardId?: string;
      maxClaims?: number;
      code?: string;
    };

    const action = body.action || "";

    // === 1. 生成送卡码 ===
    if (action === "create") {
      const anonId = String(body.anonId ?? "").trim();
      const cardId = String(body.cardId ?? "").trim();
      const maxClaims = Math.max(1, Math.min(20, Math.floor(Number(body.maxClaims || 5))));

      if (!UUID_RE.test(anonId)) {
        return jsonRes(req, { ok: false, error: "无效的玩家匿名 ID" }, 400);
      }
      if (!CARD_ID_RE.test(cardId)) {
        return jsonRes(req, { ok: false, error: "无效的卡片 ID" }, 400);
      }

      // 防止单玩家 24h 内刷爆送卡码表
      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const countRes = await sbRest(
        `gacha_gift_codes?select=code&creator_anon_id=eq.${encodeURIComponent(anonId)}&created_at=gte.${encodeURIComponent(since24h)}&limit=${CREATOR_DAILY_LIMIT + 1}`
      );
      if (countRes.ok) {
        const recent = (await countRes.json()) as unknown[];
        if (recent.length >= CREATOR_DAILY_LIMIT) {
          return jsonRes(
            req,
            { ok: false, error: `24 小时内最多生成 ${CREATOR_DAILY_LIMIT} 个送卡码，请明天再来` },
            429
          );
        }
      }

      const code = generateGiftCode();
      const insertRes = await sbRest("gacha_gift_codes", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({
          code,
          card_id: cardId,
          creator_anon_id: anonId,
          max_claims: maxClaims,
          claim_count: 0,
        }),
      });
      if (!insertRes.ok) {
        throw new Error(`Insert failed: HTTP ${insertRes.status}`);
      }

      return jsonRes(req, { ok: true, code, cardId, maxClaims });
    }

    // === 2. 预览送卡码 ===
    if (action === "preview") {
      const code = normalizeCode(body.code);
      const claimerAnonId = String(body.claimerAnonId ?? "").trim();
      if (!GIFT_CODE_RE.test(code)) {
        return jsonRes(req, { ok: false, error: "送卡码格式不正确" }, 400);
      }

      const res = await sbRest(
        `gacha_gift_codes?select=code,card_id,creator_anon_id,max_claims,claim_count,created_at&code=eq.${encodeURIComponent(code)}&limit=1`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as Array<{
        code: string;
        card_id: string;
        creator_anon_id: string;
        max_claims: number;
        claim_count: number;
      }>;
      const hit = rows.at(0);
      if (!hit) {
        return jsonRes(req, { ok: false, error: "送卡码不存在或已失效" }, 404);
      }

      let todayClaimed = 0;
      let alreadyClaimed = false;
      if (UUID_RE.test(claimerAnonId)) {
        const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
        const [dailyRes, dupRes] = await Promise.all([
          sbRest(
            `gacha_gift_claims?select=id&claimer_anon_id=eq.${encodeURIComponent(claimerAnonId)}&claimed_at=gte.${encodeURIComponent(since24h)}&limit=10`
          ),
          sbRest(
            `gacha_gift_claims?select=id&code=eq.${encodeURIComponent(code)}&claimer_anon_id=eq.${encodeURIComponent(claimerAnonId)}&limit=1`
          ),
        ]);
        if (dailyRes.ok) {
          const dRows = (await dailyRes.json()) as unknown[];
          todayClaimed = dRows.length;
        }
        if (dupRes.ok) {
          const cRows = (await dupRes.json()) as unknown[];
          alreadyClaimed = cRows.length > 0;
        }
      }

      return jsonRes(req, {
        ok: true,
        code: hit.code,
        cardId: hit.card_id,
        maxClaims: hit.max_claims,
        claimCount: hit.claim_count,
        remaining: Math.max(0, hit.max_claims - hit.claim_count),
        todayClaimed,
        alreadyClaimed,
        isOwnCode: Boolean(claimerAnonId && hit.creator_anon_id === claimerAnonId),
      });
    }

    // === 3. 领取送卡码（优先原子 RPC，兼容降级 REST） ===
    if (action === "claim") {
      const code = normalizeCode(body.code);
      const claimerAnonId = String(body.claimerAnonId ?? "").trim();
      if (!GIFT_CODE_RE.test(code)) {
        return jsonRes(req, { ok: false, error: "送卡码格式不正确" }, 400);
      }
      if (!UUID_RE.test(claimerAnonId)) {
        return jsonRes(req, { ok: false, error: "无效的玩家匿名 ID" }, 400);
      }

      const rpcRes = await sbRest("rpc/claim_gift_code", {
        method: "POST",
        body: JSON.stringify({ p_code: code, p_claimer_anon_id: claimerAnonId }),
      });

      if (rpcRes.ok) {
        const result = (await rpcRes.json()) as Record<string, unknown>;
        return jsonRes(req, result, result.ok ? 200 : 400);
      }

      // 若尚未执行 gacha_v3_part3.sql 中的 RPC，安全降级为 REST 校验逻辑
      const codeRes = await sbRest(
        `gacha_gift_codes?select=code,card_id,creator_anon_id,max_claims,claim_count&code=eq.${encodeURIComponent(code)}&limit=1`
      );
      if (!codeRes.ok) throw new Error(`HTTP ${codeRes.status}`);
      const rows = (await codeRes.json()) as Array<{
        code: string;
        card_id: string;
        creator_anon_id: string;
        max_claims: number;
        claim_count: number;
      }>;
      const hit = rows.at(0);
      if (!hit) return jsonRes(req, { ok: false, error: "送卡码不存在或已失效" }, 404);
      if (hit.creator_anon_id === claimerAnonId) {
        return jsonRes(req, { ok: false, error: "不能领取自己生成的送卡码哦" }, 400);
      }
      if (hit.claim_count >= hit.max_claims) {
        return jsonRes(req, { ok: false, error: "该送卡码已被领完啦" }, 400);
      }

      const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const [dailyRes, dupRes] = await Promise.all([
        sbRest(
          `gacha_gift_claims?select=id&claimer_anon_id=eq.${encodeURIComponent(claimerAnonId)}&claimed_at=gte.${encodeURIComponent(since24h)}&limit=10`
        ),
        sbRest(
          `gacha_gift_claims?select=id&code=eq.${encodeURIComponent(code)}&claimer_anon_id=eq.${encodeURIComponent(claimerAnonId)}&limit=1`
        ),
      ]);

      const todayCount = dailyRes.ok ? ((await dailyRes.json()) as unknown[]).length : 0;
      if (todayCount >= CLAIMER_DAILY_LIMIT) {
        return jsonRes(
          req,
          {
            ok: false,
            error: "今日领卡次数已达上限（24小时内最多领取 3 张）",
            todayClaimed: todayCount,
          },
          429
        );
      }
      const dupRows = dupRes.ok ? ((await dupRes.json()) as unknown[]) : [];
      if (dupRows.length > 0) {
        return jsonRes(req, { ok: false, error: "你已经领取过这张送卡码了" }, 400);
      }

      const patchRes = await sbRest(
        `gacha_gift_codes?code=eq.${encodeURIComponent(code)}&claim_count=eq.${hit.claim_count}`,
        {
          method: "PATCH",
          headers: { Prefer: "return=representation" },
          body: JSON.stringify({ claim_count: hit.claim_count + 1 }),
        }
      );
      const patched = patchRes.ok ? ((await patchRes.json()) as unknown[]) : [];
      if (patched.length === 0) {
        return jsonRes(req, { ok: false, error: "手慢一步，该送卡码刚被领完，请重试" }, 409);
      }

      await sbRest("gacha_gift_claims", {
        method: "POST",
        headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ code, claimer_anon_id: claimerAnonId }),
      });

      return jsonRes(req, {
        ok: true,
        cardId: hit.card_id,
        remaining: Math.max(0, hit.max_claims - hit.claim_count - 1),
        todayClaimed: todayCount + 1,
      });
    }

    return jsonRes(req, { ok: false, error: "未知操作" }, 400);
  } catch (err) {
    return jsonRes(
      req,
      { ok: false, error: "送卡服务暂不可用：" + String(err).slice(0, 80) },
      500
    );
  }
});

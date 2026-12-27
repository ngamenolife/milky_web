// Supabase Edge Function: sync-save (Deno)
// 用于将玩家本地匿名存档双写同步到 gacha_player_saves（RLS 已禁止 anon 直接写表）。
// 需关闭 Enforce JWT Verification，仅依赖 anon_id UUID 格式校验与体积限制。

const ALLOWED_ORIGINS = new Set([
  "https://milkyvtuber.space",
  "https://www.milkyvtuber.space",
  "https://stats.milkyvtuber.space",
  "https://ngamenolife.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_PAYLOAD_BYTES = 180_000;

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

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonRes(req, { ok: false, error: "Method Not Allowed" }, 405);
  }

  try {
    const rawText = await req.text();
    if (rawText.length > MAX_PAYLOAD_BYTES) {
      return jsonRes(req, { ok: false, error: "存档体积超出限制" }, 413);
    }

    const body = JSON.parse(rawText || "{}") as {
      action?: string;
      anonId?: string;
      payload?: Record<string, unknown>;
    };

    const anonId = String(body.anonId ?? "").trim();
    if (!UUID_RE.test(anonId)) {
      return jsonRes(req, { ok: false, error: "无效的匿名玩家 ID" }, 400);
    }

    if (body.action === "load") {
      const res = await sbRest(
        `gacha_player_saves?select=payload,updated_at&anon_id=eq.${encodeURIComponent(anonId)}&limit=1`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const rows = (await res.json()) as Array<{
        payload?: Record<string, unknown>;
        updated_at?: string;
      }>;
      const hit = rows.at(0);
      return jsonRes(req, {
        ok: true,
        found: Boolean(hit?.payload),
        payload: hit?.payload ?? null,
        updatedAt: hit?.updated_at ?? null,
      });
    }

    if (body.action === "save") {
      const payload = body.payload;
      if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
        return jsonRes(req, { ok: false, error: "无效的存档载荷" }, 400);
      }
      if (typeof payload.totalDraws !== "number" || typeof payload.points !== "number") {
        return jsonRes(req, { ok: false, error: "缺少必要存档字段" }, 400);
      }

      const nowIso = new Date().toISOString();
      const res = await sbRest("gacha_player_saves?on_conflict=anon_id", {
        method: "POST",
        headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
        body: JSON.stringify({
          anon_id: anonId,
          payload,
          updated_at: nowIso,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return jsonRes(req, { ok: true, savedAt: nowIso });
    }

    return jsonRes(req, { ok: false, error: "未知操作" }, 400);
  } catch (err) {
    return jsonRes(
      req,
      { ok: false, error: "云端同步暂不可用：" + String(err).slice(0, 80) },
      500
    );
  }
});

// Supabase Edge Function: card-stats (Deno)
// 抽卡结算时增量上报单卡全站被抽次数到 gacha_card_stats（RLS 已禁止 anon 写入）
// 注意：Enforce JWT Verification 保持关闭。

const ALLOWED_ORIGINS = new Set([
  "https://milkyvtuber.space",
  "https://www.milkyvtuber.space",
  "https://stats.milkyvtuber.space",
  "https://ngamenolife.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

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
    const body = (await req.json().catch(() => ({}))) as { uids?: unknown };
    if (!Array.isArray(body.uids)) {
      return jsonRes(req, { ok: false, error: "uids must be array" }, 400);
    }

    const cleanUids = body.uids
      .map((u) => String(u ?? "").trim())
      .filter((u) => /^\d{1,20}$/.test(u))
      .slice(0, 20);

    if (cleanUids.length === 0) {
      return jsonRes(req, { ok: true, updated: 0 });
    }

    const rpcRes = await sbRest("rpc/increment_card_stats", {
      method: "POST",
      body: JSON.stringify({ p_uids: cleanUids }),
    });

    if (!rpcRes.ok) {
      // 若尚未安装 increment_card_stats RPC，逐条安全兜底
      const counts = new Map<string, number>();
      for (const uid of cleanUids) {
        counts.set(uid, (counts.get(uid) || 0) + 1);
      }
      for (const [uid, inc] of counts.entries()) {
        const curRes = await sbRest(
          `gacha_card_stats?select=draw_count&uid=eq.${encodeURIComponent(uid)}&limit=1`
        );
        const rows = curRes.ok ? ((await curRes.json()) as Array<{ draw_count?: number }>) : [];
        const nextCount = Number(rows.at(0)?.draw_count || 0) + inc;
        await sbRest("gacha_card_stats?on_conflict=uid", {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
          body: JSON.stringify({
            uid,
            draw_count: nextCount,
            updated_at: new Date().toISOString(),
          }),
        });
      }
    }

    return jsonRes(req, { ok: true, updated: cleanUids.length });
  } catch (err) {
    return jsonRes(
      req,
      { ok: false, error: "统计上报暂不可用：" + String(err).slice(0, 60) },
      500
    );
  }
});

// Supabase Edge Function: bili-live-check (Deno)
// 1. 轻量查询 B 站直播间在播状态（带 5 分钟内存缓存，免前端跨域与 CSP 放宽）
// 2. ?action=face&url=... 严格白名单代理 B 站头像，仅用于前端 Canvas 导出高清卡片 PNG
// 注意：Enforce JWT Verification 保持关闭。

const ALLOWED_ORIGINS = new Set([
  "https://milkyvtuber.space",
  "https://www.milkyvtuber.space",
  "https://stats.milkyvtuber.space",
  "https://ngamenolife.github.io",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
]);

const ALLOWED_FACE_RE = /^https:\/\/i[012]\.hdslb\.com\/bfs\/(face|garb|baselabs)\/[a-zA-Z0-9._/-]+$/i;
const CACHE_TTL_MS = 5 * 60 * 1000;
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

interface LiveCacheEntry {
  live: boolean;
  title: string;
  online: number;
  at: number;
}

const roomCache = new Map<string, LiveCacheEntry>();

function buildCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("origin") || "";
  const allowOrigin = ALLOWED_ORIGINS.has(origin) ? origin : "https://milkyvtuber.space";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    Vary: "Origin",
  };
}

function jsonRes(req: Request, body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...buildCorsHeaders(req),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=120",
    },
  });
}

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: buildCorsHeaders(req) });
  }
  if (req.method !== "GET") {
    return jsonRes(req, { ok: false, error: "Method Not Allowed" }, 405);
  }

  const url = new URL(req.url);
  const action = url.searchParams.get("action") || "live";

  // 严格白名单头像代理（仅用于 Canvas 下载卡面 PNG）
  if (action === "face") {
    const target = (url.searchParams.get("url") || "").trim();
    if (!ALLOWED_FACE_RE.test(target)) {
      return jsonRes(req, { ok: false, error: "非白名单头像地址" }, 400);
    }
    try {
      const upstream = await fetch(target, {
        headers: {
          "User-Agent": UA,
          Referer: "https://www.bilibili.com/",
        },
        signal: AbortSignal.timeout(5000),
      });
      if (!upstream.ok) {
        return jsonRes(req, { ok: false, error: "头像拉取失败" }, 502);
      }
      const contentType = upstream.headers.get("content-type") || "image/jpeg";
      if (!contentType.startsWith("image/")) {
        return jsonRes(req, { ok: false, error: "非图片响应" }, 400);
      }
      const bytes = await upstream.arrayBuffer();
      return new Response(bytes, {
        status: 200,
        headers: {
          ...buildCorsHeaders(req),
          "Content-Type": contentType,
          "Cache-Control": "public, max-age=86400",
        },
      });
    } catch {
      return jsonRes(req, { ok: false, error: "头像代理超时" }, 504);
    }
  }

  // 查询 B 站直播间在播状态（5 分钟缓存）
  const room = (url.searchParams.get("room") || "").trim();
  if (!/^\d{1,16}$/.test(room) || room === "0") {
    return jsonRes(req, { ok: false, live: false, error: "无效直播间号" }, 400);
  }

  const now = Date.now();
  const cached = roomCache.get(room);
  if (cached && now - cached.at < CACHE_TTL_MS) {
    return jsonRes(req, {
      ok: true,
      room: Number(room),
      live: cached.live,
      title: cached.title,
      online: cached.online,
      cached: true,
    });
  }

  try {
    const res = await fetch(
      `https://api.live.bilibili.com/room/v1/Room/get_info?room_id=${encodeURIComponent(room)}`,
      {
        headers: {
          "User-Agent": UA,
          Referer: "https://live.bilibili.com/",
        },
        signal: AbortSignal.timeout(4500),
      }
    );
    if (!res.ok) {
      return jsonRes(req, { ok: true, room: Number(room), live: false });
    }
    const payload = (await res.json()) as {
      code?: number;
      data?: { live_status?: number; title?: string; online?: number };
    };
    const isLive = payload.code === 0 && payload.data?.live_status === 1;
    const entry: LiveCacheEntry = {
      live: isLive,
      title: String(payload.data?.title ?? "").slice(0, 60),
      online: Number(payload.data?.online ?? 0),
      at: now,
    };

    if (roomCache.size > 500) {
      roomCache.clear();
    }
    roomCache.set(room, entry);

    return jsonRes(req, {
      ok: true,
      room: Number(room),
      live: entry.live,
      title: entry.title,
      online: entry.online,
      cached: false,
    });
  } catch {
    return jsonRes(req, { ok: true, room: Number(room), live: false });
  }
});

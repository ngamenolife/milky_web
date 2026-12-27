import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const VALID_PROTOCOLS = new Set([
  "first_strike",
  "star_barrier",
  "chain_link",
  "shield_breaker",
  "underdog_spirit",
  "last_stand",
]);
const VALID_TENDENCIES = new Set(["aggressive", "fortress", "counter", "balanced"]);

function jsonResp(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
  if (req.method !== "POST") return jsonResp({ error: "Method not allowed" }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !serviceKey) {
    return jsonResp({ error: "Missing Supabase server configuration" }, 500);
  }
  const supabase = createClient(supabaseUrl, serviceKey);

  let payload: Record<string, unknown>;
  try {
    payload = await req.json();
  } catch {
    return jsonResp({ error: "Invalid JSON" }, 400);
  }

  const action = String(payload.action || "");

  if (action === "upsert_deck") {
    const anonId = String(payload.anonId || "").trim().slice(0, 64);
    if (!anonId) return jsonResp({ error: "Missing anonId" }, 400);

    const cardIds = Array.isArray(payload.deckCardIds)
      ? payload.deckCardIds.map((x) => String(x).trim()).filter(Boolean)
      : [];
    if (cardIds.length !== 3 || new Set(cardIds).size !== 3) {
      return jsonResp({ error: "Deck must have 3 unique cards" }, 400);
    }

    const totalCost = Math.floor(Number(payload.totalCost || 0));
    if (!Number.isFinite(totalCost) || totalCost < 3 || totalCost > 12) {
      return jsonResp({ error: "Team cost must be between 3 and 12" }, 400);
    }

    const copies = Array.isArray(payload.deckCopies)
      ? payload.deckCopies.slice(0, 3).map((x) => Math.max(1, Math.min(99, Math.floor(Number(x) || 1))))
      : [1, 1, 1];

    const protocols = Array.isArray(payload.protocols)
      ? payload.protocols
          .map((x) => String(x))
          .filter((x) => VALID_PROTOCOLS.has(x))
          .slice(0, 2)
      : [];

    const displayName = String(payload.displayName || "匿名应援团")
      .replace(/[<>]/g, "")
      .trim()
      .slice(0, 24) || "匿名应援团";
    const rating = Math.max(100, Math.min(9999, Math.floor(Number(payload.rating) || 1000)));
    const wins = Math.max(0, Math.floor(Number(payload.wins) || 0));
    const losses = Math.max(0, Math.floor(Number(payload.losses) || 0));
    const tendency = VALID_TENDENCIES.has(String(payload.tendency)) ? String(payload.tendency) : "balanced";

    const { error } = await supabase.from("gacha_pvp_decks").upsert(
      {
        anon_id: anonId,
        display_name: displayName,
        rating,
        wins,
        losses,
        deck_card_ids: cardIds,
        deck_copies: copies,
        protocols,
        total_cost: totalCost,
        tendency,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "anon_id" }
    );

    if (error) return jsonResp({ error: error.message }, 500);
    return jsonResp({ ok: true });
  }

  if (action === "match") {
    const anonId = String(payload.anonId || "").trim();
    const rating = Math.max(100, Math.min(9999, Math.floor(Number(payload.rating) || 1000)));
    const { data, error } = await supabase
      .from("gacha_pvp_decks")
      .select("anon_id,display_name,rating,wins,losses,deck_card_ids,deck_copies,protocols,tendency")
      .neq("anon_id", anonId)
      .gte("rating", Math.max(100, rating - 250))
      .lte("rating", Math.min(9999, rating + 250))
      .limit(20);

    if (error) return jsonResp({ error: error.message }, 500);
    if (!data || data.length === 0) return jsonResp({ opponent: null });
    const picked = data[Math.floor(Math.random() * data.length)];
    return jsonResp({ opponent: picked });
  }

  if (action === "leaderboard") {
    const { data, error } = await supabase
      .from("gacha_pvp_decks")
      .select("display_name,rating,wins,losses,deck_card_ids,total_cost")
      .order("rating", { ascending: false })
      .limit(15);
    if (error) return jsonResp({ error: error.message }, 500);
    return jsonResp({ leaders: data || [] });
  }

  return jsonResp({ error: "Unknown action" }, 400);
});

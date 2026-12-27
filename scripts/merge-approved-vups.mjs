import fs from "node:fs";
import path from "node:path";

const POOL_PATH = path.resolve(process.cwd(), "public/data/bv-gacha-pool.json");
const ALLOWED_FACE_RE = /^https:\/\/i[012]\.hdslb\.com\//i;
const FACE_FALLBACK = "https://i0.hdslb.com/bfs/face/member/noface.jpg";

const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!url || !key) {
  console.log("⚠️ 未配置 Supabase Service Key，跳过每日合并。");
  process.exit(0);
}

function cleanText(raw, maxLen) {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function sanitizeFace(raw) {
  const s = String(raw ?? "").trim().replace(/^http:\/\//i, "https://");
  return ALLOWED_FACE_RE.test(s) ? s : FACE_FALLBACK;
}

function sameCardFields(a, b) {
  return (
    String(a.uid ?? "") === b.uid &&
    String(a.name ?? "") === b.name &&
    String(a.face ?? "") === b.face &&
    Number(a.fans ?? 0) === b.fans &&
    Number(a.room ?? 0) === b.room &&
    Number(a.guard ?? 0) === b.guard &&
    String(a.sign ?? "") === b.sign &&
    String(a.rarity ?? "N") === b.rarity
  );
}

async function fetchApproved() {
  const res = await fetch(
    `${url}/rest/v1/custom_vups?select=uid,name,face,fans,room,guard,sign,rarity&status=eq.approved&order=created_at.desc&limit=1000`,
    {
      headers: { apikey: key, Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(15000),
    }
  );
  if (!res.ok) throw new Error(`Supabase HTTP ${res.status}: ${await res.text()}`);
  const rows = await res.json();
  return Array.isArray(rows) ? rows : [];
}

async function main() {
  const approved = await fetchApproved();
  const pool = JSON.parse(fs.readFileSync(POOL_PATH, "utf8"));
  const existingCards = Array.isArray(pool.cards) ? pool.cards : [];
  const byId = new Map(existingCards.map((c) => [String(c.id), c]));

  let added = 0;
  let updated = 0;

  for (const row of approved) {
    const uid = String(row.uid ?? "").trim();
    const name = cleanText(row.name, 30);
    if (!uid || !name) continue;
    const id = `vup-${uid}`;
    const card = {
      id,
      uid,
      name,
      face: sanitizeFace(row.face),
      fans: Math.max(0, Math.floor(Number(row.fans || 0))),
      room: Math.max(0, Math.floor(Number(row.room || 0))),
      guard: Math.max(0, Math.floor(Number(row.guard || 0))),
      sign: cleanText(row.sign, 80),
      rarity: row.rarity || "N",
    };

    const prev = byId.get(id);
    if (!prev) {
      byId.set(id, card);
      added++;
    } else if (!sameCardFields(prev, card)) {
      byId.set(id, { ...prev, ...card });
      updated++;
    }
  }

  if (added === 0 && updated === 0) {
    console.log("ℹ️ 无新增或变更的已审核 VUP，静态卡池保持不变。");
    return;
  }

  const cards = [...byId.values()];
  const stats = {};
  for (const c of cards) {
    stats[c.rarity] = (stats[c.rarity] || 0) + 1;
  }

  const nextPool = {
    updatedAt: new Date().toISOString(),
    total: cards.length,
    stats,
    cards,
  };
  fs.writeFileSync(POOL_PATH, JSON.stringify(nextPool), "utf8");
  console.log(`✅ 合并完成：新增 ${added} 张，更新 ${updated} 张，当前静态卡池共 ${cards.length} 张。`);
}

main().catch((err) => {
  console.error("❌ 合并失败:", err.message);
  process.exit(1);
});

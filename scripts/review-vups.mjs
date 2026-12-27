#!/usr/bin/env node
/**
 * 管理员本地审核 CLI（仅需配置 NEXT_PUBLIC_SUPABASE_URL 与 SUPABASE_SERVICE_ROLE_KEY）
 * 用法：
 *   node scripts/review-vups.mjs list
 *   node scripts/review-vups.mjs approve <uid>
 *   node scripts/review-vups.mjs reject <uid>
 */
const url = (process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL || "")
  .trim()
  .replace(/\/+$/, "");
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();

if (!url || !key) {
  console.error("❌ 缺少环境变量：NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const headers = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  "Content-Type": "application/json",
};

const [, , cmd = "list", uidArg = ""] = process.argv;

async function main() {
  if (cmd === "list") {
    const res = await fetch(
      `${url}/rest/v1/custom_vups?select=uid,name,fans,rarity,status,created_at&status=eq.pending&order=created_at.desc&limit=100`,
      { headers, signal: AbortSignal.timeout(10000) }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      console.log("✅ 当前没有待审核的 VUP 投稿。");
      return;
    }
    console.table(rows);
    return;
  }

  if ((cmd === "approve" || cmd === "reject") && /^\d{1,16}$/.test(uidArg)) {
    const status = cmd === "approve" ? "approved" : "rejected";
    const res = await fetch(
      `${url}/rest/v1/custom_vups?uid=eq.${encodeURIComponent(uidArg)}`,
      {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ status, updated_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(10000),
      }
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    const updated = await res.json();
    if (!Array.isArray(updated) || updated.length === 0) {
      console.warn(`⚠️ 未找到 UID ${uidArg}`);
      return;
    }
    console.log(`✅ 已将 UID ${uidArg} (${updated.at(0)?.name}) 状态更新为: ${status}`);
    return;
  }

  console.log(
    "用法:\n  node scripts/review-vups.mjs list\n  node scripts/review-vups.mjs approve <uid>\n  node scripts/review-vups.mjs reject <uid>"
  );
}

main().catch((err) => {
  console.error("❌ 执行失败:", err.message);
  process.exit(1);
});

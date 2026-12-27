import fs from "node:fs";
import path from "node:path";

const OUT_PATH = path.resolve(process.cwd(), "public/data/bv-gacha-pool.json");
const UA =
  "Mozilla/5.0 (compatible; Google-Agent; +https://developers.google.com/crawling/docs/crawlers-fetchers/google-agent)";

function getRarity(fans) {
  if (fans >= 1_000_000) return "LR";
  if (fans >= 500_000) return "UR";
  if (fans >= 200_000) return "SSR";
  if (fans >= 50_000) return "SR";
  if (fans >= 10_000) return "R";
  return "N";
}

function cleanFace(url) {
  if (!url) return "https://i0.hdslb.com/bfs/face/member/noface.jpg";
  return String(url).replace(/^http:\/\//, "https://");
}

// 明确剔除的非 VTuber 账号（真人UP、职业配音、插画师、游戏官号、已转字幕组的旧号等）
const NON_VTUBER_UIDS = new Set([
  "472747194", // 巫师财经
  "2142762", // 老戴在此
  "1321065", // 非 VDB
  "7966", // 花园花玲（配音演员）
  "11253297", // 多多poi丶（配音演员）
  "14897804", // 宴宁ccccc（配音演员）
  "3295", // 新月冰冰（配音演员）
  "264161", // ❀Sakulaˇ小舞（配音演员）
  "9923775", // 柯暮卿（配音演员）
  "1447574", // 洛少爷（真人原创音乐人）
  "510189715", // 米游姬（游戏官号）
  "3546393616582807", // rurudo（插画师）
  "124025181", // 水龙敬（漫画家/插画师）
  "5570898", // 白音雪旧号（已转为字幕组账号）
]);

// 账号名明确为字幕组/搬运/切片/二创/同好会/社团企划/官号时剔除（保留 VTuber 本人 Official 号）
const NON_VTUBER_NAME_RE =
  /(字幕组|字幕搬运|搬运组|搬运|烤肉|切片|二创组|创作组|同好会|应援会|后援会|保护协会|保護協会|制作委员会|株式会社|工作室|企划|放送部|官方号|二创官方)/;

// 签名明确声明为非官方搬运/字幕组/配音演员/财经/游戏官号时剔除
const NON_VTUBER_SIGN_RE =
  /(非官方搬运组|非公式.*搬运|官方授权字幕组|官方二创组|二创官方账号|本账号将会作为字幕组账号|非官方字幕组|职业配音演员|前中金分析师|米游社大BOSS)/;

export function isPureVtuber(uid, name, sign, vdbType) {
  if (vdbType && vdbType !== "vtuber") return false;
  if (NON_VTUBER_UIDS.has(String(uid))) return false;
  if (NON_VTUBER_NAME_RE.test(String(name || ""))) return false;
  if (NON_VTUBER_SIGN_RE.test(String(sign || ""))) return false;
  return true;
}

// 1. 拉取 vdb.vtbs.moe 分类元数据，精准区分 vtuber / group / fan / misc
async function fetchVdbTypeMap() {
  for (const url of [
    "https://vdb.vtbs.moe/json/list.json",
    "https://cdn.jsdelivr.net/gh/dd-center/vdb@main/vdb/list.json",
  ]) {
    try {
      console.log("⏳ 正在拉取 vdb.vtbs.moe 分类元数据:", url);
      const res = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(25000),
      });
      if (!res.ok) continue;
      const data = await res.json();
      const rows = Array.isArray(data?.vtbs) ? data.vtbs : Array.isArray(data) ? data : [];
      if (rows.length < 100) continue;

      const byUuid = new Map();
      const byMid = new Map();
      for (const item of rows) {
        const t = String(item?.type || "");
        if (item?.uuid) byUuid.set(item.uuid, t);
        if (Array.isArray(item?.accounts)) {
          for (const acc of item.accounts) {
            if (acc?.platform === "bilibili" && acc?.id != null) {
              byMid.set(String(acc.id), t);
            }
          }
        }
      }
      console.log(`✅ VDB 分类元数据加载成功：共 ${rows.length} 条记录`);
      return { byUuid, byMid };
    } catch (e) {
      console.warn(`⚠️ ${url} 失败:`, e.message);
    }
  }
  return { byUuid: new Map(), byMid: new Map() };
}

// 2. 拉取 vtbs.moe 全量 B 站 VUP 库，按 VDB type === "vtuber" 与清洗规则过滤
async function fetchFromVtbsMoe(vdbMap) {
  for (const url of ["https://api.vtbs.moe/v1/info", "https://api.tokyo.vtbs.moe/v1/info"]) {
    try {
      console.log("⏳ 正在拉取 vtbs.moe 全量 VUP 库:", url);
      const res = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list) || list.length < 100) continue;

      let rejectedCount = 0;
      const cards = [];
      for (const x of list) {
        if (!x || !x.mid || !x.uname || !x.face) continue;
        const uid = String(x.mid);
        const fans = Number(x.follower || 0);
        if (fans < 1000) continue;

        const name = String(x.uname).trim();
        const sign = String(x.sign || "").replace(/\s+/g, " ").trim();
        const vdbType =
          vdbMap.byUuid.get(x.uuid) ?? vdbMap.byMid.get(uid) ?? (vdbMap.byUuid.size > 0 ? "unknown" : "vtuber");

        if (!isPureVtuber(uid, name, sign, vdbType)) {
          rejectedCount += 1;
          continue;
        }

        cards.push({
          id: `vup-${uid}`,
          uid,
          name,
          face: cleanFace(x.face),
          fans,
          room: Number(x.roomid || 0),
          guard: Number(x.guardNum || 0),
          sign: sign.slice(0, 60),
          rarity: getRarity(fans),
        });
      }
      console.log(
        `✅ 从 vtbs.moe 清洗完成：保留 ${cards.length} 名纯 VTuber（剔除 ${rejectedCount} 个非 VTuber 账号）`
      );
      return cards;
    } catch (e) {
      console.warn(`⚠️ ${url} 失败:`, e.message);
    }
  }
  return [];
}

// 3. 兜底：B 站虚拟主播分区实时活跃 VUP
async function fetchFromBiliLiveArea() {
  console.log("🔄 切换兜底源：拉取 B 站虚拟主播区活跃 VUP...");
  const map = new Map();
  for (let page = 1; page <= 12; page++) {
    try {
      const url = `https://api.live.bilibili.com/xlive/web-interface/v1/second/getList?platform=web&parent_area_id=9&area_id=0&sort_type=online&page=${page}`;
      const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(8000) });
      if (!res.ok) break;
      const json = await res.json();
      const rows = json?.data?.list || [];
      if (rows.length === 0) break;
      for (const r of rows) {
        const uid = String(r.uid || "");
        if (!uid || map.has(uid)) continue;
        const name = String(r.uname || "").trim();
        const sign = String(r.title || "").slice(0, 60);
        if (!isPureVtuber(uid, name, sign, "vtuber")) continue;
        const estFans = Math.max(1000, Number(r.online || 0) * 18);
        map.set(uid, {
          id: `vup-${uid}`,
          uid,
          name,
          face: cleanFace(r.face),
          fans: estFans,
          room: Number(r.roomid || 0),
          guard: 0,
          sign,
          rarity: getRarity(estFans),
        });
      }
    } catch {
      break;
    }
  }
  const arr = [...map.values()];
  console.log(`✅ 从 B 站虚拟主播区获取到 ${arr.length} 名活跃 VUP`);
  return arr;
}

// 精准拉取 Milky 最新头像与粉丝数
async function fetchMilkyLiveCard(existingMilky) {
  let face = existingMilky?.face || "https://i0.hdslb.com/bfs/face/5db942e8a3bd0161ecbff195debb8bea86cf1262.jpg";
  let fans = existingMilky?.fans || 54558;
  let name = existingMilky?.name || "Milky_Vtuber";
  let sign = existingMilky?.sign || "宇宙猫耳族橘猫 VTuber · 三台同播中！";
  try {
    const res = await fetch("https://api.bilibili.com/x/web-interface/card?mid=410741448", {
      headers: { "User-Agent": UA, Referer: "https://space.bilibili.com/" },
      signal: AbortSignal.timeout(8000),
    });
    if (res.ok) {
      const j = await res.json();
      if (j?.data?.card?.face) face = cleanFace(j.data.card.face);
      if (j?.data?.card?.name) name = String(j.data.card.name).trim();
      if (j?.data?.follower) fans = Number(j.data.follower);
      if (j?.data?.card?.sign) sign = String(j.data.card.sign).replace(/\s+/g, " ").trim().slice(0, 60);
    }
  } catch {}
  return { face, fans, name, sign };
}

// 必收 B 站经典顶流与头部纯 VTuber 名单（已移除非 VTuber 账号）
const MUST_HAVE_UIDS = [
  "282994", "11073", "672328094", "672346917", "672353429", "672342685",
  "401315430", "1265680561", "434334701", "7706705", "386900246", "316381099",
  "1437582453", "198297", "1950658", "2132180406", "1669777785", "1778026586",
  "1900141897", "1217754423", "477332594", "698029620", "349991143",
  "487550002", "1660392980", "745493", "15641218", "1795147802", "1875044092",
  "80387576", "375504219",
];

async function fetchMissingMustHaves(byUid) {
  const missing = MUST_HAVE_UIDS.filter((uid) => !byUid.has(uid));
  if (missing.length === 0) return [];
  console.log(`🌟 补拉 ${missing.length} 位未在 vtbs.moe 返回的经典头部 VUP...`);
  const results = [];
  for (const uid of missing) {
    try {
      const res = await fetch("https://api.bilibili.com/x/web-interface/card?mid=" + uid, {
        headers: { "User-Agent": UA, Referer: "https://space.bilibili.com/" },
        signal: AbortSignal.timeout(6000),
      });
      if (!res.ok) continue;
      const j = await res.json();
      const card = j?.data?.card;
      const fans = Number(j?.data?.follower || card?.fans || 0);
      if (!card?.name || fans <= 0) continue;
      const name = String(card.name).trim();
      const sign = String(card.sign || "").replace(/\s+/g, " ").trim().slice(0, 60);
      if (!isPureVtuber(uid, name, sign, "vtuber")) continue;
      results.push({
        id: "vup-" + uid,
        uid,
        name,
        face: cleanFace(card.face),
        fans,
        room: 0,
        guard: 0,
        sign,
        rarity: getRarity(fans),
      });
    } catch {}
    await new Promise((r) => setTimeout(r, 120));
  }
  return results;
}

async function main() {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });

  const vdbMap = await fetchVdbTypeMap();
  let cards = await fetchFromVtbsMoe(vdbMap);
  if (cards.length < 100) {
    cards = await fetchFromBiliLiveArea();
  }

  const byUid = new Map(cards.map((x) => [x.uid, x]));
  const existingMilky = byUid.get("410741448");
  const missingMustHaves = await fetchMissingMustHaves(byUid);
  for (const m of missingMustHaves) byUid.set(m.uid, m);
  cards = [...byUid.values()];

  const buckets = { LR: [], UR: [], SSR: [], SR: [], R: [], N: [] };
  for (const c of cards) {
    if (c.uid === "410741448") continue;
    if (buckets[c.rarity]) buckets[c.rarity].push(c);
  }

  // 全量收录所有清洗后的纯 VTuber（粉丝 >= 1,000），不再做分层截断
  const finalPool = [];
  for (const r of ["LR", "UR", "SSR", "SR", "R", "N"]) {
    buckets[r].sort((a, b) => b.fans - a.fans);
    finalPool.push(...buckets[r]);
  }

  // 注入 Milky 8 周年限定 SP 彩蛋卡 + 普通卡
  const milky = await fetchMilkyLiveCard(existingMilky);
  finalPool.unshift(
    {
      id: "sp-milky-8th",
      uid: "410741448",
      name: "Milky · 8周年限定橘猫",
      face: milky.face,
      fans: milky.fans,
      room: 21399689,
      guard: existingMilky?.guard || 0,
      sign: "✨ 8TH ANNIVERSARY 隐藏彩蛋卡！感谢宇宙猫耳族陪伴走过闪闪发光的 8 年！",
      rarity: "SP",
      isSpecial: true,
    },
    {
      id: "vup-410741448",
      uid: "410741448",
      name: milky.name,
      face: milky.face,
      fans: milky.fans,
      room: 21399689,
      guard: existingMilky?.guard || 0,
      sign: milky.sign,
      rarity: getRarity(milky.fans),
      isMilky: true,
    }
  );

  const stats = {};
  for (const c of finalPool) stats[c.rarity] = (stats[c.rarity] || 0) + 1;

  fs.writeFileSync(
    OUT_PATH,
    JSON.stringify({ updatedAt: new Date().toISOString(), total: finalPool.length, stats, cards: finalPool }),
    "utf8"
  );
  const kb = (fs.statSync(OUT_PATH).size / 1024).toFixed(1);
  console.log(`🎉 卡池生成完毕！共 ${finalPool.length} 张纯 VTuber 卡 (${kb} KB)，各稀有度分布:`, stats);
}

main();

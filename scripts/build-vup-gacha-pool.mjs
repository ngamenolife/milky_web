import fs from "node:fs";
import path from "node:path";

const OUT_PATH = path.resolve(process.cwd(), "public/data/bv-gacha-pool.json");
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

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

// 1. 优先尝试 Danmakus (ukamnads.icu / api.ukamnads.icu) 公开接口
async function fetchFromDanmakus() {
  const hosts = ["https://ukamnads.icu", "https://api.ukamnads.icu"];
  const paths = [
    "/api/v2/channel/all?isVirtual=true&pageSize=2000",
    "/api/v2/channels?area=虚拟主播&pageSize=2000",
    "/api/v2/channel/list?pageNum=1&pageSize=1500",
  ];
  for (const host of hosts) {
    for (const p of paths) {
      try {
        const res = await fetch(`${host}${p}`, {
          headers: { "User-Agent": UA, Accept: "application/json" },
          signal: AbortSignal.timeout(10000),
        });
        if (!res.ok) continue;
        const json = await res.json();
        const rows = Array.isArray(json?.data)
          ? json.data
          : Array.isArray(json?.data?.list)
            ? json.data.list
            : Array.isArray(json?.data?.channels)
              ? json.data.channels
              : [];
        if (rows.length < 30) continue;

        const cards = rows
          .map((x) => {
            const uid = String(x.uId ?? x.uid ?? x.mid ?? "").trim();
            const name = String(x.uName ?? x.name ?? x.uname ?? "").trim();
            const face = cleanFace(x.face || x.avatar);
            const fans = Number(x.fans ?? x.follower ?? x.followers ?? 0);
            if (!uid || !name || fans < 500) return null;
            return {
              id: `vup-${uid}`,
              uid,
              name,
              face,
              fans,
              room: Number(x.roomId ?? x.roomid ?? 0),
              guard: Number(x.guardNum ?? x.guards ?? 0),
              sign: String(x.sign ?? x.description ?? "").replace(/\s+/g, " ").trim().slice(0, 60),
              rarity: getRarity(fans),
            };
          })
          .filter(Boolean);

        if (cards.length >= 30) {
          console.log(`✅ 从 Danmakus (${host}) 获取到 ${cards.length} 名 VUP`);
          return cards;
        }
      } catch {
        // 自动切换下一个节点/路径
      }
    }
  }
  console.log("ℹ️ Danmakus 批量列表接口未开放或超时，自动切换 vtbs.moe 全量库...");
  return [];
}

// 2. 备选：vtbs.moe 开源 B 站 VUP 全量库
async function fetchFromVtbsMoe() {
  for (const url of ["https://api.vtbs.moe/v1/info", "https://api.tokyo.vtbs.moe/v1/info"]) {
    try {
      console.log("⏳ 正在拉取 vtbs.moe 全量 VUP 库:", url);
      const res = await fetch(url, {
        headers: { "User-Agent": UA },
        signal: AbortSignal.timeout(20000),
      });
      if (!res.ok) continue;
      const list = await res.json();
      if (!Array.isArray(list) || list.length < 100) continue;

      const cards = list
        .filter((x) => x && x.mid && x.uname && x.face && Number(x.follower || 0) >= 500)
        .map((x) => {
          const fans = Number(x.follower || 0);
          return {
            id: `vup-${x.mid}`,
            uid: String(x.mid),
            name: String(x.uname).trim(),
            face: cleanFace(x.face),
            fans,
            room: Number(x.roomid || 0),
            guard: Number(x.guardNum || 0),
            sign: String(x.sign || "").replace(/\s+/g, " ").trim().slice(0, 60),
            rarity: getRarity(fans),
          };
        });
      console.log(`✅ 从 vtbs.moe 获取到 ${cards.length} 名有效 B 站 VUP`);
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
        if (!r.uid || map.has(String(r.uid))) continue;
        const estFans = Math.max(1000, Number(r.online || 0) * 18);
        map.set(String(r.uid), {
          id: `vup-${r.uid}`,
          uid: String(r.uid),
          name: String(r.uname || "").trim(),
          face: cleanFace(r.face),
          fans: estFans,
          room: Number(r.roomid || 0),
          guard: 0,
          sign: String(r.title || "").slice(0, 60),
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

// 精准拉取 Milky 最新头像与粉丝数（优先 B站，兜底 Danmakus 单频道接口）
async function fetchMilkyLiveCard() {
  let face = "https://i0.hdslb.com/bfs/face/member/noface.jpg";
  let fans = 120000;
  let name = "Milky_Vtuber";
  let sign = "宇宙猫耳族橘猫 VTuber · 三台同播中！";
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



// 必收 B 站经典顶流与头部 VUP 名单（实拉 B 站官方实时粉丝数与头像，绝不遗漏）

const MUST_HAVE_UIDS = [

  "282994", "11073", "672328094", "672346917", "672353429", "672342685",

  "401315430", "1265680561", "434334701", "7706705", "386900246", "316381099",

  "1437582453", "198297", "1950658", "2132180406", "1669777785", "1778026586",

  "1900141897", "1217754423", "477332594", "698029620", "349991143", "472747194",

  "487550002", "1660392980", "745493", "15641218", "1795147802", "1875044092",

  "2142762", "80387576", "375504219", "1321065"

];

async function fetchMustHaveVups() {

  console.log("🌟 正在实拉 " + MUST_HAVE_UIDS.length + " 位 B 站经典头部 VUP 真实数据...");

  const results = [];

  for (const uid of MUST_HAVE_UIDS) {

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

      results.push({

        id: "vup-" + uid,

        uid,

        name: String(card.name).trim(),

        face: cleanFace(card.face),

        fans,

        room: 0,

        guard: 0,

        sign: String(card.sign || "").replace(/\s+/g, " ").trim().slice(0, 60),

        rarity: getRarity(fans),

      });

    } catch {}

    await new Promise((r) => setTimeout(r, 120));

  }

  console.log("✅ 成功实拉头部 VUP:", results.length, "位");

  return results;

}


async function main() {
  fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });

  let cards = await fetchFromDanmakus();
  if (cards.length < 100) {
    const vtbs = await fetchFromVtbsMoe();
    const merged = new Map(cards.map((c) => [c.uid, c]));
    for (const c of vtbs) if (!merged.has(c.uid)) merged.set(c.uid, c);
    cards = [...merged.values()];
  }
  if (cards.length < 50) {
    cards = await fetchFromBiliLiveArea();
  }

  // 按稀有度分层抽样，总卡池 ~2000 张（加载快、覆盖全）
  const mustHave = await fetchMustHaveVups();
  const byUid = new Map(cards.map((x) => [x.uid, x]));
  for (const m of mustHave) byUid.set(m.uid, m);
  cards = [...byUid.values()];
  const buckets = { LR: [], UR: [], SSR: [], SR: [], R: [], N: [] };
  for (const c of cards) {
    if (c.uid === "410741448") continue;
    if (buckets[c.rarity]) buckets[c.rarity].push(c);
  }
  const limits = { LR: 150, UR: 200, SSR: 300, SR: 450, R: 450, N: 450 };
  const finalPool = [];
  for (const r of ["LR", "UR", "SSR", "SR", "R", "N"]) {
    buckets[r].sort((a, b) => b.fans - a.fans);
    finalPool.push(...buckets[r].slice(0, limits[r]));
  }

  // 注入 Milky 8 周年限定 SP 彩蛋卡 + 普通卡
  const milky = await fetchMilkyLiveCard();
  finalPool.unshift(
    {
      id: "sp-milky-8th",
      uid: "410741448",
      name: "Milky · 8周年限定橘猫",
      face: milky.face,
      fans: milky.fans,
      room: 21399689,
      guard: 0,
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
      guard: 0,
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
  console.log(`🎉 卡池生成完毕！共 ${finalPool.length} 张卡 (${kb} KB)，各稀有度分布:`, stats);
}

main();

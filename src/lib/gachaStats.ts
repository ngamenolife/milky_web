import type { Rarity } from "@/lib/gachaConfig";
import type { VupCard } from "@/lib/gachaTypes";

export type RadarAxisKey =
  | "popularity"
  | "devotion"
  | "seniority"
  | "diligence"
  | "singing"
  | "talkative";

export interface RadarAxisMeta {
  key: RadarAxisKey;
  label: string;
  labelJa: string;
  description: string;
}

export const RADAR_AXES: RadarAxisMeta[] = [
  { key: "popularity", label: "人气", labelJa: "人気", description: "基于 B 站粉丝规模的综合热度" },
  { key: "devotion", label: "铁粉", labelJa: "コアファン", description: "基于大航海舰长数与核心凝聚力" },
  { key: "seniority", label: "资历", labelJa: "経歴", description: "基于 B 站 UID 号段与活跃年资" },
  { key: "diligence", label: "勤奋", labelJa: "勤勉", description: "开播频率与内容活跃度娱乐值" },
  { key: "singing", label: "歌力", labelJa: "歌唱力", description: "音乐歌势倾向与舞台表现娱乐值" },
  { key: "talkative", label: "话痨", labelJa: "トーク力", description: "杂谈电台互动与整活指数娱乐值" },
];

export type RadarStats = Record<RadarAxisKey, number>;

export interface TalentTag {
  label: string;
  tone: Rarity;
}

export interface AxisRankInfo {
  value: number;
  rank: number;
  total: number;
  percentile: number;
}

export interface CardAnalytics {
  fansPercentile: number;
  guardPercentile: number;
  radar: RadarStats;
  axisRanks: Record<RadarAxisKey, AxisRankInfo>;
  talents: TalentTag[];
}

/** FNV-1a 32-bit hash for deterministic UID seeding */
export function hashUidSeed(uid: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < uid.length; i++) {
    h ^= uid.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function seededUnit(uid: string, salt: number): number {
  let a = hashUidSeed(uid, salt) | 0;
  a = (a + 0x6d2b79f5) | 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function clampStat(v: number): number {
  return Math.max(12, Math.min(99, Math.round(v)));
}

/**
 * 计算单张 VUP 卡的确定性六维娱乐数值（0~100）：
 * - 人气：由粉丝数对数映射
 * - 铁粉：有舰长数时按舰长对数映射，缺失时以 uid 种子确定性生成并结合粉丝基数
 * - 资历：基于 UID 数值/位数（越早注册的 B 站 UID 越小）
 * - 勤奋 / 歌力 / 话痨：结合 room 与 sign 关键词加成 + uid 确定性伪随机值
 */
export function computeVupRadarStats(card: Pick<VupCard, "uid" | "fans" | "guard" | "room" | "sign" | "isSpecial">): RadarStats {
  const uidStr = String(card.uid || "0");
  const sign = String(card.sign || "");
  const fans = Math.max(0, Number(card.fans || 0));
  const guard = Math.max(0, Number(card.guard || 0));
  const hasRoom = Number(card.room || 0) > 0;

  // 1. 人气：log10(fans) from 1e3 (3) -> ~25, 1e6 (6) -> ~88, 5e6 -> 99
  const fansLog = Math.log10(Math.max(1000, fans));
  const popularityBase = 24 + ((fansLog - 3) / 3.75) * 74 + (seededUnit(uidStr, 11) - 0.5) * 4;

  // 2. 铁粉：有真实舰长数据时直接对数映射，否则确定性估算
  let devotionBase: number;
  if (guard > 0) {
    const gLog = Math.log10(guard + 1);
    devotionBase = 34 + (gLog / 3.4) * 63 + (seededUnit(uidStr, 23) - 0.5) * 4;
  } else {
    devotionBase = 28 + Math.min(28, (fansLog - 3) * 8) + seededUnit(uidStr, 29) * 30;
  }

  // 3. 资历：B站老号 UID 位数短（<=7位高资历，16位新号低资历）
  const uidLen = uidStr.replace(/\D/g, "").length || 8;
  const lenScore = uidLen <= 6 ? 92 : uidLen <= 8 ? 78 : uidLen <= 10 ? 60 : 42;
  const seniorityBase = lenScore + (seededUnit(uidStr, 37) - 0.5) * 18;

  // 4. 勤奋：有直播间 + 签名含直播时间/每天/晚
  const diligenceKeyword = /每天|每晚|固定|直播|勤奋|全勤|开播|周[一二三四五六日天]/i.test(sign) ? 14 : 0;
  const diligenceBase = (hasRoom ? 54 : 38) + diligenceKeyword + seededUnit(uidStr, 53) * 32;

  // 5. 歌力：签名含音乐/唱/歌/曲/声线
  const singingKeyword = /歌|唱|音乐|翻唱|歌姬|歌势|弹唱|声线|vocal|music|乐队|作词/i.test(sign) ? 24 : 0;
  const singingBase = 34 + singingKeyword + seededUnit(uidStr, 71) * 42;

  // 6. 话痨：签名含杂谈/聊天/电台/助眠/搞笑/整活/吐槽
  const talkKeyword = /杂谈|聊天|电台|助眠|asmr|整活|吐槽|唠嗑|话痨|搞笑|相声|治愈|陪伴/i.test(sign) ? 22 : 0;
  const talkativeBase = 36 + talkKeyword + seededUnit(uidStr, 97) * 42;

  const spBonus = card.isSpecial ? 6 : 0;

  return {
    popularity: clampStat(popularityBase + spBonus),
    devotion: clampStat(devotionBase + spBonus),
    seniority: clampStat(seniorityBase + spBonus),
    diligence: clampStat(diligenceBase + spBonus),
    singing: clampStat(singingBase + spBonus),
    talkative: clampStat(talkativeBase + spBonus),
  };
}

/** 从签名与数值推导 1~3 个带稀有度色的天赋标签 */
export function deriveTalentTags(
  card: Pick<VupCard, "uid" | "fans" | "guard" | "room" | "sign" | "rarity" | "isSpecial" | "isMilky">,
  radar?: RadarStats
): TalentTag[] {
  const stats = radar ?? computeVupRadarStats(card);
  const sign = String(card.sign || "");
  const tags: TalentTag[] = [];
  const pushUnique = (label: string, tone: Rarity) => {
    if (tags.length >= 3 || tags.some((t) => t.label === label)) return;
    tags.push({ label, tone });
  };

  if (card.isSpecial || card.isMilky || card.uid === "410741448") {
    pushUnique("宇宙猫耳族", "SP");
  }
  if (card.fans >= 1_000_000) {
    pushUnique("百万殿堂", "LR");
  } else if (card.fans >= 500_000) {
    pushUnique("人气顶流", "UR");
  }
  if ((card.guard || 0) >= 300) {
    pushUnique("大航海旗舰", "UR");
  } else if ((card.guard || 0) >= 50) {
    pushUnique("舰长守护团", "SSR");
  }

  if (/歌|唱|音乐|翻唱|歌姬|作词|music|vocal/i.test(sign)) {
    pushUnique("天籁歌势", "SSR");
  }
  if (/配音|cv|声优|多声线|伪声/i.test(sign)) {
    pushUnique("百变声线", "SSR");
  }
  if (/游戏|单机|电动|电竞|麻将|马枪|gamer/i.test(sign)) {
    pushUnique("游戏狂魔", "SR");
  }
  if (/助眠|asmr|治愈|温柔|陪伴|港湾/i.test(sign)) {
    pushUnique("深夜治愈系", "SR");
  }
  if (/画师|画画|插画|漫画|3d|模型|原创/i.test(sign)) {
    pushUnique("灵魂创作者", "SR");
  }
  if (/个人势|一体机/i.test(sign)) {
    pushUnique("全能个人势", "R");
  }
  if (/杂谈|电台|整活|吐槽|开心|快乐/i.test(sign)) {
    pushUnique("整活电台王", "R");
  }

  if (tags.length === 0) {
    if (stats.seniority >= 82) pushUnique("B站元老", "SR");
    if (stats.diligence >= 76) pushUnique("全勤劳模", "R");
    if (stats.singing >= 74) pushUnique("隐藏歌姬", "SR");
    if (stats.talkative >= 74) pushUnique("金句制造机", "R");
  }
  if (tags.length === 0) {
    pushUnique("潜力新星", card.rarity);
  }

  return tags.slice(0, 3);
}

/** 计算给定数值在升序/降序数组中的超越百分位（0~99.9） */
function calcPercentile(values: number[], target: number): number {
  if (values.length <= 1) return 100;
  let below = 0;
  for (const v of values) {
    if (v < target) below += 1;
  }
  return Number(((below / (values.length - 1)) * 100).toFixed(1));
}

function calcRank(values: number[], target: number): number {
  let higher = 0;
  for (const v of values) {
    if (v > target) higher += 1;
  }
  return higher + 1;
}

export interface PoolAnalyticsIndex {
  total: number;
  fansList: number[];
  guardList: number[];
  axisLists: Record<RadarAxisKey, number[]>;
  radarById: Map<string, RadarStats>;
}

/** 预计算全池分布索引，O(N) 构建，单卡查询 O(N) 轻计算（1783 项 < 0.2ms） */
export function buildPoolAnalyticsIndex(pool: VupCard[]): PoolAnalyticsIndex {
  const fansList: number[] = [];
  const guardList: number[] = [];
  const axisLists: Record<RadarAxisKey, number[]> = {
    popularity: [],
    devotion: [],
    seniority: [],
    diligence: [],
    singing: [],
    talkative: [],
  };
  const radarById = new Map<string, RadarStats>();

  for (const card of pool) {
    fansList.push(card.fans || 0);
    guardList.push(card.guard || 0);
    const r = computeVupRadarStats(card);
    radarById.set(card.id, r);
    for (const ax of RADAR_AXES) {
      axisLists[ax.key].push(r[ax.key]);
    }
  }

  return {
    total: pool.length,
    fansList,
    guardList,
    axisLists,
    radarById,
  };
}

export function getCardAnalytics(card: VupCard, index: PoolAnalyticsIndex): CardAnalytics {
  const radar = index.radarById.get(card.id) ?? computeVupRadarStats(card);
  const total = Math.max(1, index.total);
  const axisRanks = {} as Record<RadarAxisKey, AxisRankInfo>;

  for (const ax of RADAR_AXES) {
    const val = radar[ax.key];
    const list = index.axisLists[ax.key];
    axisRanks[ax.key] = {
      value: val,
      rank: list.length > 0 ? calcRank(list, val) : 1,
      total,
      percentile: list.length > 0 ? calcPercentile(list, val) : 50,
    };
  }

  return {
    fansPercentile: index.fansList.length > 0 ? calcPercentile(index.fansList, card.fans || 0) : 50,
    guardPercentile:
      index.guardList.length > 0 ? calcPercentile(index.guardList, card.guard || 0) : 50,
    radar,
    axisRanks,
    talents: deriveTalentTags(card, radar),
  };
}

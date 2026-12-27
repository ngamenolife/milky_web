import { GACHA_CONFIG, RARITY_ORDER, type Rarity } from "@/lib/gachaConfig";

export interface EconomyCardLike {
  id: string;
  uid: string;
  name: string;
  face: string;
  fans: number;
  room: number;
  guard?: number;
  sign?: string;
  rarity: Rarity;
  isSpecial?: boolean;
  isMilky?: boolean;
}

export type PackKind = "basic" | "theme" | "gold" | "sr_plus";

export interface TrayPack {
  uid: string;
  kind: PackKind;
  title: string;
  subtitle: string;
  cardCount: number;
  guaranteeMinRarity?: Rarity;
  themeFilter?: ShelfThemeId;
  createdAt: number;
}

export type ShelfThemeId =
  | "million_hall"
  | "rising_stars"
  | "guard_fleet"
  | "live_regulars"
  | "milky_galaxy"
  | "poet_sign";

export interface ShelfPackOffer {
  slotIndex: number;
  themeId: ShelfThemeId;
  title: string;
  subtitle: string;
  cardCount: number;
  badge: string;
  accent: string;
}

export interface OddsTable {
  SP: number;
  LR: number;
  UR: number;
  SSR: number;
  SR: number;
  R: number;
  N: number;
}

/** 升到下一级所需经验（10 经验起，逐级递增） */
export function expNeededForNextLevel(level: number): number {
  const lv = Math.max(1, Math.min(GACHA_CONFIG.MAX_LEVEL, Math.floor(level)));
  return GACHA_CONFIG.BASE_LEVEL_EXP + (lv - 1) * GACHA_CONFIG.EXP_STEP_PER_LEVEL;
}

/** 给定当前等级与经验，计算增加 deltaExp 后的新等级、剩余经验、升了多少级 */
export function applyExpGain(
  currentLevel: number,
  currentExp: number,
  deltaExp: number
): {
  level: number;
  exp: number;
  levelsGained: number;
  nextLevelExp: number;
} {
  let lv = Math.max(1, Math.min(GACHA_CONFIG.MAX_LEVEL, Math.floor(currentLevel)));
  let exp = Math.max(0, Math.floor(currentExp)) + Math.max(0, Math.floor(deltaExp));
  let gained = 0;

  while (lv < GACHA_CONFIG.MAX_LEVEL) {
    const need = expNeededForNextLevel(lv);
    if (exp < need) break;
    exp -= need;
    lv += 1;
    gained += 1;
  }
  if (lv >= GACHA_CONFIG.MAX_LEVEL) {
    exp = 0;
  }
  return {
    level: lv,
    exp,
    levelsGained: gained,
    nextLevelExp: expNeededForNextLevel(lv),
  };
}

/** 从历史总抽数估算初始经验与等级（用于旧版 v1 存档无损迁移） */
export function estimateLevelFromDraws(totalDraws: number): { level: number; exp: number } {
  const avgExpPerDraw = 2;
  const totalExp = Math.max(0, Math.floor(totalDraws)) * avgExpPerDraw;
  const res = applyExpGain(1, 0, totalExp);
  return { level: res.level, exp: res.exp };
}

/** Lv1 → Lv100 指数平滑插值概率表（百分数 0~100） */
export function getOddsForLevel(level: number, banner: "milky_up" | "standard"): OddsTable {
  const lv = Math.max(1, Math.min(GACHA_CONFIG.MAX_LEVEL, level));
  const t = (lv - 1) / (GACHA_CONFIG.MAX_LEVEL - 1);
  const expLerp = (a: number, b: number) => Number((a * Math.pow(b / a, t)).toFixed(3));

  const baseSP = expLerp(GACHA_CONFIG.ODDS_LV1.SP, GACHA_CONFIG.ODDS_LV100.SP);
  const SP = banner === "milky_up" ? Number((baseSP * GACHA_CONFIG.MILKY_UP_SP_MULT).toFixed(3)) : baseSP;
  const LR = expLerp(GACHA_CONFIG.ODDS_LV1.LR, GACHA_CONFIG.ODDS_LV100.LR);
  const UR = expLerp(GACHA_CONFIG.ODDS_LV1.UR, GACHA_CONFIG.ODDS_LV100.UR);
  const SSR = expLerp(GACHA_CONFIG.ODDS_LV1.SSR, GACHA_CONFIG.ODDS_LV100.SSR);
  const SR = expLerp(GACHA_CONFIG.ODDS_LV1.SR, GACHA_CONFIG.ODDS_LV100.SR);
  const R = GACHA_CONFIG.ODDS_LV1.R;
  const N = Number(Math.max(0, 100 - (SP + LR + UR + SSR + SR + R)).toFixed(3));

  return { SP, LR, UR, SSR, SR, R, N };
}

/** 计算十连（100pt）在给定等级与重复率下的期望分解返还积分 */
export function estimateTenPullPointReturn(level: number, duplicateRate: number): number {
  const odds = getOddsForLevel(level, "standard");
  const d = GACHA_CONFIG.DUP_DISMANTLE_POINTS;
  const regularEv =
    (odds.SP / 100) * d.SP +
    (odds.LR / 100) * d.LR +
    (odds.UR / 100) * d.UR +
    (odds.SSR / 100) * d.SSR +
    (odds.SR / 100) * d.SR +
    (odds.R / 100) * d.R +
    (odds.N / 100) * d.N;

  const srPlusSum = odds.SP + odds.LR + odds.UR + odds.SSR + odds.SR;
  const tenthEv =
    srPlusSum > 0
      ? ((odds.SP / srPlusSum) * d.SP +
          (odds.LR / srPlusSum) * d.LR +
          (odds.UR / srPlusSum) * d.UR +
          (odds.SSR / srPlusSum) * d.SSR +
          (odds.SR / srPlusSum) * d.SR)
      : d.SR;

  return Number((duplicateRate * (9 * regularEv + tenthEv)).toFixed(2));
}

/** 确定性伪随机数（用于全服同步货架生成） */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SHELF_THEMES: Array<Omit<ShelfPackOffer, "slotIndex">> = [
  {
    themeId: "million_hall",
    title: "殿堂星光主题包",
    subtitle: "高粉丝量人气 VUP 精选",
    cardCount: 3,
    badge: "人气3连",
    accent: "from-amber-500 to-rose-500",
  },
  {
    themeId: "rising_stars",
    title: "潜力学园应援包",
    subtitle: "宝藏成长型新星 VUP",
    cardCount: 3,
    badge: "潜力3连",
    accent: "from-sky-500 to-indigo-500",
  },
  {
    themeId: "guard_fleet",
    title: "大航海舰长礼盒",
    subtitle: "拥有活跃大航海守护的直播间",
    cardCount: 3,
    badge: "舰长3连",
    accent: "from-purple-500 to-pink-500",
  },
  {
    themeId: "live_regulars",
    title: "深夜电台直播包",
    subtitle: "常驻开播房间的勤奋主播",
    cardCount: 3,
    badge: "直播3连",
    accent: "from-emerald-500 to-teal-500",
  },
  {
    themeId: "milky_galaxy",
    title: "宇宙猫耳精选包",
    subtitle: "Milky 8周年宇宙巡礼卡组",
    cardCount: 3,
    badge: "猫耳3连",
    accent: "from-orange-500 to-pink-500",
  },
  {
    themeId: "poet_sign",
    title: "签名语录典藏包",
    subtitle: "带有个性签名愿望的 VUP",
    cardCount: 3,
    badge: "语录3连",
    accent: "from-fuchsia-500 to-violet-500",
  },
];

export function getShelfWindowIndex(nowMs: number): number {
  const intervalMs = GACHA_CONFIG.SHELF_REFRESH_MINUTES * 60_000;
  return Math.floor(nowMs / intervalMs);
}

export function getShelfResetRemainingSec(nowMs: number): number {
  const intervalMs = GACHA_CONFIG.SHELF_REFRESH_MINUTES * 60_000;
  const nextResetMs = (getShelfWindowIndex(nowMs) + 1) * intervalMs;
  return Math.max(0, Math.ceil((nextResetMs - nowMs) / 1000));
}

export function generateShelfOffers(windowIdx: number): ShelfPackOffer[] {
  const rand = mulberry32(windowIdx * 2654435761 + 808);
  const span = GACHA_CONFIG.SHELF_SLOT_MAX - GACHA_CONFIG.SHELF_SLOT_MIN + 1;
  const count = GACHA_CONFIG.SHELF_SLOT_MIN + Math.floor(rand() * span);
  const pool = [...SHELF_THEMES];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, count).map((item, slotIndex) => ({
    ...item,
    slotIndex,
  }));
}

/** 根据主题筛选对应卡池切片（若某主题不足则安全回退全池） */
export function filterPoolByTheme<T extends EconomyCardLike>(
  pool: T[],
  themeId?: ShelfThemeId
): T[] {
  if (!themeId || pool.length === 0) return pool;
  let matched: T[] = [];
  switch (themeId) {
    case "million_hall":
      matched = pool.filter((c) => c.fans >= 200_000);
      break;
    case "rising_stars":
      matched = pool.filter((c) => c.fans > 0 && c.fans < 100_000);
      break;
    case "guard_fleet":
      matched = pool.filter((c) => (c.guard || 0) > 0);
      break;
    case "live_regulars":
      matched = pool.filter((c) => c.room > 0);
      break;
    case "milky_galaxy":
      matched = pool.filter((c) => c.uid === "410741448" || c.rarity === "SR" || c.rarity === "SSR" || c.rarity === "R");
      break;
    case "poet_sign":
      matched = pool.filter((c) => Boolean(c.sign && c.sign.trim().length >= 8));
      break;
  }
  return matched.length >= 12 ? matched : pool;
}

/** 计算离线自然恢复后的基础卡包数与上次恢复锚点 */
export function computeRegenPacks(
  currentBasicPacks: number,
  lastRegenAtMs: number,
  nowMs: number
): { basicPacks: number; lastRegenAt: number; nextRegenSec: number } {
  const intervalMs = GACHA_CONFIG.PACK_REGEN_MINUTES * 60_000;
  const maxStored = GACHA_CONFIG.MAX_STORED_PACKS;
  const safePacks = Math.max(0, Math.floor(currentBasicPacks));
  const safeAnchor = lastRegenAtMs > 0 && lastRegenAtMs <= nowMs ? lastRegenAtMs : nowMs;

  if (safePacks >= maxStored) {
    return { basicPacks: safePacks, lastRegenAt: nowMs, nextRegenSec: 0 };
  }

  const elapsed = Math.max(0, nowMs - safeAnchor);
  const gained = Math.floor(elapsed / intervalMs);
  const nextPacks = Math.min(maxStored, safePacks + gained);

  if (nextPacks >= maxStored) {
    return { basicPacks: nextPacks, lastRegenAt: nowMs, nextRegenSec: 0 };
  }

  const newAnchor = safeAnchor + gained * intervalMs;
  const nextRegenSec = Math.max(1, Math.ceil((newAnchor + intervalMs - nowMs) / 1000));
  return { basicPacks: nextPacks, lastRegenAt: newAnchor, nextRegenSec };
}

/** 基于服务器校准时间获取 YYYY-MM-DD（东八区固定校准） */
export function getDayKeyCN(nowMs: number): string {
  const d = new Date(nowMs + 8 * 3600_000);
  return d.toISOString().slice(0, 10);
}

export function diffDaysCN(prevDay: string, curDay: string): number {
  if (!prevDay || !curDay) return 999;
  const a = Date.parse(`${prevDay}T00:00:00Z`);
  const b = Date.parse(`${curDay}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 999;
  return Math.round((b - a) / 86_400_000);
}

export function formatMmSs(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

export function rarityRankIndex(r: Rarity): number {
  return RARITY_ORDER.indexOf(r);
}

export function pickRarityWithFloor(
  odds: OddsTable,
  minRarity?: Rarity
): Rarity {
  const minIdx = minRarity ? rarityRankIndex(minRarity) : RARITY_ORDER.length - 1;
  const entries = RARITY_ORDER
    .filter((_, idx) => idx <= minIdx)
    .map((r) => [r, odds[r]] as [Rarity, number]);
  const total = entries.reduce((sum, [, w]) => sum + w, 0);
  if (total <= 0) return minRarity || "N";
  let r = Math.random() * total;
  for (const [rar, w] of entries) {
    r -= w;
    if (r <= 0) return rar;
  }
  return entries[entries.length - 1][0];
}

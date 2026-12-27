import type { ValidatedGachaSave } from "@/lib/gachaSafety";
import type { VupCard } from "@/lib/gachaTypes";

export type TrophyCategory =
  | "collection"
  | "streak"
  | "time"
  | "stats"
  | "shop"
  | "social";

export const TROPHY_CATEGORY_META: Record<
  TrophyCategory,
  { label: string; emoji: string }
> = {
  collection: { label: "收集", emoji: "📖" },
  streak: { label: "连击", emoji: "🔥" },
  time: { label: "时段", emoji: "⏰" },
  stats: { label: "数据", emoji: "📊" },
  shop: { label: "商店", emoji: "🛒" },
  social: { label: "社交", emoji: "🎁" },
};

export interface TrophyDef {
  id: string;
  category: TrophyCategory;
  title: string;
  description: string;
  icon: string;
  target: number;
  expReward: number;
  getProgress: (ctx: TrophyEvalContext) => number;
}

export interface TrophyEvalContext {
  save: ValidatedGachaSave;
  ownedCards: VupCard[];
  maxCopies: number;
  distinctRarities: number;
  maxOwnedFans: number;
  maxOwnedGuard: number;
  ownedRoomCount: number;
  ownedMilkyNormal: boolean;
  ownedMilkySp: boolean;
  highRarityCount: number; // SSR+
  ultraRarityCount: number; // UR+
  legendCount: number; // LR+
  timeSlotsBitmask: number;
  counters: Record<string, number>;
}

export interface TrophyStatus {
  def: TrophyDef;
  current: number;
  unlocked: boolean;
  unlockedAt?: number;
  ratio: number;
}

/** 东八区时段位掩码（0..7） */
export function getTimeSlotBit(nowMs: number): number {
  const d = new Date(nowMs + 8 * 3600_000);
  const hour = d.getUTCHours();
  const day = d.getUTCDay(); // 0 Sun, 6 Sat
  let mask = 0;
  if (hour >= 5 && hour < 8) mask |= 1 << 0; // 黎明 05-08
  else if (hour >= 8 && hour < 12) mask |= 1 << 1; // 早安 08-12
  else if (hour >= 12 && hour < 14) mask |= 1 << 2; // 午休 12-14
  else if (hour >= 14 && hour < 18) mask |= 1 << 3; // 下午茶 14-18
  else if (hour >= 18 && hour < 22) mask |= 1 << 4; // 黄金档 18-22
  else if (hour >= 22 || hour < 2) mask |= 1 << 5; // 深夜 22-02
  else mask |= 1 << 6; // 凌晨修仙 02-05
  if (day === 0 || day === 6) mask |= 1 << 7; // 周末
  return mask;
}

function countBits(n: number): number {
  let x = n >>> 0;
  let c = 0;
  while (x) {
    c += x & 1;
    x >>>= 1;
  }
  return c;
}

/** 60 个奖杯（收集 / 连击 / 时段 / 数据 / 商店 / 社交 各 10 个） */
export const TROPHY_DEFS: TrophyDef[] = [
  // === 1. 收集 (10) ===
  {
    id: "col_1",
    category: "collection",
    title: "初遇 VUP",
    description: "图鉴解锁第 1 张卡片",
    icon: "🌱",
    target: 1,
    expReward: 6,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_10",
    category: "collection",
    title: "小小收藏家",
    description: "图鉴累计解锁 10 张不同卡片",
    icon: "📘",
    target: 10,
    expReward: 12,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_30",
    category: "collection",
    title: "卡册满盈",
    description: "图鉴累计解锁 30 张不同卡片",
    icon: "📗",
    target: 30,
    expReward: 20,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_100",
    category: "collection",
    title: "百人斩推手",
    description: "图鉴累计解锁 100 张不同卡片",
    icon: "📕",
    target: 100,
    expReward: 40,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_300",
    category: "collection",
    title: "虚拟区百科",
    description: "图鉴累计解锁 300 张不同卡片",
    icon: "📚",
    target: 300,
    expReward: 80,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_600",
    category: "collection",
    title: "星海档案官",
    description: "图鉴累计解锁 600 张不同卡片",
    icon: "🏛️",
    target: 600,
    expReward: 120,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_1000",
    category: "collection",
    title: "千卡传奇",
    description: "图鉴累计解锁 1000 张不同卡片",
    icon: "👑",
    target: 1000,
    expReward: 200,
    getProgress: (c) => c.ownedCards.length,
  },
  {
    id: "col_milky",
    category: "collection",
    title: "宇宙猫耳族",
    description: "收集到 Milky_Vtuber 卡片",
    icon: "🐱",
    target: 1,
    expReward: 25,
    getProgress: (c) => (c.ownedMilkyNormal ? 1 : 0),
  },
  {
    id: "col_milky_sp",
    category: "collection",
    title: "8周年奇迹",
    description: "抽到 8 周年限定 SP 橘猫 Milky",
    icon: "🎂",
    target: 1,
    expReward: 150,
    getProgress: (c) => (c.ownedMilkySp ? 1 : 0),
  },
  {
    id: "col_rainbow",
    category: "collection",
    title: "七彩光谱",
    description: "同时拥有 5 种及以上不同稀有度卡片",
    icon: "🌈",
    target: 5,
    expReward: 45,
    getProgress: (c) => c.distinctRarities,
  },

  // === 2. 连击 (10) ===
  {
    id: "str_draw_1",
    category: "streak",
    title: "撕开第一包",
    description: "完成第 1 次抽卡",
    icon: "✂️",
    target: 1,
    expReward: 5,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_draw_10",
    category: "streak",
    title: "十连试水",
    description: "累计抽卡达到 10 抽",
    icon: "🎲",
    target: 10,
    expReward: 10,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_draw_50",
    category: "streak",
    title: "停不下来的手",
    description: "累计抽卡达到 50 抽",
    icon: "⚡",
    target: 50,
    expReward: 20,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_draw_100",
    category: "streak",
    title: "百抽老司机",
    description: "累计抽卡达到 100 抽",
    icon: "🔥",
    target: 100,
    expReward: 35,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_draw_300",
    category: "streak",
    title: "卡包粉碎机",
    description: "累计抽卡达到 300 抽",
    icon: "💥",
    target: 300,
    expReward: 60,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_draw_1000",
    category: "streak",
    title: "千抽传说",
    description: "累计抽卡达到 1000 抽",
    icon: "☄️",
    target: 1000,
    expReward: 150,
    getProgress: (c) => c.save.totalDraws,
  },
  {
    id: "str_batch_sr2",
    category: "streak",
    title: "紫气双响",
    description: "单次抽卡批次出 2 张及以上 SR+",
    icon: "💜",
    target: 2,
    expReward: 25,
    getProgress: (c) => c.counters.bestBatchSrPlus || 0,
  },
  {
    id: "str_batch_ssr2",
    category: "streak",
    title: "双黄蛋奇迹",
    description: "单次抽卡批次出 2 张及以上 SSR+",
    icon: "🍳",
    target: 2,
    expReward: 60,
    getProgress: (c) => c.counters.bestBatchSsrPlus || 0,
  },
  {
    id: "str_luck_300",
    category: "streak",
    title: "欧皇附体",
    description: "单次抽卡欧非指数突破 300",
    icon: "🌟",
    target: 300,
    expReward: 40,
    getProgress: (c) => c.counters.maxLuckIndex || 0,
  },
  {
    id: "str_ten_pull_5",
    category: "streak",
    title: "豪气十连",
    description: "累计完成 5 次十连抽",
    icon: "🎆",
    target: 5,
    expReward: 45,
    getProgress: (c) => c.counters.tenPullCount || 0,
  },

  // === 3. 时段 (10) ===
  {
    id: "time_dawn",
    category: "time",
    title: "晨曦早鸟",
    description: "在 05:00-08:00 之间抽过卡",
    icon: "🌅",
    target: 1,
    expReward: 15,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 0)) ? 1 : 0),
  },
  {
    id: "time_morning",
    category: "time",
    title: "元气早安",
    description: "在 08:00-12:00 之间抽过卡",
    icon: "☀️",
    target: 1,
    expReward: 10,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 1)) ? 1 : 0),
  },
  {
    id: "time_noon",
    category: "time",
    title: "午休摸鱼",
    description: "在 12:00-14:00 之间抽过卡",
    icon: "🍱",
    target: 1,
    expReward: 10,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 2)) ? 1 : 0),
  },
  {
    id: "time_afternoon",
    category: "time",
    title: "下午茶时光",
    description: "在 14:00-18:00 之间抽过卡",
    icon: "🍵",
    target: 1,
    expReward: 10,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 3)) ? 1 : 0),
  },
  {
    id: "time_evening",
    category: "time",
    title: "黄金档守候",
    description: "在 18:00-22:00 之间抽过卡",
    icon: "🌆",
    target: 1,
    expReward: 10,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 4)) ? 1 : 0),
  },
  {
    id: "time_night",
    category: "time",
    title: "深夜电台听众",
    description: "在 22:00-02:00 之间抽过卡",
    icon: "🌙",
    target: 1,
    expReward: 12,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 5)) ? 1 : 0),
  },
  {
    id: "time_witch",
    category: "time",
    title: "凌晨修仙党",
    description: "在 02:00-05:00 之间抽过卡",
    icon: "🦉",
    target: 1,
    expReward: 20,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 6)) ? 1 : 0),
  },
  {
    id: "time_weekend",
    category: "time",
    title: "周末狂欢",
    description: "在周六或周日抽过卡",
    icon: "🎉",
    target: 1,
    expReward: 12,
    getProgress: (c) => ((c.timeSlotsBitmask & (1 << 7)) ? 1 : 0),
  },
  {
    id: "time_all_slots",
    category: "time",
    title: "全天候巡礼",
    description: "在 4 个及以上不同时间段抽过卡",
    icon: "🕰️",
    target: 4,
    expReward: 35,
    getProgress: (c) => countBits(c.timeSlotsBitmask & 0x7f),
  },
  {
    id: "time_streak_7",
    category: "time",
    title: "七日不缺席",
    description: "连续登录达到 7 天",
    icon: "📅",
    target: 7,
    expReward: 50,
    getProgress: (c) => c.save.loginStreak,
  },

  // === 4. 数据 (10) ===
  {
    id: "stat_fans_1m",
    category: "stats",
    title: "百万殿堂见证",
    description: "拥有至少 1 张粉丝 ≥ 100 万的 VUP",
    icon: "💎",
    target: 1_000_000,
    expReward: 30,
    getProgress: (c) => c.maxOwnedFans,
  },
  {
    id: "stat_fans_3m",
    category: "stats",
    title: "顶流天花板",
    description: "拥有至少 1 张粉丝 ≥ 300 万的 VUP",
    icon: "🏆",
    target: 3_000_000,
    expReward: 50,
    getProgress: (c) => c.maxOwnedFans,
  },
  {
    id: "stat_guard_100",
    category: "stats",
    title: "百舰舰队",
    description: "拥有至少 1 张舰长 ≥ 100 的 VUP",
    icon: "⚓",
    target: 100,
    expReward: 25,
    getProgress: (c) => c.maxOwnedGuard,
  },
  {
    id: "stat_guard_1000",
    category: "stats",
    title: "千舰航母",
    description: "拥有至少 1 张舰长 ≥ 1000 的 VUP",
    icon: "🚢",
    target: 1000,
    expReward: 55,
    getProgress: (c) => c.maxOwnedGuard,
  },
  {
    id: "stat_ssr_5",
    category: "stats",
    title: "金光闪耀",
    description: "图鉴中拥有 5 张及以上 SSR+ 卡片",
    icon: "✨",
    target: 5,
    expReward: 35,
    getProgress: (c) => c.highRarityCount,
  },
  {
    id: "stat_ur_3",
    category: "stats",
    title: "幻彩收藏",
    description: "图鉴中拥有 3 张及以上 UR+ 卡片",
    icon: "🌠",
    target: 3,
    expReward: 50,
    getProgress: (c) => c.ultraRarityCount,
  },
  {
    id: "stat_lr_1",
    category: "stats",
    title: "传说降临",
    description: "图鉴中拥有至少 1 张 LR/SP 卡片",
    icon: "🐉",
    target: 1,
    expReward: 45,
    getProgress: (c) => c.legendCount,
  },
  {
    id: "stat_lv_10",
    category: "stats",
    title: "初阶大师",
    description: "玩家等级达到 Lv.10",
    icon: "⭐",
    target: 10,
    expReward: 30,
    getProgress: (c) => c.save.level,
  },
  {
    id: "stat_lv_30",
    category: "stats",
    title: "资深应援团长",
    description: "玩家等级达到 Lv.30",
    icon: "🌟",
    target: 30,
    expReward: 70,
    getProgress: (c) => c.save.level,
  },
  {
    id: "stat_dup_5",
    category: "stats",
    title: "单推真爱粉",
    description: "同一张卡片累计抽到 5 次以上",
    icon: "💞",
    target: 5,
    expReward: 25,
    getProgress: (c) => c.maxCopies,
  },

  // === 5. 商店 (10) ===
  {
    id: "shop_shelf_1",
    category: "shop",
    title: "零元购初体验",
    description: "在限时货架领取第 1 个免费主题包",
    icon: "🛍️",
    target: 1,
    expReward: 10,
    getProgress: (c) => c.counters.shelfClaims || 0,
  },
  {
    id: "shop_shelf_5",
    category: "shop",
    title: "货架扫荡者",
    description: "累计在限时货架领取 5 个主题包",
    icon: "🛒",
    target: 5,
    expReward: 22,
    getProgress: (c) => c.counters.shelfClaims || 0,
  },
  {
    id: "shop_shelf_20",
    category: "shop",
    title: "进货大王",
    description: "累计在限时货架领取 20 个主题包",
    icon: "📦",
    target: 20,
    expReward: 50,
    getProgress: (c) => c.counters.shelfClaims || 0,
  },
  {
    id: "shop_chest_1",
    category: "shop",
    title: "开启第一箱",
    description: "在商店打开第 1 个宝箱",
    icon: "🧰",
    target: 1,
    expReward: 10,
    getProgress: (c) => c.counters.chestsOpened || 0,
  },
  {
    id: "shop_chest_5",
    category: "shop",
    title: "寻宝猎人",
    description: "累计打开 5 个宝箱",
    icon: "🗝️",
    target: 5,
    expReward: 25,
    getProgress: (c) => c.counters.chestsOpened || 0,
  },
  {
    id: "shop_chest_20",
    category: "shop",
    title: "宝藏大亨",
    description: "累计打开 20 个宝箱",
    icon: "💰",
    target: 20,
    expReward: 60,
    getProgress: (c) => c.counters.chestsOpened || 0,
  },
  {
    id: "shop_gold_1",
    category: "shop",
    title: "黄金里程碑",
    description: "领取第 1 个 Lv.10 里程碑黄金包",
    icon: "🏅",
    target: 1,
    expReward: 35,
    getProgress: (c) => c.counters.milestoneClaims || 0,
  },
  {
    id: "shop_bundle_3",
    category: "shop",
    title: "补给常客",
    description: "累计领取 3 次免费基础包 ×5 补给",
    icon: "🔋",
    target: 3,
    expReward: 20,
    getProgress: (c) => c.counters.bundleClaims || 0,
  },
  {
    id: "shop_binder_2",
    category: "shop",
    title: "卡册扩容",
    description: "解锁 2 种及以上实体卡册规格",
    icon: "🗂️",
    target: 2,
    expReward: 25,
    getProgress: (c) => c.save.binderUnlocked.length,
  },
  {
    id: "shop_pts_1000",
    category: "shop",
    title: "积分小富翁",
    description: "当前持有积分达到 1000 pt",
    icon: "🪙",
    target: 1000,
    expReward: 30,
    getProgress: (c) => c.save.points,
  },

  // === 6. 社交 (10) ===
  {
    id: "soc_fav_1",
    category: "social",
    title: "心动单推",
    description: "收藏第 1 张最喜欢的 VUP 卡",
    icon: "❤️",
    target: 1,
    expReward: 8,
    getProgress: (c) => Object.keys(c.save.favorites || {}).length,
  },
  {
    id: "soc_fav_10",
    category: "social",
    title: "DD 宣言",
    description: "累计收藏 10 张 VUP 卡",
    icon: "💖",
    target: 10,
    expReward: 20,
    getProgress: (c) => Object.keys(c.save.favorites || {}).length,
  },
  {
    id: "soc_fav_30",
    category: "social",
    title: "博爱总推",
    description: "累计收藏 30 张 VUP 卡",
    icon: "💝",
    target: 30,
    expReward: 40,
    getProgress: (c) => Object.keys(c.save.favorites || {}).length,
  },
  {
    id: "soc_gift_create_1",
    category: "social",
    title: "慷慨赠礼",
    description: "生成第 1 个好友送卡码",
    icon: "🎀",
    target: 1,
    expReward: 18,
    getProgress: (c) => c.counters.giftsCreated || 0,
  },
  {
    id: "soc_gift_create_5",
    category: "social",
    title: "安利大使",
    description: "累计生成 5 个好友送卡码",
    icon: "📣",
    target: 5,
    expReward: 40,
    getProgress: (c) => c.counters.giftsCreated || 0,
  },
  {
    id: "soc_gift_claim_1",
    category: "social",
    title: "收到心意",
    description: "通过送卡码领取第 1 张好友赠卡",
    icon: "🎁",
    target: 1,
    expReward: 15,
    getProgress: (c) => c.counters.giftsClaimed || Object.keys(c.save.giftedCards || {}).length,
  },
  {
    id: "soc_gift_claim_5",
    category: "social",
    title: "人气交际花",
    description: "累计领取 5 张好友赠卡",
    icon: "🤝",
    target: 5,
    expReward: 35,
    getProgress: (c) => Math.max(c.counters.giftsClaimed || 0, Object.keys(c.save.giftedCards || {}).length),
  },
  {
    id: "soc_share_1",
    category: "social",
    title: "晒卡初体验",
    description: "分享战绩或保存分享长图 1 次",
    icon: "📤",
    target: 1,
    expReward: 12,
    getProgress: (c) => c.counters.sharesCount || 0,
  },
  {
    id: "soc_share_5",
    category: "social",
    title: "动态常客",
    description: "累计分享战绩或长图 5 次",
    icon: "📸",
    target: 5,
    expReward: 30,
    getProgress: (c) => c.counters.sharesCount || 0,
  },
  {
    id: "soc_save_card_1",
    category: "social",
    title: "高清珍藏",
    description: "在卡片详情页保存 1 次高清卡面 PNG",
    icon: "🖼️",
    target: 1,
    expReward: 15,
    getProgress: (c) => c.counters.cardSavesCount || 0,
  },
];

export function buildTrophyEvalContext(
  save: ValidatedGachaSave,
  pool: VupCard[]
): TrophyEvalContext {
  const byId = new Map(pool.map((c) => [c.id, c]));
  const ownedCards: VupCard[] = [];
  let maxCopies = 0;
  const raritySet = new Set<string>();
  let maxOwnedFans = 0;
  let maxOwnedGuard = 0;
  let ownedRoomCount = 0;
  let ownedMilkyNormal = false;
  let ownedMilkySp = false;
  let highRarityCount = 0;
  let ultraRarityCount = 0;
  let legendCount = 0;

  for (const [cardId, count] of Object.entries(save.owned || {})) {
    if (count <= 0) continue;
    if (count > maxCopies) maxCopies = count;
    const card = byId.get(cardId);
    if (!card) continue;
    ownedCards.push(card);
    raritySet.add(card.rarity);
    if (card.fans > maxOwnedFans) maxOwnedFans = card.fans;
    if ((card.guard || 0) > maxOwnedGuard) maxOwnedGuard = card.guard || 0;
    if (card.room > 0) ownedRoomCount += 1;
    if (card.id === "vup-410741448" || card.isMilky) ownedMilkyNormal = true;
    if (card.id === "sp-milky-8th" || card.rarity === "SP") ownedMilkySp = true;
    if (["SSR", "UR", "LR", "SP"].includes(card.rarity)) highRarityCount += 1;
    if (["UR", "LR", "SP"].includes(card.rarity)) ultraRarityCount += 1;
    if (["LR", "SP"].includes(card.rarity)) legendCount += 1;
  }

  return {
    save,
    ownedCards,
    maxCopies,
    distinctRarities: raritySet.size,
    maxOwnedFans,
    maxOwnedGuard,
    ownedRoomCount,
    ownedMilkyNormal,
    ownedMilkySp,
    highRarityCount,
    ultraRarityCount,
    legendCount,
    timeSlotsBitmask: save.trophyCounters?.timeSlotsBitmask || 0,
    counters: save.trophyCounters || {},
  };
}

export function evaluateTrophies(
  save: ValidatedGachaSave,
  pool: VupCard[],
  nowMs = Date.now()
): {
  statuses: TrophyStatus[];
  newlyUnlocked: TrophyDef[];
  totalExpReward: number;
  nextUnlockedMap: Record<string, number>;
  closestLocked: TrophyStatus[];
} {
  const ctx = buildTrophyEvalContext(save, pool);
  const existing = save.trophiesUnlocked || {};
  const nextUnlockedMap: Record<string, number> = { ...existing };
  const newlyUnlocked: TrophyDef[] = [];
  let totalExpReward = 0;

  const statuses: TrophyStatus[] = TROPHY_DEFS.map((def) => {
    const rawCurrent = Math.max(0, Math.floor(def.getProgress(ctx)));
    const wasUnlocked = Boolean(existing[def.id]);
    const isNowMet = rawCurrent >= def.target;
    if (!wasUnlocked && isNowMet) {
      nextUnlockedMap[def.id] = nowMs;
      newlyUnlocked.push(def);
      totalExpReward += def.expReward;
    }
    const unlocked = wasUnlocked || isNowMet;
    const current = unlocked ? def.target : Math.min(def.target, rawCurrent);
    const ratio = def.target > 0 ? Math.min(1, current / def.target) : 0;
    return {
      def,
      current,
      unlocked,
      unlockedAt: nextUnlockedMap[def.id],
      ratio,
    };
  });

  const closestLocked = statuses
    .filter((s) => !s.unlocked)
    .sort((a, b) => {
      if (b.ratio !== a.ratio) return b.ratio - a.ratio;
      return a.def.target - b.def.target;
    })
    .slice(0, 3);

  return {
    statuses,
    newlyUnlocked,
    totalExpReward,
    nextUnlockedMap,
    closestLocked,
  };
}

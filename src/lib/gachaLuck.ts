import type { Rarity } from "@/lib/gachaConfig";
import { getOddsForLevel } from "@/lib/gachaEconomy";

export const RARITY_LUCK_WEIGHT: Record<Rarity, number> = {
  N: 1,
  R: 3,
  SR: 12,
  SSR: 40,
  UR: 120,
  LR: 300,
  SP: 800,
};

export interface LuckReport {
  /** 欧非指数：100 为当前等级期望平均线，>100 为欧，<100 为非 */
  index: number;
  actualScore: number;
  expectedScore: number;
  tierTitle: string;
  tierEmoji: string;
  tierClass: string;
  comment: string;
}

export function getExpectedScorePerCard(
  level: number,
  banner: "milky_up" | "standard"
): number {
  const odds = getOddsForLevel(level, banner);
  const w = RARITY_LUCK_WEIGHT;
  return (
    (odds.SP / 100) * w.SP +
    (odds.LR / 100) * w.LR +
    (odds.UR / 100) * w.UR +
    (odds.SSR / 100) * w.SSR +
    (odds.SR / 100) * w.SR +
    (odds.R / 100) * w.R +
    (odds.N / 100) * w.N
  );
}

/** 计算单次抽卡批次（1/3/10连）的欧非指数与趣味评级 */
export function computeLuckIndex(
  rarities: Rarity[],
  level: number,
  banner: "milky_up" | "standard"
): LuckReport {
  if (rarities.length === 0) {
    return {
      index: 100,
      actualScore: 0,
      expectedScore: 0,
      tierTitle: "蓄势待发",
      tierEmoji: "🎴",
      tierClass: "bg-stone-100 text-stone-700 dark:bg-slate-800 dark:text-slate-200",
      comment: "还没开包，欧气正在积攒中！",
    };
  }

  const actualScore = rarities.reduce((sum, r) => sum + RARITY_LUCK_WEIGHT[r], 0);
  const perCardExpected = Math.max(0.5, getExpectedScorePerCard(level, banner));
  const expectedScore = Number((perCardExpected * rarities.length).toFixed(2));
  const rawIndex = Math.round((actualScore / expectedScore) * 100);
  const index = Math.max(10, Math.min(9999, rawIndex));

  if (index >= 800 || rarities.includes("SP")) {
    return {
      index,
      actualScore,
      expectedScore,
      tierTitle: "宇宙天选欧皇",
      tierEmoji: "👑",
      tierClass: "bg-gradient-to-r from-orange-500 via-pink-500 to-amber-400 text-white",
      comment: "这手气已经突破大气层，建议立刻截图发 B 站动态炫耀！",
    };
  }
  if (index >= 350) {
    return {
      index,
      actualScore,
      expectedScore,
      tierTitle: "欧气爆棚",
      tierEmoji: "🌟",
      tierClass: "bg-gradient-to-r from-amber-500 to-rose-500 text-white",
      comment: "金光闪瞎双眼，今日份的幸运值直接拉满！",
    };
  }
  if (index >= 160) {
    return {
      index,
      actualScore,
      expectedScore,
      tierTitle: "小红手欧皇",
      tierEmoji: "✨",
      tierClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
      comment: "远超当前等级期望值，稳赚不亏！",
    };
  }
  if (index >= 85) {
    return {
      index,
      actualScore,
      expectedScore,
      tierTitle: "稳健凡人线",
      tierEmoji: "🍀",
      tierClass: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
      comment: "中规中矩，欧气守恒定律正在生效。",
    };
  }
  if (index >= 55) {
    return {
      index,
      actualScore,
      expectedScore,
      tierTitle: "略显非酋",
      tierEmoji: "🌧️",
      tierClass: "bg-indigo-500/15 text-indigo-700 dark:text-indigo-300",
      comment: "别灰心，正在为下一发大金垫保底！",
    };
  }
  return {
    index,
    actualScore,
    expectedScore,
    tierTitle: "非洲大酋长",
    tierEmoji: "🗿",
    tierClass: "bg-stone-200 text-stone-700 dark:bg-slate-800 dark:text-slate-300",
    comment: "极致非气也是稀有成就，快去领商店免费包转运！",
  };
}

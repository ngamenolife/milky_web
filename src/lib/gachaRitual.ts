import { RARITY_ORDER, type Rarity } from "@/lib/gachaConfig";

export type RitualPhase = "idle" | "tearing" | "revealing" | "summary";

export interface RitualCardLike {
  rarity: Rarity;
}

/** 按稀有度从低到高排序（N → R → SR → SSR → UR → LR → SP），高稀有压轴 */
export function sortCardsForReveal<T extends { card: RitualCardLike }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) => RARITY_ORDER.indexOf(b.card.rarity) - RARITY_ORDER.indexOf(a.card.rarity)
  );
}

export interface TierVisualSpec {
  glowRgba: string;
  ringClass: string;
  stageBgClass: string;
  cardBackBgClass: string;
  preFlipPauseMs: number;
  vibratePattern: number | number[] | null;
}

export function getTierVisualSpec(rarity: Rarity, reducedMotion = false): TierVisualSpec {
  const m = reducedMotion ? 0.25 : 1;
  switch (rarity) {
    case "SP":
      return {
        glowRgba: "rgba(249,115,22,0.92)",
        ringClass: "border-orange-300/70",
        stageBgClass: "from-orange-950 via-rose-950 to-amber-950",
        cardBackBgClass: "from-orange-400 via-pink-500 to-amber-400",
        preFlipPauseMs: Math.round(720 * m),
        vibratePattern: [45, 35, 45, 35, 95],
      };
    case "LR":
      return {
        glowRgba: "rgba(217,70,239,0.9)",
        ringClass: "border-fuchsia-300/65",
        stageBgClass: "from-slate-950 via-fuchsia-950 to-indigo-950",
        cardBackBgClass: "from-rose-500 via-fuchsia-500 to-indigo-500",
        preFlipPauseMs: Math.round(650 * m),
        vibratePattern: [40, 40, 85],
      };
    case "UR":
      return {
        glowRgba: "rgba(244,63,94,0.88)",
        ringClass: "border-rose-300/60",
        stageBgClass: "from-slate-950 via-rose-950 to-amber-950",
        cardBackBgClass: "from-amber-400 via-rose-500 to-sky-400",
        preFlipPauseMs: Math.round(600 * m),
        vibratePattern: [35, 35, 70],
      };
    case "SSR":
      return {
        glowRgba: "rgba(250,204,21,0.88)",
        ringClass: "border-amber-300/60",
        stageBgClass: "from-stone-950 via-amber-950/90 to-stone-900",
        cardBackBgClass: "from-yellow-300 via-amber-500 to-yellow-600",
        // 明确 0.5 秒闪金停顿后翻转
        preFlipPauseMs: reducedMotion ? 120 : 500,
        vibratePattern: 45,
      };
    case "SR":
      return {
        glowRgba: "rgba(168,85,247,0.75)",
        ringClass: "border-purple-300/50",
        stageBgClass: "from-slate-900 via-purple-950/85 to-slate-900",
        cardBackBgClass: "from-violet-500 via-purple-600 to-slate-700",
        preFlipPauseMs: reducedMotion ? 60 : 180,
        vibratePattern: null,
      };
    case "R":
      return {
        glowRgba: "rgba(56,189,248,0.65)",
        ringClass: "border-sky-300/40",
        stageBgClass: "from-slate-900 via-slate-900 to-sky-950/70",
        cardBackBgClass: "from-sky-400 to-blue-600",
        preFlipPauseMs: 0,
        vibratePattern: null,
      };
    case "N":
    default:
      return {
        glowRgba: "rgba(148,163,184,0.55)",
        ringClass: "border-slate-300/35",
        stageBgClass: "from-slate-900 via-slate-900 to-stone-900",
        cardBackBgClass: "from-stone-400 to-slate-600",
        preFlipPauseMs: 0,
        vibratePattern: null,
      };
  }
}

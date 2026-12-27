import type { Rarity } from "@/lib/gachaConfig";

export interface VupCard {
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

export interface PoolPayload {
  updatedAt: string;
  total: number;
  stats: Record<string, number>;
  cards: VupCard[];
}

export const RARITY_META: Record<
  Rarity,
  {
    label: string;
    frame: string;
    badge: string;
    line: string;
    footer: string;
    packBg: string;
    packGlow: string;
    ptBonus: number;
    hex: string;
    hexEnd: string;
  }
> = {
  SP: {
    label: "SP",
    frame: "from-orange-400 via-pink-500 to-amber-400",
    badge: "bg-gradient-to-br from-orange-500 via-pink-500 to-amber-400 text-white",
    line: "bg-gradient-to-r from-orange-400 via-pink-500 to-amber-400",
    footer: "bg-gradient-to-r from-orange-500 via-pink-500 to-amber-500 text-white",
    packBg: "from-orange-500 via-pink-600 to-amber-600",
    packGlow: "rgba(249,115,22,0.85)",
    ptBonus: 88,
    hex: "#f97316",
    hexEnd: "#ec4899",
  },
  LR: {
    label: "LR",
    frame: "from-rose-500 via-fuchsia-500 to-indigo-500",
    badge: "bg-gradient-to-br from-rose-500 via-fuchsia-500 to-indigo-500 text-white",
    line: "bg-gradient-to-r from-rose-500 via-fuchsia-500 to-indigo-500",
    footer: "bg-gradient-to-r from-rose-500 via-fuchsia-600 to-indigo-600 text-white",
    packBg: "from-rose-600 via-fuchsia-700 to-indigo-900",
    packGlow: "rgba(217,70,239,0.85)",
    ptBonus: 50,
    hex: "#f43f5e",
    hexEnd: "#6366f1",
  },
  UR: {
    label: "UR",
    frame: "from-amber-400 via-orange-500 to-rose-500",
    badge: "bg-gradient-to-br from-amber-400 to-rose-500 text-white",
    line: "bg-gradient-to-r from-amber-400 to-rose-500",
    footer: "bg-gradient-to-r from-amber-500 to-rose-500 text-white",
    packBg: "from-amber-500 via-orange-600 to-rose-800",
    packGlow: "rgba(245,158,11,0.8)",
    ptBonus: 30,
    hex: "#f59e0b",
    hexEnd: "#f43f5e",
  },
  SSR: {
    label: "SSR",
    frame: "from-yellow-300 via-amber-400 to-yellow-500",
    badge: "bg-gradient-to-br from-amber-400 to-yellow-600 text-white",
    line: "bg-amber-400",
    footer: "bg-amber-500 text-white",
    packBg: "from-amber-500 via-yellow-600 to-amber-900",
    packGlow: "rgba(251,191,36,0.8)",
    ptBonus: 20,
    hex: "#eab308",
    hexEnd: "#d97706",
  },
  SR: {
    label: "SR",
    frame: "from-violet-400 via-purple-500 to-fuchsia-400",
    badge: "bg-gradient-to-br from-violet-500 to-purple-600 text-white",
    line: "bg-purple-500",
    footer: "bg-gradient-to-r from-violet-500 to-purple-600 text-white",
    packBg: "from-purple-600 via-violet-700 to-purple-950",
    packGlow: "rgba(168,85,247,0.8)",
    ptBonus: 14,
    hex: "#8b5cf6",
    hexEnd: "#a855f7",
  },
  R: {
    label: "R",
    frame: "from-sky-300 via-blue-400 to-cyan-400",
    badge: "bg-gradient-to-br from-sky-400 to-blue-600 text-white",
    line: "bg-sky-400",
    footer: "bg-gradient-to-r from-sky-500 to-blue-500 text-white",
    packBg: "from-sky-500 via-blue-700 to-slate-900",
    packGlow: "rgba(56,189,248,0.75)",
    ptBonus: 11,
    hex: "#0ea5e9",
    hexEnd: "#2563eb",
  },
  N: {
    label: "N",
    frame: "from-stone-300 via-slate-300 to-stone-400",
    badge: "bg-stone-500 text-white",
    line: "bg-stone-300",
    footer: "bg-stone-500 text-white",
    packBg: "from-slate-500 via-slate-700 to-slate-900",
    packGlow: "rgba(148,163,184,0.65)",
    ptBonus: 10,
    hex: "#78716c",
    hexEnd: "#57534e",
  },
};

export function fmtFans(n: number, isJa = false): string {
  if (!n) return "--";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}${isJa ? "万人" : "万"}`;
  return `${n.toLocaleString()}${isJa ? "人" : ""}`;
}

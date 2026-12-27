import type { Rarity } from "@/lib/gachaConfig";
import { computeVupRadarStats, deriveTalentTags } from "@/lib/gachaStats";
import type { VupCard } from "@/lib/gachaTypes";
import {
  SKILL_BY_ID,
  computeTalentCombatModifiers,
  getDefaultSkillLoadout,
  type CardBuildProfile,
  type RolledTalent,
  type UnitSkillLoadout,
} from "@/lib/gachaTalents";

/** 3 人小队总费用上限（借鉴《虚环》天平赛 / 中继空间费用池，防止无脑塞 3 张 SP/LR） */
export const PVP_MAX_TEAM_COST = 12;
export const PVP_TEAM_SIZE = 3;
export const PVP_MAX_PROTOCOLS = 2;
export const PVP_ROUNDS = 3;

export const RARITY_PVP_COST: Record<Rarity, number> = {
  N: 1,
  R: 1,
  SR: 2,
  SSR: 3,
  UR: 4,
  LR: 5,
  SP: 6,
};

/** 温和的总能力预算：SP 仅比 N 高约 25%，配合升星、芯盒相邻心得卡与克制链，低稀有度高星卡完全可掀翻高稀有度低星卡 */
export const RARITY_STAT_BUDGET: Record<Rarity, number> = {
  N: 360,
  R: 376,
  SR: 392,
  SSR: 408,
  UR: 424,
  LR: 440,
  SP: 452,
};

export type PvpStrategy = "break" | "guard" | "crit" | "evade";

export const STRATEGY_META: Record<
  PvpStrategy,
  { label: string; emoji: string; counters: PvpStrategy; shortDesc: string; colorClass: string }
> = {
  break: {
    label: "破招",
    emoji: "⚔️",
    counters: "guard",
    shortDesc: "克制格挡 · 撕裂护盾",
    colorClass: "border-rose-300 bg-rose-50 text-rose-700",
  },
  guard: {
    label: "格挡",
    emoji: "🛡️",
    counters: "crit",
    shortDesc: "克制会心 · 减伤反击",
    colorClass: "border-sky-300 bg-sky-50 text-sky-700",
  },
  crit: {
    label: "会心",
    emoji: "💥",
    counters: "evade",
    shortDesc: "克制闪避 · 精准爆发",
    colorClass: "border-amber-300 bg-amber-50 text-amber-700",
  },
  evade: {
    label: "闪避",
    emoji: "💨",
    counters: "break",
    shortDesc: "克制破招 · 灵动抢先",
    colorClass: "border-emerald-300 bg-emerald-50 text-emerald-700",
  },
};

export const STRATEGY_ORDER: PvpStrategy[] = ["break", "guard", "crit", "evade"];

/** 《虚环》角色战术风格（实机 16:20：中坚 / 破军 / 贪狼） */
export type TacticalStyle = "zhongjian" | "pojun" | "tanlang";

export const TACTICAL_STYLE_META: Record<
  TacticalStyle,
  { label: string; emoji: string; desc: string; preferredStrategy: PvpStrategy; badgeClass: string }
> = {
  zhongjian: {
    label: "中坚",
    emoji: "🛡️",
    desc: "稳守回盾 · 格挡 +18% · 护盾增幅",
    preferredStrategy: "guard",
    badgeClass: "bg-sky-100 text-sky-700",
  },
  pojun: {
    label: "破军",
    emoji: "⚔️",
    desc: "强攻破盾 · 破招 +20% · 穿透 +20%",
    preferredStrategy: "break",
    badgeClass: "bg-rose-100 text-rose-700",
  },
  tanlang: {
    label: "贪狼",
    emoji: "⚡",
    desc: "灵动追击 · 会心/闪避 +14% · 充能加速",
    preferredStrategy: "crit",
    badgeClass: "bg-amber-100 text-amber-800",
  },
};

/** 《虚环》战前「芯盒」心得卡（实机 13:20 / 13:40） */
export type MindCardId =
  | "angel_step"
  | "stereo_defense"
  | "burn_boats"
  | "power_stance"
  | "chain_tempo"
  | "underdog_core";

export interface MindCardDef {
  id: MindCardId;
  name: string;
  emoji: string;
  triggerCount: number;
  desc: string;
  colorClass: string;
}

export const MIND_CARDS: MindCardDef[] = [
  {
    id: "angel_step",
    name: "天使舞步",
    emoji: "🪽",
    triggerCount: 3,
    desc: "相邻角色闪避/连击充能加快，满 3 层触发连环反击",
    colorClass: "border-emerald-300 bg-emerald-50 text-emerald-800",
  },
  {
    id: "stereo_defense",
    name: "立体防御",
    emoji: "🛡️",
    triggerCount: 2,
    desc: "为相邻角色提供开局 +260 护盾与回合减伤",
    colorClass: "border-sky-300 bg-sky-50 text-sky-800",
  },
  {
    id: "burn_boats",
    name: "破釜沉舟",
    emoji: "🔥",
    triggerCount: 2,
    desc: "同接 < 55% 时相邻角色伤害与大招倍率 +22%",
    colorClass: "border-rose-300 bg-rose-50 text-rose-800",
  },
  {
    id: "power_stance",
    name: "力量攻防",
    emoji: "💪",
    triggerCount: 3,
    desc: "相邻角色全四维面板 +10%，稳定抬高拼点下限",
    colorClass: "border-amber-300 bg-amber-50 text-amber-800",
  },
  {
    id: "chain_tempo",
    name: "连协节拍",
    emoji: "⚡",
    triggerCount: 3,
    desc: "相邻角色追击率 +20%，大招充能速度 +22%",
    colorClass: "border-purple-300 bg-purple-50 text-purple-800",
  },
  {
    id: "underdog_core",
    name: "草根逆袭",
    emoji: "🌱",
    triggerCount: 2,
    desc: "总 Cost ≤ 9 时相邻角色全四维 +15%，专克土豪阵",
    colorClass: "border-lime-300 bg-lime-50 text-lime-800",
  },
];

/** 芯盒 4 个心得插槽与 01/02/03 号位角色的相邻拓扑（贴着谁就给谁加 Buff） */
export interface CoreBoxSlot {
  slotId: string;
  label: string;
  adjacentUnits: number[]; // 0, 1, 2 对应 01/02/03 号位
}

export const CORE_BOX_SLOTS: CoreBoxSlot[] = [
  { slotId: "slot_a", label: "左侧槽 (贴 01+02)", adjacentUnits: [0, 1] },
  { slotId: "slot_b", label: "核心槽 (贴 01+02+03)", adjacentUnits: [0, 1, 2] },
  { slotId: "slot_c", label: "右侧槽 (贴 02+03)", adjacentUnits: [1, 2] },
  { slotId: "slot_d", label: "前锋槽 (专精 01)", adjacentUnits: [0] },
];

export type MechanicTag = "shield" | "followup" | "suppress" | "burst";

export const MECHANIC_META: Record<
  MechanicTag,
  { label: string; emoji: string; desc: string; badgeClass: string }
> = {
  shield: {
    label: "回盾",
    emoji: "🛡️",
    desc: "行动后为全队补充同接护盾，稳住血线",
    badgeClass: "bg-sky-100 text-sky-700",
  },
  followup: {
    label: "追击",
    emoji: "⚡",
    desc: "行动后触发连协追击，拉满回合出手次数",
    badgeClass: "bg-amber-100 text-amber-800",
  },
  suppress: {
    label: "压制",
    emoji: "🧊",
    desc: "削减敌方护盾并叠加易伤，克制铁桶阵",
    badgeClass: "bg-indigo-100 text-indigo-700",
  },
  burst: {
    label: "穿透",
    emoji: "🔥",
    desc: "无视部分护盾直伤同接，擅长终结残血",
    badgeClass: "bg-rose-100 text-rose-700",
  },
};

export type ProtocolId =
  | "first_strike"
  | "star_barrier"
  | "chain_link"
  | "shield_breaker"
  | "underdog_spirit"
  | "last_stand";

export interface PvpProtocol {
  id: ProtocolId;
  name: string;
  emoji: string;
  desc: string;
}

export const PVP_PROTOCOLS: PvpProtocol[] = [
  {
    id: "first_strike",
    name: "三角进攻",
    emoji: "📐",
    desc: "全队拼点战力 +12%，1/2/3 号位接力充能加速",
  },
  {
    id: "star_barrier",
    name: "星光护盾",
    emoji: "✨",
    desc: "开局全队获得 420 点初始同接护盾，防速攻秒杀",
  },
  {
    id: "chain_link",
    name: "连协追击",
    emoji: "⚡",
    desc: "全队追击触发概率 +25%，追击伤害 +15%",
  },
  {
    id: "shield_breaker",
    name: "破盾穿刺",
    emoji: "🗡️",
    desc: "全队攻击额外无视 30% 护盾，专克回盾铁桶流",
  },
  {
    id: "underdog_spirit",
    name: "草根逆袭",
    emoji: "🌱",
    desc: "队伍总 Cost ≤ 9 时，全队四维 +14% 且同接上限 +12%",
  },
  {
    id: "last_stand",
    name: "绝境翻盘",
    emoji: "🔥",
    desc: "我方同接低于 50% 时，全队伤害与拼点战力 +20%",
  },
];

export type RoundGoalType = "damage" | "shield" | "combo" | "pressure";

export const ROUND_GOAL_META: Record<RoundGoalType, { label: string; emoji: string; desc: string }> = {
  damage: { label: "火力压制", emoji: "💥", desc: "本回合造成总伤害更高者得 1 爆点" },
  shield: { label: "警备护盾", emoji: "🛡️", desc: "本回合累计护盾/减伤更高者得 1 爆点" },
  combo: { label: "连协演武", emoji: "⚡", desc: "本回合有效出手/追击次数更多者得 1 爆点" },
  pressure: { label: "嘲讽压制", emoji: "🎯", desc: "本回合拼点胜势+压制得分更高者得 1 爆点" },
};

export type AiTendency = "aggressive" | "fortress" | "counter" | "balanced";

export const AI_TENDENCY_META: Record<AiTendency, { label: string; hint: string; badgeClass: string }> = {
  aggressive: {
    label: "破军强攻型",
    hint: "高概率打「破招 / 会心」，用「贪狼闪避 / 中坚格挡」可精准反制",
    badgeClass: "bg-rose-100 text-rose-700",
  },
  fortress: {
    label: "中坚铁桶型",
    hint: "高盾防反偏好「格挡」，用「破军破招」可撕开防线",
    badgeClass: "bg-sky-100 text-sky-700",
  },
  counter: {
    label: "贪狼反击型",
    hint: "偏好「闪避 / 连击」打节奏差，用「会心 / 格挡」压制",
    badgeClass: "bg-emerald-100 text-emerald-700",
  },
  balanced: {
    label: "均衡阵型",
    hint: "按自身最高四维动态出招，注意观察对手面板与芯盒",
    badgeClass: "bg-amber-100 text-amber-800",
  },
};

export interface PvpUnit {
  card: VupCard;
  stars: number;
  cost: number;
  hpContribution: number;
  stats: Record<PvpStrategy, number>;
  mechanic: MechanicTag;
  talentTags: string[];
  style: TacticalStyle;
  adjacentMindCards: MindCardId[];
  skills: UnitSkillLoadout;
  talents: RolledTalent[];
  talentBonusPct: number;
  destiny?: string;
  voiceRoot?: string;
  origin?: string;
}

export interface PvpTeamSnapshot {
  name: string;
  rating: number;
  units: PvpUnit[];
  protocols: ProtocolId[];
  mindCards: Record<string, MindCardId>;
  totalCost: number;
  maxHp: number;
  teamStats: Record<PvpStrategy, number>;
  tendency?: AiTendency;
}

/** 实时演武原子事件（驱动霓虹舞台冲刺/闪避/护盾/大招特写动画） */
export interface BattleEvent {
  round: number;
  timeSec: number; // 55 -> 0 实时倒计时刻度
  type: "CLASH" | "SKILL" | "FOLLOW_UP" | "SHIELD" | "SUPPRESS" | "ULTIMATE" | "TAG_SWITCH" | "KO" | "ROUND_POINT";
  side: "player" | "enemy" | "system";
  actorIndex?: number; // 0, 1, 2
  actorName?: string;
  text: string;
  value?: number;
  absorbed?: number;
  playerHp: number;
  enemyHp: number;
  playerShield: number;
  enemyShield: number;
  playerUlt: number; // 0..100
  enemyUlt: number; // 0..100
  mindCardTrigger?: { name: string; count: number; max: number };
  skillName?: string;
  skillSlot?: "ultimate" | "active" | "passive";
  healValue?: number;
}

export interface RoundSummary {
  round: number;
  goal: RoundGoalType;
  playerStrategy: PvpStrategy;
  enemyStrategy: PvpStrategy;
  clashWinner: "player" | "enemy" | "draw";
  playerClashPower: number;
  enemyClashPower: number;
  playerGoalScore: number;
  enemyGoalScore: number;
  pointWinner: "player" | "enemy" | "draw";
  playerHpAfter: number;
  enemyHpAfter: number;
  playerShieldAfter: number;
  enemyShieldAfter: number;
  koWinner: "player" | "enemy" | null;
  events: BattleEvent[];
}

export interface UnitContribution {
  cardId: string;
  name: string;
  rarity: Rarity;
  damage: number;
  shield: number;
  followUps: number;
}

export interface BattleState {
  seed: number;
  playerTeam: PvpTeamSnapshot;
  enemyTeam: PvpTeamSnapshot;
  roundGoals: [RoundGoalType, RoundGoalType, RoundGoalType];
  currentRound: number;
  playerHp: number;
  enemyHp: number;
  playerShield: number;
  enemyShield: number;
  playerUlt: number;
  enemyUlt: number;
  playerDebuff: number;
  enemyDebuff: number;
  playerUnyieldingUsed?: boolean;
  enemyUnyieldingUsed?: boolean;
  playerPoints: number;
  enemyPoints: number;
  rounds: RoundSummary[];
  contributions: Record<string, UnitContribution>;
  finished: boolean;
  winner: "player" | "enemy" | "draw" | null;
  winReason: "KO" | "BURST_POINTS" | "HP_TIEBREAK" | null;
  diagnosisHeadline: string;
  diagnosisDetail: string;
}

export interface TierInfo {
  id: "street" | "balance" | "qualifier" | "apex";
  name: string;
  emoji: string;
  minRating: number;
  badgeClass: string;
}

export const PVP_TIERS: TierInfo[] = [
  { id: "street", name: "街区赛", emoji: "🥉", minRating: 0, badgeClass: "bg-stone-100 text-stone-700" },
  { id: "balance", name: "天平赛", emoji: "⚖️", minRating: 1100, badgeClass: "bg-sky-100 text-sky-700" },
  { id: "qualifier", name: "资格赛", emoji: "🏅", minRating: 1300, badgeClass: "bg-amber-100 text-amber-800" },
  { id: "apex", name: "巅峰赛", emoji: "👑", minRating: 1550, badgeClass: "bg-gradient-to-r from-amber-500 to-rose-500 text-white" },
];

export function getPvpTier(rating: number): TierInfo {
  for (let i = PVP_TIERS.length - 1; i >= 0; i--) {
    if (rating >= PVP_TIERS[i].minRating) return PVP_TIERS[i];
  }
  return PVP_TIERS[0];
}

export function getCardStars(copies: number): number {
  if (copies >= 12) return 5;
  if (copies >= 7) return 4;
  if (copies >= 4) return 3;
  if (copies >= 2) return 2;
  return 1;
}

export function createSeededRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getCounterMultiplier(mine: PvpStrategy, enemy: PvpStrategy): number {
  if (STRATEGY_META[mine].counters === enemy) return 1.3;
  if (STRATEGY_META[enemy].counters === mine) return 0.75;
  return 1.0;
}

export function buildPvpUnit(
  card: VupCard,
  copies = 1,
  style: TacticalStyle = "zhongjian",
  adjacentMindCards: MindCardId[] = [],
  buildProfile?: CardBuildProfile
): PvpUnit {
  const stars = getCardStars(copies);
  const starMult = 1 + (stars - 1) * 0.03;
  const budget = Math.round((RARITY_STAT_BUDGET[card.rarity] || 360) * starMult);

  const radar = computeVupRadarStats(card);
  const pop = radar.popularity ?? 55;
  const fan = radar.devotion ?? 55;
  const sen = radar.seniority ?? 55;
  const dil = radar.diligence ?? 55;
  const sng = radar.singing ?? 55;
  const cht = radar.talkative ?? 55;

  const rawBreak = pop * 0.55 + dil * 0.45;
  const rawGuard = fan * 0.55 + sen * 0.45;
  const rawCrit = sng * 0.6 + pop * 0.4;
  const rawEvade = cht * 0.6 + dil * 0.4;
  const rawSum = Math.max(1, rawBreak + rawGuard + rawCrit + rawEvade);

  const stats: Record<PvpStrategy, number> = {
    break: Math.max(60, Math.round((rawBreak / rawSum) * budget)),
    guard: Math.max(60, Math.round((rawGuard / rawSum) * budget)),
    crit: Math.max(60, Math.round((rawCrit / rawSum) * budget)),
    evade: Math.max(60, Math.round((rawEvade / rawSum) * budget)),
  };

  // 战术风格微调
  if (style === "zhongjian") stats.guard = Math.round(stats.guard * 1.18);
  else if (style === "pojun") stats.break = Math.round(stats.break * 1.2);
  else if (style === "tanlang") {
    stats.crit = Math.round(stats.crit * 1.12);
    stats.evade = Math.round(stats.evade * 1.12);
  }

  // 芯盒相邻心得卡加成
  if (adjacentMindCards.includes("power_stance")) {
    stats.break = Math.round(stats.break * 1.1);
    stats.guard = Math.round(stats.guard * 1.1);
    stats.crit = Math.round(stats.crit * 1.1);
    stats.evade = Math.round(stats.evade * 1.1);
  }

  const hpBase =
    800 +
    Math.log10(Math.max(1000, card.fans || 1000)) * 220 +
    Math.log10(Math.max(1, (card.guard || 0) + 1)) * 90;
  const hpContribution = Math.round(hpBase * (1 + (stars - 1) * 0.025));

  const pairs: Array<[PvpStrategy, MechanicTag]> = [
    ["guard", "shield"],
    ["evade", "followup"],
    ["break", "suppress"],
    ["crit", "burst"],
  ];
  pairs.sort((a, b) => stats[b[0]] - stats[a[0]]);
  const mechanic = pairs[0][1];
  const talentTags = deriveTalentTags(card, radar).map((t) => t.label);
  const skills = buildProfile?.skills ?? getDefaultSkillLoadout(card.id);
  const talents = buildProfile?.talents ?? [];
  const tMod = computeTalentCombatModifiers(talents);

  // 词条面板修正（硬性封顶 <= 15%，保持 PVP 公平竞技）
  if (tMod.breakPct > 0) stats.break = Math.round(stats.break * (1 + tMod.breakPct / 100));
  if (tMod.guardPct > 0) stats.guard = Math.round(stats.guard * (1 + tMod.guardPct / 100));
  if (tMod.critPct > 0) stats.crit = Math.round(stats.crit * (1 + tMod.critPct / 100));
  if (tMod.evadePct > 0) stats.evade = Math.round(stats.evade * (1 + tMod.evadePct / 100));

  return {
    card,
    stars,
    cost: RARITY_PVP_COST[card.rarity] || 1,
    hpContribution,
    stats,
    mechanic,
    talentTags,
    style,
    adjacentMindCards,
    skills,
    talents,
    talentBonusPct: tMod.totalEffectivePct,
    destiny: buildProfile?.destiny,
    voiceRoot: buildProfile?.voiceRoot,
    origin: buildProfile?.origin,
  };
}

export function validateTeamCost(cards: VupCard[]): { ok: boolean; totalCost: number; error?: string } {
  if (cards.length !== PVP_TEAM_SIZE) {
    return { ok: false, totalCost: 0, error: `需要编入正好 ${PVP_TEAM_SIZE} 名 VUP` };
  }
  const uniqueIds = new Set(cards.map((c) => c.id));
  if (uniqueIds.size !== PVP_TEAM_SIZE) {
    return { ok: false, totalCost: 0, error: "同一张卡不能重复编入小队" };
  }
  const totalCost = cards.reduce((acc, c) => acc + (RARITY_PVP_COST[c.rarity] || 1), 0);
  if (totalCost > PVP_MAX_TEAM_COST) {
    return {
      ok: false,
      totalCost,
      error: `队伍总 Cost ${totalCost} 超过上限 ${PVP_MAX_TEAM_COST}，请搭配中低稀有度卡平衡费用`,
    };
  }
  return { ok: true, totalCost };
}

export const DEFAULT_MIND_CARDS: Record<string, MindCardId> = {
  slot_a: "angel_step",
  slot_b: "power_stance",
  slot_c: "stereo_defense",
  slot_d: "chain_tempo",
};

export function buildTeamSnapshot(
  name: string,
  rating: number,
  cards: VupCard[],
  ownedMap: Record<string, number>,
  protocols: ProtocolId[],
  tendency?: AiTendency,
  styles: TacticalStyle[] = ["pojun", "zhongjian", "tanlang"],
  mindCards: Record<string, MindCardId> = DEFAULT_MIND_CARDS,
  buildProfiles?: Record<string, CardBuildProfile>
): PvpTeamSnapshot {
  const cleanProtocols = [...new Set(protocols)].slice(0, PVP_MAX_PROTOCOLS);
  const units = cards.slice(0, PVP_TEAM_SIZE).map((c, idx) => {
    const adj: MindCardId[] = [];
    for (const slot of CORE_BOX_SLOTS) {
      if (slot.adjacentUnits.includes(idx) && mindCards[slot.slotId]) {
        adj.push(mindCards[slot.slotId]);
      }
    }
    return buildPvpUnit(c, ownedMap[c.id] || 1, styles[idx] || "zhongjian", adj, buildProfiles?.[c.id]);
  });

  const totalCost = units.reduce((acc, u) => acc + u.cost, 0);
  const underdogActive = cleanProtocols.includes("underdog_spirit") && totalCost <= 9;
  const hpMult = underdogActive ? 1.12 : 1.0;

  const teamStats: Record<PvpStrategy, number> = { break: 0, guard: 0, crit: 0, evade: 0 };
  for (const u of units) {
    const unitUnderdog = totalCost <= 9 && u.adjacentMindCards.includes("underdog_core") ? 1.15 : 1.0;
    const sm = (underdogActive ? 1.14 : 1.0) * unitUnderdog;
    teamStats.break += Math.round(u.stats.break * sm);
    teamStats.guard += Math.round(u.stats.guard * sm);
    teamStats.crit += Math.round(u.stats.crit * sm);
    teamStats.evade += Math.round(u.stats.evade * sm);
  }
  const maxHp = Math.round(units.reduce((acc, u) => acc + u.hpContribution, 0) * hpMult);

  return {
    name,
    rating,
    units,
    protocols: cleanProtocols,
    mindCards,
    totalCost,
    maxHp,
    teamStats,
    tendency,
  };
}

export function recommendStarterTeam(pool: VupCard[], owned: Record<string, number>): VupCard[] {
  const ownedCards = pool.filter((c) => (owned[c.id] || 0) > 0);
  if (ownedCards.length < PVP_TEAM_SIZE) return [];

  const scored = ownedCards
    .map((c) => {
      const u = buildPvpUnit(c, owned[c.id] || 1);
      const score = u.stats.break + u.stats.guard + u.stats.crit + u.stats.evade + u.hpContribution * 0.1;
      return { card: c, cost: u.cost, score };
    })
    .sort((a, b) => b.score - a.score);

  const top = scored.slice(0, 30);
  let bestCombo: VupCard[] = [];
  let bestScore = -1;
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      for (let k = j + 1; k < top.length; k++) {
        const cost = top[i].cost + top[j].cost + top[k].cost;
        if (cost <= PVP_MAX_TEAM_COST) {
          const s = top[i].score + top[j].score + top[k].score;
          if (s > bestScore) {
            bestScore = s;
            bestCombo = [top[i].card, top[j].card, top[k].card];
          }
        }
      }
    }
  }
  if (bestCombo.length === PVP_TEAM_SIZE) return bestCombo;
  return [...scored].sort((a, b) => a.cost - b.cost).slice(0, PVP_TEAM_SIZE).map((x) => x.card);
}

export function generateAiOpponent(pool: VupCard[], playerRating: number, seed: number): PvpTeamSnapshot {
  const rng = createSeededRng(seed);
  const tier = getPvpTier(playerRating);
  const targetCost =
    tier.id === "street" ? 8 : tier.id === "balance" ? 10 : tier.id === "qualifier" ? 11 : 12;

  const picked: VupCard[] = [];
  const used = new Set<string>();
  let costLeft = targetCost;

  for (let slot = 0; slot < PVP_TEAM_SIZE; slot++) {
    const minNeededForRest = PVP_TEAM_SIZE - 1 - slot;
    const maxAllowed = Math.max(1, costLeft - minNeededForRest);
    const candidates = pool.filter(
      (c) => !used.has(c.id) && (RARITY_PVP_COST[c.rarity] || 1) <= maxAllowed
    );
    const chosen = candidates[Math.floor(rng() * candidates.length)] || pool[slot];
    if (chosen) {
      picked.push(chosen);
      used.add(chosen.id);
      costLeft -= RARITY_PVP_COST[chosen.rarity] || 1;
    }
  }

  const tendencies: AiTendency[] = ["aggressive", "fortress", "counter", "balanced"];
  const tendency = tendencies[Math.floor(rng() * tendencies.length)];
  const protoPool = PVP_PROTOCOLS.map((p) => p.id);
  const p1 = protoPool[Math.floor(rng() * protoPool.length)];
  const p2 = protoPool[(protoPool.indexOf(p1) + 1 + Math.floor(rng() * (protoPool.length - 1))) % protoPool.length];

  const aiNames = ["四叶草战队", "满月回测试组", "星环演武堂", "夜空直播间", "橘猫应援团", "赛博舰长组"];
  const enemyName = `${tier.emoji} ${aiNames[Math.floor(rng() * aiNames.length)]}`;
  const enemyRating = Math.max(850, Math.round(playerRating + (rng() - 0.5) * 140));
  const aiCopies = tier.id === "street" ? 1 : tier.id === "balance" ? 2 : tier.id === "qualifier" ? 4 : 7;
  const fakeOwned = Object.fromEntries(picked.map((c) => [c.id, aiCopies]));

  return buildTeamSnapshot(enemyName, enemyRating, picked, fakeOwned, [p1, p2], tendency);
}

export function initBattle(
  playerTeam: PvpTeamSnapshot,
  enemyTeam: PvpTeamSnapshot,
  seed = Date.now()
): BattleState {
  const rng = createSeededRng(seed);
  const allGoals: RoundGoalType[] = ["damage", "shield", "combo", "pressure"];
  const shuffled = [...allGoals].sort(() => rng() - 0.5);
  const roundGoals: [RoundGoalType, RoundGoalType, RoundGoalType] = [
    shuffled[0],
    shuffled[1],
    shuffled[2],
  ];

  const pStereoBonus = Object.values(playerTeam.mindCards || {}).filter((m) => m === "stereo_defense").length * 260;
  const eStereoBonus = Object.values(enemyTeam.mindCards || {}).filter((m) => m === "stereo_defense").length * 260;

  const playerInitShield = (playerTeam.protocols.includes("star_barrier") ? 420 : 0) + pStereoBonus;
  const enemyInitShield = (enemyTeam.protocols.includes("star_barrier") ? 420 : 0) + eStereoBonus;

  const contributions: Record<string, UnitContribution> = {};
  for (const u of playerTeam.units) {
    contributions[u.card.id] = {
      cardId: u.card.id,
      name: u.card.name,
      rarity: u.card.rarity,
      damage: 0,
      shield: 0,
      followUps: 0,
    };
  }

  return {
    seed,
    playerTeam,
    enemyTeam,
    roundGoals,
    currentRound: 1,
    playerHp: playerTeam.maxHp,
    enemyHp: enemyTeam.maxHp,
    playerShield: playerInitShield,
    enemyShield: enemyInitShield,
    playerUlt: 15,
    enemyUlt: 15,
    playerDebuff: 0,
    enemyDebuff: 0,
    playerPoints: 0,
    enemyPoints: 0,
    rounds: [],
    contributions,
    finished: false,
    winner: null,
    winReason: null,
    diagnosisHeadline: "",
    diagnosisDetail: "",
  };
}

export function pickEnemyStrategy(state: BattleState, rng: () => number): PvpStrategy {
  const tendency = state.enemyTeam.tendency || "balanced";
  const hpRatio = state.enemyHp / Math.max(1, state.enemyTeam.maxHp);
  const roll = rng();

  if (tendency === "aggressive") {
    if (roll < 0.42) return "break";
    if (roll < 0.78) return "crit";
    return roll < 0.9 ? "evade" : "guard";
  }
  if (tendency === "fortress") {
    if (hpRatio < 0.55 && roll < 0.65) return "guard";
    if (roll < 0.52) return "guard";
    if (roll < 0.76) return "break";
    return roll < 0.9 ? "evade" : "crit";
  }
  if (tendency === "counter") {
    if (roll < 0.44) return "evade";
    if (roll < 0.78) return "crit";
    return roll < 0.9 ? "guard" : "break";
  }

  const sorted = [...STRATEGY_ORDER].sort(
    (a, b) => state.enemyTeam.teamStats[b] - state.enemyTeam.teamStats[a]
  );
  if (roll < 0.45) return sorted[0];
  if (roll < 0.78) return sorted[1];
  return roll < 0.9 ? sorted[2] : sorted[3];
}

/** 推进单回合，输出完整原子事件流（驱动实时霓虹演武舞台动画） */
export function resolveBattleRound(prev: BattleState, playerStrategy: PvpStrategy): BattleState {
  if (prev.finished || prev.currentRound > PVP_ROUNDS) return prev;

  const round = prev.currentRound;
  const rng = createSeededRng(prev.seed + round * 7919);
  const goal = prev.roundGoals[round - 1];
  const enemyStrategy = pickEnemyStrategy(prev, rng);

  let playerHp = prev.playerHp;
  let enemyHp = prev.enemyHp;
  let playerShield = Math.round(prev.playerShield * 0.65);
  let enemyShield = Math.round(prev.enemyShield * 0.65);
  let playerUlt = prev.playerUlt;
  let enemyUlt = prev.enemyUlt;
  let playerDebuff = prev.playerDebuff;
  let enemyDebuff = prev.enemyDebuff;
  let playerUnyieldingUsed = Boolean(prev.playerUnyieldingUsed);
  let enemyUnyieldingUsed = Boolean(prev.enemyUnyieldingUsed);
  let timeSec = 55;

  const contributions: Record<string, UnitContribution> = {};
  for (const [k, v] of Object.entries(prev.contributions)) {
    contributions[k] = { ...v };
  }

  const events: BattleEvent[] = [];
  const pushEv = (ev: Omit<BattleEvent, "round" | "timeSec" | "playerHp" | "enemyHp" | "playerShield" | "enemyShield" | "playerUlt" | "enemyUlt">) => {
    timeSec = Math.max(2, timeSec - 5);
    events.push({
      ...ev,
      round,
      timeSec,
      playerHp,
      enemyHp,
      playerShield,
      enemyShield,
      playerUlt,
      enemyUlt,
    });
  };

  // Step 1: 四维软克制拼点
  const pLastStand =
    prev.playerTeam.protocols.includes("last_stand") && playerHp < prev.playerTeam.maxHp * 0.5;
  const eLastStand =
    prev.enemyTeam.protocols.includes("last_stand") && enemyHp < prev.enemyTeam.maxHp * 0.5;

  const pProtoBonus =
    (prev.playerTeam.protocols.includes("first_strike") ? 0.12 : 0) + (pLastStand ? 0.2 : 0);
  const eProtoBonus =
    (prev.enemyTeam.protocols.includes("first_strike") ? 0.12 : 0) + (eLastStand ? 0.2 : 0);

  const pCounter = getCounterMultiplier(playerStrategy, enemyStrategy);
  const eCounter = getCounterMultiplier(enemyStrategy, playerStrategy);

  const playerClashPower = Math.round(
    prev.playerTeam.teamStats[playerStrategy] * pCounter * (1 + pProtoBonus) * (0.95 + rng() * 0.1)
  );
  const enemyClashPower = Math.round(
    prev.enemyTeam.teamStats[enemyStrategy] * eCounter * (1 + eProtoBonus) * (0.95 + rng() * 0.1)
  );

  const clashWinner: "player" | "enemy" | "draw" =
    playerClashPower > enemyClashPower
      ? "player"
      : enemyClashPower > playerClashPower
        ? "enemy"
        : "draw";

  if (clashWinner === "player") playerUlt = Math.min(100, playerUlt + 18);
  else if (clashWinner === "enemy") enemyUlt = Math.min(100, enemyUlt + 18);

  pushEv({
    type: "CLASH",
    side: clashWinner === "draw" ? "system" : clashWinner,
    actorIndex: (round - 1) % PVP_TEAM_SIZE,
    text: `ROUND ${round} 拼点：我方「${STRATEGY_META[playerStrategy].label}」(${playerClashPower}) vs 敌方「${STRATEGY_META[enemyStrategy].label}」(${enemyClashPower}) → ${
      clashWinner === "player" ? "我方抢占先手！" : clashWinner === "enemy" ? "敌方抢占先手！" : "势均力敌！"
    }`,
  });

  const metrics = {
    player: { damage: 0, shield: 0, combo: 0, pressure: clashWinner === "player" ? 180 : 0 },
    enemy: { damage: 0, shield: 0, combo: 0, pressure: clashWinner === "enemy" ? 180 : 0 },
  };

  // 回合开场被动技触发（抢先一手 / 铁粉护体）
  prev.playerTeam.units.forEach((u, idx) => {
    const pas = SKILL_BY_ID[u.skills?.passive];
    if (!pas) return;
    if (pas.id === "pas_first_move") {
      playerUlt = Math.min(100, playerUlt + (pas.qiGain ?? 20));
      pushEv({
        type: "SKILL",
        side: "player",
        actorIndex: idx,
        actorName: u.card.name,
        skillName: pas.name,
        skillSlot: "passive",
        text: `${u.card.name} 触发被动【${pas.name}】先手积攒 +1 格气机`,
      });
    } else if (pas.id === "pas_iron_fans") {
      const sh = pas.shieldGain ?? 140;
      playerShield += sh;
      metrics.player.shield += sh;
      pushEv({
        type: "SHIELD",
        side: "player",
        actorIndex: idx,
        actorName: u.card.name,
        skillName: pas.name,
        skillSlot: "passive",
        value: sh,
        text: `${u.card.name} 触发被动【${pas.name}】为全队套上 ${sh} 同接护盾`,
      });
    }
  });
  prev.enemyTeam.units.forEach((u) => {
    const pas = SKILL_BY_ID[u.skills?.passive];
    if (!pas) return;
    if (pas.id === "pas_first_move") enemyUlt = Math.min(100, enemyUlt + (pas.qiGain ?? 20));
    else if (pas.id === "pas_iron_fans") {
      const sh = pas.shieldGain ?? 140;
      enemyShield += sh;
      metrics.enemy.shield += sh;
    }
  });

  if (clashWinner === "player" && playerStrategy === "guard") {
    playerShield += 220;
    metrics.player.shield += 220;
  } else if (clashWinner === "enemy" && enemyStrategy === "guard") {
    enemyShield += 220;
    metrics.enemy.shield += 220;
  }

  interface ActionItem {
    side: "player" | "enemy";
    unitIndex: number;
    unit: PvpUnit;
    isFollowUp: boolean;
    chainDepth: number;
  }
  const queue: ActionItem[] = [];
  const firstSide: "player" | "enemy" = clashWinner === "enemy" ? "enemy" : "player";
  const secondSide: "player" | "enemy" = firstSide === "player" ? "enemy" : "player";
  for (let i = 0; i < PVP_TEAM_SIZE; i++) {
    const idx = (round - 1 + i) % PVP_TEAM_SIZE;
    const u1 = (firstSide === "player" ? prev.playerTeam : prev.enemyTeam).units[idx];
    const u2 = (secondSide === "player" ? prev.playerTeam : prev.enemyTeam).units[idx];
    if (u1) queue.push({ side: firstSide, unitIndex: idx, unit: u1, isFollowUp: false, chainDepth: 0 });
    if (u2) queue.push({ side: secondSide, unitIndex: idx, unit: u2, isFollowUp: false, chainDepth: 0 });
  }

  let guardSteps = 0;
  let koWinner: "player" | "enemy" | null = null;
  let angelStepCounter = 0;

  while (queue.length > 0 && guardSteps < 200) {
    guardSteps += 1;
    const act = queue.shift()!;
    const isPlayer = act.side === "player";
    const myTeam = isPlayer ? prev.playerTeam : prev.enemyTeam;
    const myStrategy = isPlayer ? playerStrategy : enemyStrategy;
    const myWonClash = clashWinner === act.side;
    const myLastStand = isPlayer ? pLastStand : eLastStand;
    const hasBurnBoats =
      act.unit.adjacentMindCards.includes("burn_boats") &&
      (isPlayer ? playerHp < prev.playerTeam.maxHp * 0.55 : enemyHp < prev.enemyTeam.maxHp * 0.55);

    const tMod = computeTalentCombatModifiers(act.unit.talents);
    const passiveDef = SKILL_BY_ID[act.unit.skills?.passive];
    const ultDef = SKILL_BY_ID[act.unit.skills?.ultimate];
    const activeSkillId = act.unit.skills?.actives?.[(round + act.unitIndex) % 2];
    const activeDef = activeSkillId ? SKILL_BY_ID[activeSkillId] : undefined;

    // 气机充能（5 格 = 100%），满格触发本命技 ULTIMATE 特写！
    const baseQiGain =
      (act.unit.style === "tanlang" ? 28 : 22) +
      (act.unit.adjacentMindCards.includes("chain_tempo") ? 8 : 0) +
      (passiveDef?.id === "pas_danmaku_charge" ? (passiveDef.qiGain ?? 10) : 0) +
      (!act.isFollowUp && activeDef?.qiGain ? activeDef.qiGain : 0);
    const ultChargeGain = Math.round(baseQiGain * (1 + tMod.ultSpeedPct / 100));

    let isUlt = false;
    if (!act.isFollowUp) {
      if (isPlayer) {
        playerUlt = Math.min(100, playerUlt + ultChargeGain);
        if (playerUlt >= 100) {
          isUlt = true;
          playerUlt = ultDef?.qiGain ?? 0;
        }
      } else {
        enemyUlt = Math.min(100, enemyUlt + ultChargeGain);
        if (enemyUlt >= 100) {
          isUlt = true;
          enemyUlt = ultDef?.qiGain ?? 0;
        }
      }
    } else if (passiveDef?.id === "pas_chain_resonance") {
      if (isPlayer) playerUlt = Math.min(100, playerUlt + 8);
      else enemyUlt = Math.min(100, enemyUlt + 8);
    }

    const activeSkill = isUlt ? ultDef : activeDef;
    const baseAtk =
      act.unit.stats[myStrategy] * 1.45 +
      (act.unit.stats.break + act.unit.stats.crit) * 0.42;

    const myHpRatio = isPlayer
      ? playerHp / Math.max(1, prev.playerTeam.maxHp)
      : enemyHp / Math.max(1, prev.enemyTeam.maxHp);
    const enemyShieldNow = isPlayer ? enemyShield : playerShield;

    let skillDmgFactor = 1.0;
    if (isUlt) {
      skillDmgFactor =
        ultDef?.id === "ult_comeback_ace" && myHpRatio < 0.55
          ? 2.05
          : (ultDef?.dmgMult ?? 1.65);
    } else if (act.isFollowUp) {
      skillDmgFactor = myTeam.protocols.includes("chain_link") ? 0.68 : 0.58;
    } else if (activeDef) {
      skillDmgFactor =
        activeDef.id === "act_mic_snatch" && enemyShieldNow <= 0
          ? 1.26
          : (activeDef.dmgMult ?? 1.0);
    }

    const passiveDmgMult =
      (passiveDef?.id === "pas_underdog_fury" && myHpRatio < 0.6 ? 1.14 : 1.0) *
      (passiveDef?.id === "pas_lucky_crit" && rng() < 0.24 ? 1.28 : 1.0);

    const dmgMult =
      (myWonClash ? 1.15 : 0.96) *
      skillDmgFactor *
      passiveDmgMult *
      (myLastStand ? 1.2 : 1.0) *
      (hasBurnBoats ? 1.22 : 1.0) *
      (1 + (isPlayer ? enemyDebuff : playerDebuff) * 0.08) *
      (0.94 + rng() * 0.12);

    const rawDmg = Math.max(85, Math.round(baseAtk * dmgMult));

    let pierceRatio = tMod.penPct / 100;
    if (act.unit.mechanic === "burst" || act.unit.style === "pojun") pierceRatio += 0.3;
    if (myTeam.protocols.includes("shield_breaker")) pierceRatio += 0.3;
    if (myStrategy === "break" && myWonClash) pierceRatio += 0.2;
    if (activeSkill?.penBonus) pierceRatio += activeSkill.penBonus;
    if (passiveDef?.penBonus) pierceRatio += passiveDef.penBonus;
    pierceRatio = Math.min(0.8, pierceRatio);

    // 主动技/本命技附加效果：撕盾、回盾、回血
    if (!act.isFollowUp && activeSkill?.stripShield) {
      const strip = activeSkill.stripShield;
      if (isPlayer) {
        enemyShield = Math.max(0, enemyShield - strip);
        metrics.player.pressure += strip;
      } else {
        playerShield = Math.max(0, playerShield - strip);
        metrics.enemy.pressure += strip;
      }
    }
    let skillHeal = 0;
    if (!act.isFollowUp && activeSkill?.healGain) {
      skillHeal = activeSkill.healGain;
      if (isPlayer) playerHp = Math.min(prev.playerTeam.maxHp, playerHp + skillHeal);
      else enemyHp = Math.min(prev.enemyTeam.maxHp, enemyHp + skillHeal);
    }
    if (!act.isFollowUp && activeSkill?.shieldGain) {
      const shGain = Math.round(activeSkill.shieldGain * (1 + tMod.shieldPct / 100));
      if (isPlayer) {
        playerShield += shGain;
        metrics.player.shield += shGain;
        const contrib = contributions[act.unit.card.id];
        if (contrib) contrib.shield += shGain;
      } else {
        enemyShield += shGain;
        metrics.enemy.shield += shGain;
      }
    }

    let targetShield = isPlayer ? enemyShield : playerShield;
    const shieldable = Math.round(rawDmg * (1 - pierceRatio));
    const absorbed = Math.min(targetShield, shieldable);
    targetShield -= absorbed;
    const hpDmg = rawDmg - absorbed;

    if (isPlayer) {
      enemyShield = targetShield;
      enemyHp = Math.max(0, enemyHp - hpDmg);
      metrics.player.damage += rawDmg;
      metrics.player.combo += 1;
      const contrib = contributions[act.unit.card.id];
      if (contrib) {
        contrib.damage += rawDmg;
        if (act.isFollowUp) contrib.followUps += 1;
      }
    } else {
      playerShield = targetShield;
      playerHp = Math.max(0, playerHp - hpDmg);
      metrics.enemy.damage += rawDmg;
      metrics.enemy.combo += 1;
    }

    let mindCardTrigger: BattleEvent["mindCardTrigger"];
    if (isPlayer && act.unit.adjacentMindCards.includes("angel_step")) {
      angelStepCounter = (angelStepCounter % 3) + 1;
      mindCardTrigger = { name: "天使舞步", count: angelStepCounter, max: 3 };
    }

    const skillTitle = isUlt
      ? (ultDef?.name ?? "终极演武大招")
      : act.isFollowUp
        ? "连协追击"
        : (activeDef?.name ?? "普攻连击");

    pushEv({
      type: isUlt ? "ULTIMATE" : act.isFollowUp ? "FOLLOW_UP" : "SKILL",
      side: act.side,
      actorIndex: act.unitIndex,
      actorName: act.unit.card.name,
      skillName: skillTitle,
      skillSlot: isUlt ? "ultimate" : "active",
      value: rawDmg,
      absorbed,
      healValue: skillHeal > 0 ? skillHeal : undefined,
      mindCardTrigger,
      text: isUlt
        ? `🌟 ${act.unit.card.name} 释放本命技【${skillTitle}】造成 ${rawDmg} 爆发伤害！${
            skillHeal > 0 ? `（回复 ${skillHeal} 同接）` : ""
          }`
        : `${act.unit.card.name} 施放【${skillTitle}】造成 ${rawDmg} 伤害${
            absorbed > 0 ? `（护盾吸收 ${absorbed}）` : ""
          }${skillHeal > 0 ? ` · 回血 +${skillHeal}` : ""}`,
    });

    // 本命技/主动技强制追加连协追击
    if (!act.isFollowUp && activeSkill?.extraFollowUp && act.chainDepth < 1) {
      queue.unshift({
        side: act.side,
        unitIndex: act.unitIndex,
        unit: act.unit,
        isFollowUp: true,
        chainDepth: act.chainDepth + 1,
      });
    }

    if (!act.isFollowUp) {
      if (act.unit.mechanic === "shield") {
        const gain = Math.round(act.unit.stats.guard * 1.65 + (myWonClash ? 60 : 0));
        if (isPlayer) {
          playerShield += gain;
          metrics.player.shield += gain;
          const contrib = contributions[act.unit.card.id];
          if (contrib) contrib.shield += gain;
        } else {
          enemyShield += gain;
          metrics.enemy.shield += gain;
        }
        pushEv({
          type: "SHIELD",
          side: act.side,
          actorIndex: act.unitIndex,
          actorName: act.unit.card.name,
          value: gain,
          text: `${act.unit.card.name}【立体回盾】为全队补充 ${gain} 同接护盾`,
        });
      } else if (act.unit.mechanic === "suppress") {
        const strip = Math.round(act.unit.stats.break * 1.1);
        if (isPlayer) {
          enemyShield = Math.max(0, enemyShield - strip);
          enemyDebuff = Math.min(4, enemyDebuff + 1);
          metrics.player.pressure += strip + 90;
        } else {
          playerShield = Math.max(0, playerShield - strip);
          playerDebuff = Math.min(4, playerDebuff + 1);
          metrics.enemy.pressure += strip + 90;
        }
        pushEv({
          type: "SUPPRESS",
          side: act.side,
          actorIndex: act.unitIndex,
          actorName: act.unit.card.name,
          value: strip,
          text: `${act.unit.card.name}【破军压制】削减敌方 ${strip} 护盾并叠加易伤`,
        });
      } else if (
        (act.unit.mechanic === "followup" || act.unit.adjacentMindCards.includes("angel_step")) &&
        act.chainDepth < 1
      ) {
        const triggerChance =
          0.42 +
          (myWonClash ? 0.2 : 0) +
          (myTeam.protocols.includes("chain_link") ? 0.25 : 0) +
          (act.unit.adjacentMindCards.includes("chain_tempo") ? 0.2 : 0);
        if (rng() < triggerChance) {
          queue.unshift({
            side: act.side,
            unitIndex: act.unitIndex,
            unit: act.unit,
            isFollowUp: true,
            chainDepth: act.chainDepth + 1,
          });
        }
      }
    }

    if (enemyHp <= 0 && !enemyUnyieldingUsed && prev.enemyTeam.units.some((u) => u.skills?.passive === "pas_unyielding")) {
      enemyUnyieldingUsed = true;
      enemyHp = 260;
      pushEv({
        type: "SHIELD",
        side: "enemy",
        actorIndex: 0,
        skillName: "不屈意志",
        skillSlot: "passive",
        healValue: 260,
        text: "💖 敌方触发被动【不屈意志】锁血保命并反回 260 同接！",
      });
    }
    if (playerHp <= 0 && !playerUnyieldingUsed && prev.playerTeam.units.some((u) => u.skills?.passive === "pas_unyielding")) {
      playerUnyieldingUsed = true;
      playerHp = 260;
      pushEv({
        type: "SHIELD",
        side: "player",
        actorIndex: 0,
        skillName: "不屈意志",
        skillSlot: "passive",
        healValue: 260,
        text: "💖 我方触发被动【不屈意志】锁血保命并反回 260 同接！",
      });
    }

    if (enemyHp <= 0) {
      koWinner = "player";
      pushEv({
        type: "KO",
        side: "player",
        actorIndex: act.unitIndex,
        text: `💥 敌方直播间同接归零！我方在第 ${round} 回合达成 KO 完胜！`,
      });
      break;
    }
    if (playerHp <= 0) {
      koWinner = "enemy";
      pushEv({
        type: "KO",
        side: "enemy",
        actorIndex: act.unitIndex,
        text: `💔 我方直播间同接归零，敌方在第 ${round} 回合达成 KO！`,
      });
      break;
    }
  }

  const playerGoalScore = metrics.player[goal];
  const enemyGoalScore = metrics.enemy[goal];
  let pointWinner: "player" | "enemy" | "draw" = "draw";
  let playerPoints = prev.playerPoints;
  let enemyPoints = prev.enemyPoints;

  if (!koWinner) {
    if (playerGoalScore > enemyGoalScore) {
      pointWinner = "player";
      playerPoints += 1;
    } else if (enemyGoalScore > playerGoalScore) {
      pointWinner = "enemy";
      enemyPoints += 1;
    }
    pushEv({
      type: "ROUND_POINT",
      side: pointWinner === "draw" ? "system" : pointWinner,
      text: `本轮爆点「${ROUND_GOAL_META[goal].label}」：我方 ${playerGoalScore} vs 敌方 ${enemyGoalScore} → ${
        pointWinner === "player" ? "我方拿下 1 爆点！" : pointWinner === "enemy" ? "敌方拿下 1 爆点" : "本轮打平"
      }`,
    });
  }

  const summary: RoundSummary = {
    round,
    goal,
    playerStrategy,
    enemyStrategy,
    clashWinner,
    playerClashPower,
    enemyClashPower,
    playerGoalScore,
    enemyGoalScore,
    pointWinner,
    playerHpAfter: playerHp,
    enemyHpAfter: enemyHp,
    playerShieldAfter: playerShield,
    enemyShieldAfter: enemyShield,
    koWinner,
    events,
  };

  const rounds = [...prev.rounds, summary];
  const finished = Boolean(koWinner) || round >= PVP_ROUNDS;

  let winner: "player" | "enemy" | "draw" | null = null;
  let winReason: "KO" | "BURST_POINTS" | "HP_TIEBREAK" | null = null;
  let diagnosisHeadline = "";
  let diagnosisDetail = "";

  if (finished) {
    if (koWinner) {
      winner = koWinner;
      winReason = "KO";
      if (koWinner === "player" && prev.enemyPoints >= 2) {
        diagnosisHeadline = "🔥 逆转绝杀！终局 KO 掀翻对手";
        diagnosisDetail = "对手前两轮爆点领先，但被你一举打穿同接血线触发 KO 熔断！";
      } else if (koWinner === "enemy" && prev.playerPoints >= 2) {
        diagnosisHeadline = "⚠️ 2:0 领先却终局暴毙";
        diagnosisDetail = "前两轮爆点占优但同接血量见底，建议在芯盒放入「立体防御」或切换「中坚」风格。";
      } else if (koWinner === "player") {
        diagnosisHeadline = "👑 演武压制 · 同接 KO 完胜";
        diagnosisDetail = `在第 ${round} 回合直接击溃敌方同接，干净利落拿下胜利！`;
      } else {
        diagnosisHeadline = "🛡️ 同接失守 · 遭对手速攻 KO";
        diagnosisDetail = `第 ${round} 回合血线被压穿，可尝试带「立体防御」心得卡或编入回盾 VUP。`;
      }
    } else if (playerPoints !== enemyPoints) {
      winner = playerPoints > enemyPoints ? "player" : "enemy";
      winReason = "BURST_POINTS";
      if (winner === "player") {
        diagnosisHeadline = `✨ 策略完胜 · 爆点 ${playerPoints}:${enemyPoints} 锁胜`;
        diagnosisDetail = "芯盒心得卡与三回合节奏分配得当，精准拿下当轮独立爆点目标！";
      } else if (playerHp > enemyHp) {
        diagnosisHeadline = `⚖️ 血量健康但爆点 ${playerPoints}:${enemyPoints} 惜败`;
        diagnosisDetail = "你稳住了同接血线，但丢掉了关键回合的独立目标，可尝试「贪狼」追击位抢爆点。";
      } else {
        diagnosisHeadline = `📊 爆点 ${playerPoints}:${enemyPoints} 惜败`;
        diagnosisDetail = "可调整芯盒相邻心得卡，或观察对手风格倾向做克制反打。";
      }
    } else {
      const pPct = playerHp / Math.max(1, prev.playerTeam.maxHp);
      const ePct = enemyHp / Math.max(1, prev.enemyTeam.maxHp);
      winner = pPct > ePct ? "player" : ePct > pPct ? "enemy" : "draw";
      winReason = "HP_TIEBREAK";
      diagnosisHeadline =
        winner === "player"
          ? "🏁 爆点战平 · 剩余同接占比险胜"
          : winner === "enemy"
            ? "🏁 爆点战平 · 剩余同接占比惜败"
            : "🤝 势均力敌 · 平局收场";
      diagnosisDetail = `双方三轮爆点持平（${playerPoints}:${enemyPoints}），按剩余同接占比裁决胜负。`;
    }
  }

  return {
    ...prev,
    currentRound: finished ? PVP_ROUNDS + 1 : round + 1,
    playerHp,
    enemyHp,
    playerShield,
    enemyShield,
    playerUlt,
    enemyUlt,
    playerDebuff,
    enemyDebuff,
    playerUnyieldingUsed,
    enemyUnyieldingUsed,
    playerPoints,
    enemyPoints,
    rounds,
    contributions,
    finished,
    winner,
    winReason,
    diagnosisHeadline,
    diagnosisDetail,
  };
}

/** 一次性预演完 3 回合，返回完整事件流供实时自动演武舞台播放（支持 PAUSE / 1x / 2x / 4x / 跳过） */
export function simulateFullAutoBattle(
  playerTeam: PvpTeamSnapshot,
  enemyTeam: PvpTeamSnapshot,
  seed = Date.now()
): { finalState: BattleState; allEvents: BattleEvent[] } {
  let state = initBattle(playerTeam, enemyTeam, seed);
  for (let r = 0; r < PVP_ROUNDS && !state.finished; r++) {
    const unit = playerTeam.units[r % PVP_TEAM_SIZE];
    const strat = unit ? TACTICAL_STYLE_META[unit.style].preferredStrategy : "break";
    state = resolveBattleRound(state, strat);
  }
  const allEvents = state.rounds.flatMap((r) => r.events);
  return { finalState: state, allEvents };
}

export function computePvpRewards(
  playerRating: number,
  enemyRating: number,
  winner: "player" | "enemy" | "draw"
): { ratingDelta: number; expGain: number; pointsGain: number } {
  const expected = 1 / (1 + Math.pow(10, (enemyRating - playerRating) / 400));
  const score = winner === "player" ? 1 : winner === "draw" ? 0.5 : 0;
  const k = 28;
  const ratingDelta = Math.round(k * (score - expected));
  if (winner === "player") {
    return { ratingDelta: Math.max(8, ratingDelta), expGain: 35, pointsGain: 25 };
  }
  if (winner === "draw") {
    return { ratingDelta, expGain: 20, pointsGain: 12 };
  }
  return { ratingDelta: Math.min(-6, ratingDelta), expGain: 15, pointsGain: 8 };
}

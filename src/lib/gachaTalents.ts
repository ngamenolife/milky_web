/**
 * 百亿级天赋词条池 + 术法自由搭配（1本命+2主动+1被动）+ 词条洗练升阶 + 见闻册
 * 借鉴《卡包修仙3.0》长线养卡循环，融合至《虚环》风 3v3 芯盒自动演武 PVP。
 */

export type TalentTier = "N" | "R" | "SR" | "SSR" | "SP";

export const TALENT_TIER_ORDER: TalentTier[] = ["N", "R", "SR", "SSR", "SP"];

export const TALENT_TIER_META: Record<
  TalentTier,
  {
    label: string;
    shortLabel: string;
    reforgeCost: number;
    upChance: number; // 升一档概率
    downChance: number; // 掉一档概率（但有保留/替换二选一保护）
    powerWeight: number; // 对词条数值的倍率
    badgeClass: string;
    hex: string;
  }
> = {
  N: {
    label: "凡品",
    shortLabel: "凡",
    reforgeCost: 120,
    upChance: 0.45,
    downChance: 0,
    powerWeight: 1.0,
    badgeClass: "bg-stone-200 text-stone-700 border-stone-300",
    hex: "#94a3b8",
  },
  R: {
    label: "灵品",
    shortLabel: "灵",
    reforgeCost: 240,
    upChance: 0.36,
    downChance: 0.15,
    powerWeight: 1.45,
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-300",
    hex: "#34d399",
  },
  SR: {
    label: "玄品",
    shortLabel: "玄",
    reforgeCost: 420,
    upChance: 0.28,
    downChance: 0.2,
    powerWeight: 2.0,
    badgeClass: "bg-sky-100 text-sky-800 border-sky-300",
    hex: "#38bdf8",
  },
  SSR: {
    label: "地品",
    shortLabel: "地",
    reforgeCost: 720,
    upChance: 0.18,
    downChance: 0.25,
    powerWeight: 2.7,
    badgeClass: "bg-amber-100 text-amber-800 border-amber-300",
    hex: "#fbbf24",
  },
  SP: {
    label: "仙品",
    shortLabel: "仙",
    reforgeCost: 960,
    upChance: 0,
    downChance: 0,
    powerWeight: 3.4,
    badgeClass: "bg-gradient-to-r from-rose-500 to-amber-500 text-white border-rose-400",
    hex: "#fb7185",
  },
};

export type TalentEffectStat = "break" | "guard" | "crit" | "evade" | "ultSpeed" | "pen" | "shield" | "followup";

export interface TalentDef {
  id: string;
  index: number; // 1..264
  name: string;
  family: string;
  stat: TalentEffectStat;
  baseValue: number; // 凡品基础百分比（如 1.4 表示 +1.4%）
  descTemplate: string;
}

export interface RolledTalent {
  talentId: string;
  tier: TalentTier;
  isNew?: boolean;
}

export interface PendingReforge {
  slotIndex: number;
  oldTalent: RolledTalent;
  newTalent: RolledTalent;
  tierDelta: -1 | 0 | 1;
  dustCost: number;
  isNewDiscovery: boolean;
  discoveryBonus: number;
}

export interface CardBuildProfile {
  cardId: string;
  destiny: string; // 10 命格
  voiceRoot: string; // 10 声线灵根
  origin: string; // 24 直播出身
  talents: [RolledTalent, RolledTalent, RolledTalent];
  skills: UnitSkillLoadout;
  reforgeUsed: number;
}

export interface TalentCodexState {
  dust: number; // 应援粉尘（等价「道蕴」）
  discoveredIds: string[]; // 已收录天赋 ID 列表（最多 264）
  profiles: Record<string, CardBuildProfile>;
  totalRolls: number;
}

/** 10 命格 / 人设 */
export const DESTINIES = [
  "天选整活命",
  "舞台歌姬命",
  "深夜电台命",
  "硬核单推命",
  "社恐逆袭命",
  "混沌乐子命",
  "铁血守夜命",
  "全能六边命",
  "欧皇爆梗命",
  "星海共鸣命",
] as const;

/** 10 声线 / 灵根 */
export const VOICE_ROOTS = [
  "变异清甜冰灵根",
  "天籁高音雷灵根",
  "慵懒御姐火灵根",
  "元气少年风灵根",
  "治愈低音木灵根",
  "电音混响金灵根",
  "双声道混沌灵根",
  "asmr星辉灵根",
  "暴走破音煞灵根",
  "纯净原声水灵根",
] as const;

/** 24 直播出身 */
export const ORIGINS = [
  "拜师·午夜歌回厅",
  "出身·杂谈茶话会",
  "起家·翻唱百万殿",
  "历练·耐久三十时",
  "游学·跨社联动台",
  "潜修·独立个人势",
  "成名·切片爆火夜",
  "坐镇·弹幕修罗场",
  "初啼·千粉纪念回",
  "封神·万舰庆典台",
  "出道·星环练习室",
  "奇遇·突发停电回",
  "破圈·鬼畜二创区",
  "深耕·冷门神作坑",
  "独步·音游手元榜",
  "驰骋·魂系受苦路",
  "蛰伏·凌晨三点档",
  "登顶·年度百大夜",
  "觉醒·3D首秀舞台",
  "巡演·跨年晚会场",
  "结缘·同传翻译组",
  "成道·录播考古系",
  "试炼·盲盒企划回",
  "归来·周年回归夜",
] as const;

/**
 * 24 组 V 圈/演武词条家族 × 11 招式后缀 = 恰好 264 条独立天赋
 * C(264, 3) = 3,029,584 种三词条组合
 * × 5 档品阶 × 10 命格 × 10 灵根 × 24 出身 = 36,355,008,000（363.5 亿种）
 */
const TALENT_FAMILIES: Array<{
  prefix: string;
  family: string;
  stat: TalentEffectStat;
}> = [
  { prefix: "星海", family: "歌回", stat: "crit" },
  { prefix: "破音", family: "歌回", stat: "break" },
  { prefix: "高能", family: "整活", stat: "followup" },
  { prefix: "弹幕", family: "控场", stat: "ultSpeed" },
  { prefix: "舰长", family: "应援", stat: "shield" },
  { prefix: "守夜", family: "耐久", stat: "guard" },
  { prefix: "抢先", family: "身法", stat: "evade" },
  { prefix: "斩舰", family: "爆发", stat: "pen" },
  { prefix: "八门", family: "阵法", stat: "guard" },
  { prefix: "同传", family: "连携", stat: "ultSpeed" },
  { prefix: "切片", family: "传播", stat: "crit" },
  { prefix: "连麦", family: "协作", stat: "followup" },
  { prefix: "绝活", family: "技巧", stat: "evade" },
  { prefix: "铁桶", family: "防反", stat: "shield" },
  { prefix: "破防", family: "压制", stat: "pen" },
  { prefix: "爆梗", family: "节奏", stat: "break" },
  { prefix: "电音", family: "律动", stat: "followup" },
  { prefix: "微光", family: "续航", stat: "shield" },
  { prefix: "残血", family: "逆转", stat: "crit" },
  { prefix: "疾风", family: "闪避", stat: "evade" },
  { prefix: "重拍", family: "破盾", stat: "break" },
  { prefix: "星环", family: "领域", stat: "guard" },
  { prefix: "聚能", family: "气机", stat: "ultSpeed" },
  { prefix: "穿云", family: "穿透", stat: "pen" },
];

const TALENT_SUFFIXES: Array<{
  suffix: string;
  statOverride?: TalentEffectStat;
  baseValue: number;
}> = [
  { suffix: "一手", baseValue: 1.5 },
  { suffix: "金锁", baseValue: 1.6 },
  { suffix: "回响", baseValue: 1.4 },
  { suffix: "破局", baseValue: 1.7 },
  { suffix: "壁垒", baseValue: 1.5 },
  { suffix: "连击", baseValue: 1.6 },
  { suffix: "共鸣", baseValue: 1.4 },
  { suffix: "绝唱", baseValue: 1.8 },
  { suffix: "步法", baseValue: 1.5 },
  { suffix: "穿刺", baseValue: 1.7 },
  { suffix: "觉醒", baseValue: 1.9 },
];

const STAT_DESC_LABEL: Record<TalentEffectStat, string> = {
  break: "破招战力",
  guard: "格挡韧性",
  crit: "会心爆发",
  evade: "闪避抢先",
  ultSpeed: "气机充能",
  pen: "护盾穿透",
  shield: "同接护盾",
  followup: "连协追击",
};

export const TALENT_POOL: TalentDef[] = (() => {
  const list: TalentDef[] = [];
  let idx = 1;
  for (const fam of TALENT_FAMILIES) {
    for (const suf of TALENT_SUFFIXES) {
      const stat = suf.statOverride ?? fam.stat;
      const id = `t_${String(idx).padStart(3, "0")}`;
      list.push({
        id,
        index: idx,
        name: `${fam.prefix}${suf.suffix}`,
        family: fam.family,
        stat,
        baseValue: suf.baseValue,
        descTemplate: `${STAT_DESC_LABEL[stat]} +{val}%`,
      });
      idx += 1;
    }
  }
  return list;
})();

export const TALENT_MAP: Record<string, TalentDef> = Object.fromEntries(
  TALENT_POOL.map((t) => [t.id, t])
);

export const COMBINATION_STATS = {
  talentPoolSize: TALENT_POOL.length, // 264
  tripleCombos: (264 * 263 * 262) / 6, // 3,029,584
  tiers: TALENT_TIER_ORDER.length, // 5
  destinies: DESTINIES.length, // 10
  voiceRoots: VOICE_ROOTS.length, // 10
  origins: ORIGINS.length, // 24
  totalCombinations: ((264 * 263 * 262) / 6) * 5 * 10 * 10 * 24, // 36,355,008,000 (363.5 亿)
};

// ============================================================================
// 二、术法 / 演武技能自由搭配：1 本命 + 2 主动 + 1 被动
// ============================================================================

export type SkillSlotType = "ultimate" | "active" | "passive";

export interface CombatSkillDef {
  id: string;
  slot: SkillSlotType;
  name: string;
  emoji: string;
  tag: string;
  desc: string;
  /** 战斗内数值参数 */
  dmgMult?: number;
  shieldGain?: number;
  healGain?: number;
  qiGain?: number; // 气机增量（满 100 即 5/5 豆子）
  penBonus?: number;
  stripShield?: number;
  extraFollowUp?: boolean;
}

export const ULTIMATE_SKILLS: CombatSkillDef[] = [
  {
    id: "ult_star_concert",
    slot: "ultimate",
    name: "天籁星海·全屏应援",
    emoji: "🌟",
    tag: "爆发+回盾",
    desc: "气机 5/5 释放：造成 1.68× 爆发伤害，并为全队补充 220 同接护盾",
    dmgMult: 1.68,
    shieldGain: 220,
  },
  {
    id: "ult_armor_breaker",
    slot: "ultimate",
    name: "破釜绝杀·斩舰刀",
    emoji: "⚔️",
    tag: "极致穿透",
    desc: "气机 5/5 释放：无视 65% 护盾，打出 1.85× 贯穿伤害",
    dmgMult: 1.85,
    penBonus: 0.65,
  },
  {
    id: "ult_star_domain",
    slot: "ultimate",
    name: "绝对领域·星环屏障",
    emoji: "🛡️",
    tag: "铁壁反震",
    desc: "气机 5/5 释放：造成 1.35× 伤害，全队获 420 护盾并回复 180 同接",
    dmgMult: 1.35,
    shieldGain: 420,
    healGain: 180,
  },
  {
    id: "ult_danmaku_storm",
    slot: "ultimate",
    name: "黑听反击·弹幕暴雨",
    emoji: "⚡",
    tag: "必连追击",
    desc: "气机 5/5 释放：造成 1.50× 伤害，并强制触发一次额外连协追击",
    dmgMult: 1.5,
    extraFollowUp: true,
  },
  {
    id: "ult_echo_engine",
    slot: "ultimate",
    name: "永动机·同传回响",
    emoji: "🎙️",
    tag: "回气续航",
    desc: "气机 5/5 释放：造成 1.48× 伤害，全队回复 240 同接并立刻返还 2 格气机",
    dmgMult: 1.48,
    healGain: 240,
    qiGain: 40,
  },
  {
    id: "ult_comeback_ace",
    slot: "ultimate",
    name: "逆转王牌·炎上破局",
    emoji: "🔥",
    tag: "残血斩杀",
    desc: "气机 5/5 释放：造成 1.55× 伤害，我方同接 < 55% 时提升至 2.05×",
    dmgMult: 1.55,
    penBonus: 0.35,
  },
];

export const ACTIVE_SKILLS: CombatSkillDef[] = [
  {
    id: "act_high_meme",
    slot: "active",
    name: "高能爆梗",
    emoji: "💥",
    tag: "强攻",
    desc: "打出 1.18× 高能直伤，稳步压低敌方同接",
    dmgMult: 1.18,
  },
  {
    id: "act_sc_barrier",
    slot: "active",
    name: "SC 护盾",
    emoji: "🛡️",
    tag: "回盾",
    desc: "攻击造成 0.92× 伤害，同时为全队撑起 190 点护盾",
    dmgMult: 0.92,
    shieldGain: 190,
  },
  {
    id: "act_captain_heal",
    slot: "active",
    name: "舰长续命",
    emoji: "💚",
    tag: "回血",
    desc: "攻击造成 0.90× 伤害，并为全队恢复 150 点同接",
    dmgMult: 0.9,
    healGain: 150,
  },
  {
    id: "act_armor_shred",
    slot: "active",
    name: "破甲节奏",
    emoji: "🗡️",
    tag: "破盾",
    desc: "撕裂敌方 210 点护盾并造成 1.05× 伤害",
    dmgMult: 1.05,
    stripShield: 210,
  },
  {
    id: "act_double_charge",
    slot: "active",
    name: "双倍聚能",
    emoji: "🔋",
    tag: "聚气",
    desc: "造成 0.94× 伤害，并额外积攒 +1.5 格气机（+30% 大招）",
    dmgMult: 0.94,
    qiGain: 30,
  },
  {
    id: "act_electro_combo",
    slot: "active",
    name: "电音连击",
    emoji: "⚡",
    tag: "连协",
    desc: "造成 0.96× 伤害，大幅提高本次行动触发连协追击的概率",
    dmgMult: 0.96,
    extraFollowUp: true,
  },
  {
    id: "act_precision_song",
    slot: "active",
    name: "精准点歌",
    emoji: "🎵",
    tag: "穿透",
    desc: "无视 35% 护盾，打出 1.10× 穿透伤害",
    dmgMult: 1.1,
    penBonus: 0.35,
  },
  {
    id: "act_counter_field",
    slot: "active",
    name: "画地为界",
    emoji: "🧭",
    tag: "攻守",
    desc: "造成 1.02× 伤害，获得 110 护盾并 +15% 气机",
    dmgMult: 1.02,
    shieldGain: 110,
    qiGain: 15,
  },
  {
    id: "act_mic_snatch",
    slot: "active",
    name: "逆风抢麦",
    emoji: "🎤",
    tag: "斩杀",
    desc: "基础 1.06× 伤害，敌方护盾为空时额外提升至 1.26×",
    dmgMult: 1.06,
    penBonus: 0.2,
  },
  {
    id: "act_collab_sync",
    slot: "active",
    name: "连麦协同",
    emoji: "🤝",
    tag: "全能",
    desc: "造成 1.00× 伤害，回复 90 同接并额外 +15% 气机",
    dmgMult: 1.0,
    healGain: 90,
    qiGain: 15,
  },
];

export const PASSIVE_SKILLS: CombatSkillDef[] = [
  {
    id: "pas_first_move",
    slot: "passive",
    name: "抢先一手",
    emoji: "💨",
    tag: "先手",
    desc: "回合开局立刻获得 +1 格气机（+20%），抢占大招先手",
    qiGain: 20,
  },
  {
    id: "pas_iron_fans",
    slot: "passive",
    name: "铁粉护体",
    emoji: "🧱",
    tag: "护盾",
    desc: "每回合开场自动为全队套上 140 点同接护盾",
    shieldGain: 140,
  },
  {
    id: "pas_underdog_fury",
    slot: "passive",
    name: "越战越勇",
    emoji: "🔥",
    tag: "残血",
    desc: "全队同接低于 60% 时，自身所有技能伤害 +14%",
  },
  {
    id: "pas_danmaku_charge",
    slot: "passive",
    name: "弹幕回蓝",
    emoji: "✨",
    tag: "充能",
    desc: "每次出手额外 +10% 气机，高频轮转本命技",
    qiGain: 10,
  },
  {
    id: "pas_unyielding",
    slot: "passive",
    name: "不屈意志",
    emoji: "💖",
    tag: "保命",
    desc: "每场战斗首次遭遇致命同接归零时锁血并反回 260 同接",
  },
  {
    id: "pas_shield_pierce",
    slot: "passive",
    name: "精准破防",
    emoji: "🎯",
    tag: "穿透",
    desc: "自身所有攻击常驻额外 +18% 护盾穿透",
    penBonus: 0.18,
  },
  {
    id: "pas_chain_resonance",
    slot: "passive",
    name: "同传共鸣",
    emoji: "🔗",
    tag: "追击",
    desc: "连协追击触发率 +16%，追击时额外 +8% 气机",
  },
  {
    id: "pas_lucky_crit",
    slot: "passive",
    name: "欧皇暴击",
    emoji: "🍀",
    tag: "爆发",
    desc: "出手有 24% 概率触发会心暴击（伤害 ×1.28）",
  },
];

export const SKILL_BY_ID: Record<string, CombatSkillDef> = Object.fromEntries(
  [...ULTIMATE_SKILLS, ...ACTIVE_SKILLS, ...PASSIVE_SKILLS].map((s) => [s.id, s])
);

export interface UnitSkillLoadout {
  ultimate: string;
  actives: [string, string];
  passive: string;
}

export function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function seededRand(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getDefaultSkillLoadout(cardId: string): UnitSkillLoadout {
  const h = hashString(`skills:${cardId}`);
  const ult = ULTIMATE_SKILLS[h % ULTIMATE_SKILLS.length].id;
  const a1Idx = (h >>> 4) % ACTIVE_SKILLS.length;
  let a2Idx = (h >>> 9) % ACTIVE_SKILLS.length;
  if (a2Idx === a1Idx) a2Idx = (a1Idx + 1) % ACTIVE_SKILLS.length;
  const pas = PASSIVE_SKILLS[(h >>> 14) % PASSIVE_SKILLS.length].id;
  return {
    ultimate: ult,
    actives: [ACTIVE_SKILLS[a1Idx].id, ACTIVE_SKILLS[a2Idx].id],
    passive: pas,
  };
}

export function validateSkillLoadout(loadout: UnitSkillLoadout): UnitSkillLoadout {
  const ult = SKILL_BY_ID[loadout.ultimate]?.slot === "ultimate" ? loadout.ultimate : ULTIMATE_SKILLS[0].id;
  const a1 = SKILL_BY_ID[loadout.actives[0]]?.slot === "active" ? loadout.actives[0] : ACTIVE_SKILLS[0].id;
  let a2 = SKILL_BY_ID[loadout.actives[1]]?.slot === "active" ? loadout.actives[1] : ACTIVE_SKILLS[1].id;
  if (a2 === a1) {
    a2 = ACTIVE_SKILLS.find((s) => s.id !== a1)?.id ?? ACTIVE_SKILLS[1].id;
  }
  const pas = SKILL_BY_ID[loadout.passive]?.slot === "passive" ? loadout.passive : PASSIVE_SKILLS[0].id;
  return { ultimate: ult, actives: [a1, a2], passive: pas };
}

export function getTalentNumericValue(talent: RolledTalent): number {
  const def = TALENT_MAP[talent.talentId];
  if (!def) return 0;
  const mult = TALENT_TIER_META[talent.tier].powerWeight;
  return Number((def.baseValue * mult).toFixed(1));
}

export function formatTalentDesc(talent: RolledTalent): string {
  const def = TALENT_MAP[talent.talentId];
  if (!def) return "";
  return def.descTemplate.replace("{val}", String(getTalentNumericValue(talent)));
}

function rollInitialTier(rng: () => number): TalentTier {
  const r = rng();
  if (r < 0.52) return "N";
  if (r < 0.82) return "R";
  if (r < 0.945) return "SR";
  if (r < 0.988) return "SSR";
  return "SP";
}

/**
 * 为指定 VUP 卡生成 3 条不重复随机天赋 + 命格/灵根/出身 + 1本命2主动1被动
 */
export function rollCardBuildProfile(
  cardId: string,
  seed: number,
  discoveredIds: string[] = []
): {
  profile: CardBuildProfile;
  newTalentIds: string[];
  dustReward: number;
} {
  const rng = seededRand(seed ^ hashString(cardId));
  const picked = new Set<number>();
  while (picked.size < 3) {
    picked.add(Math.floor(rng() * TALENT_POOL.length));
  }
  const discoveredSet = new Set(discoveredIds);
  const newTalentIds: string[] = [];
  let dustReward = 0;

  const rolled = Array.from(picked).map((idx) => {
    const def = TALENT_POOL[idx];
    const isNew = !discoveredSet.has(def.id);
    if (isNew) {
      newTalentIds.push(def.id);
      dustReward += 150;
    } else {
      dustReward += 40;
    }
    return {
      talentId: def.id,
      tier: rollInitialTier(rng),
      isNew,
    };
  }) as [RolledTalent, RolledTalent, RolledTalent];

  const destiny = DESTINIES[Math.floor(rng() * DESTINIES.length)];
  const voiceRoot = VOICE_ROOTS[Math.floor(rng() * VOICE_ROOTS.length)];
  const origin = ORIGINS[Math.floor(rng() * ORIGINS.length)];

  return {
    profile: {
      cardId,
      destiny,
      voiceRoot,
      origin,
      talents: rolled,
      skills: getDefaultSkillLoadout(cardId),
      reforgeUsed: 0,
    },
    newTalentIds,
    dustReward,
  };
}

/**
 * 词条洗练（借鉴《卡包修仙3.0》：凡品45% / 灵品36% / 玄品28% / 地品18% 升一档）
 * 返回待确认结果，由玩家「保留原词条 / 替换新词条」二选一，杜绝洗废心血卡。
 */
export function rollTalentReforge(
  slotIndex: number,
  currentTalent: RolledTalent,
  otherTalentIds: string[],
  seed: number,
  discoveredIds: string[] = []
): PendingReforge {
  const rng = seededRand(seed);
  const meta = TALENT_TIER_META[currentTalent.tier];
  const curIdx = TALENT_TIER_ORDER.indexOf(currentTalent.tier);
  const roll = rng();

  let nextIdx = curIdx;
  let tierDelta: -1 | 0 | 1 = 0;
  if (curIdx < TALENT_TIER_ORDER.length - 1 && roll < meta.upChance) {
    nextIdx = curIdx + 1;
    tierDelta = 1;
  } else if (curIdx > 0 && roll >= 1 - meta.downChance) {
    nextIdx = curIdx - 1;
    tierDelta = -1;
  }

  const forbidden = new Set([currentTalent.talentId, ...otherTalentIds]);
  let candidate = TALENT_POOL[Math.floor(rng() * TALENT_POOL.length)];
  let guard = 0;
  while (forbidden.has(candidate.id) && guard < 30) {
    candidate = TALENT_POOL[Math.floor(rng() * TALENT_POOL.length)];
    guard += 1;
  }

  const isNewDiscovery = !discoveredIds.includes(candidate.id);
  const newTalent: RolledTalent = {
    talentId: candidate.id,
    tier: TALENT_TIER_ORDER[nextIdx],
    isNew: isNewDiscovery,
  };

  return {
    slotIndex,
    oldTalent: currentTalent,
    newTalent,
    tierDelta,
    dustCost: meta.reforgeCost,
    isNewDiscovery,
    discoveryBonus: isNewDiscovery ? 150 : 0,
  };
}

export interface TalentCombatModifiers {
  breakPct: number;
  guardPct: number;
  critPct: number;
  evadePct: number;
  ultSpeedPct: number;
  penPct: number;
  shieldPct: number;
  followupPct: number;
  totalEffectivePct: number; // PVP 硬性封顶 15%
}

/**
 * 将 3 条词条汇总为 PVP 战斗修正，硬性封顶总等效增益 <= 15%，保障 PVP 竞技平衡。
 */
export function computeTalentCombatModifiers(talents?: RolledTalent[]): TalentCombatModifiers {
  const raw: Record<TalentEffectStat, number> = {
    break: 0,
    guard: 0,
    crit: 0,
    evade: 0,
    ultSpeed: 0,
    pen: 0,
    shield: 0,
    followup: 0,
  };
  if (!talents || talents.length === 0) {
    return {
      breakPct: 0,
      guardPct: 0,
      critPct: 0,
      evadePct: 0,
      ultSpeedPct: 0,
      penPct: 0,
      shieldPct: 0,
      followupPct: 0,
      totalEffectivePct: 0,
    };
  }
  for (const t of talents) {
    const def = TALENT_MAP[t.talentId];
    if (!def) continue;
    raw[def.stat] += getTalentNumericValue(t);
  }
  const sum = Object.values(raw).reduce((acc, v) => acc + v, 0);
  const CAP = 15;
  const scale = sum > CAP ? CAP / sum : 1;

  return {
    breakPct: Number((raw.break * scale).toFixed(2)),
    guardPct: Number((raw.guard * scale).toFixed(2)),
    critPct: Number((raw.crit * scale).toFixed(2)),
    evadePct: Number((raw.evade * scale).toFixed(2)),
    ultSpeedPct: Number((raw.ultSpeed * scale).toFixed(2)),
    penPct: Number((raw.pen * scale).toFixed(2)),
    shieldPct: Number((raw.shield * scale).toFixed(2)),
    followupPct: Number((raw.followup * scale).toFixed(2)),
    totalEffectivePct: Number(Math.min(CAP, sum).toFixed(1)),
  };
}

const STORAGE_KEY = "milky_gacha_talents_v1";

export function createInitialCodexState(): TalentCodexState {
  return {
    dust: 1200, // 初始赠送 1200 应援粉尘，开局即可体验洗练升阶
    discoveredIds: [],
    profiles: {},
    totalRolls: 0,
  };
}

export function loadTalentCodex(): TalentCodexState {
  if (typeof window === "undefined") return createInitialCodexState();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialCodexState();
    const parsed = JSON.parse(raw) as Partial<TalentCodexState>;
    return {
      dust: typeof parsed.dust === "number" && Number.isFinite(parsed.dust) ? Math.max(0, parsed.dust) : 1200,
      discoveredIds: Array.isArray(parsed.discoveredIds) ? parsed.discoveredIds : [],
      profiles: parsed.profiles && typeof parsed.profiles === "object" ? parsed.profiles : {},
      totalRolls: typeof parsed.totalRolls === "number" ? parsed.totalRolls : 0,
    };
  } catch {
    return createInitialCodexState();
  }
}

export function saveTalentCodex(state: TalentCodexState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // 忽略隐私模式或配额限制
  }
}

export function ensureCardBuildProfile(
  codex: TalentCodexState,
  cardId: string
): { codex: TalentCodexState; profile: CardBuildProfile } {
  const existing = codex.profiles[cardId];
  if (existing && existing.talents?.length === 3 && existing.skills) {
    return { codex, profile: existing };
  }
  const { profile, newTalentIds } = rollCardBuildProfile(
    cardId,
    hashString(`init:${cardId}`),
    codex.discoveredIds
  );
  const nextDiscovered = Array.from(new Set([...codex.discoveredIds, ...newTalentIds]));
  const nextCodex: TalentCodexState = {
    ...codex,
    discoveredIds: nextDiscovered,
    profiles: {
      ...codex.profiles,
      [cardId]: profile,
    },
  };
  return { codex: nextCodex, profile };
}

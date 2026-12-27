export type Rarity = "SP" | "LR" | "UR" | "SSR" | "SR" | "R" | "N";

export const RARITY_ORDER: Rarity[] = ["SP", "LR", "UR", "SSR", "SR", "R", "N"];

/** 核心可配置经济常量（调参只需改这里） */
export const GACHA_CONFIG = {
  /** 新玩家初始赠送基础卡包数量 */
  INITIAL_NEW_PLAYER_PACKS: 10,
  /** 自然恢复 1 包所需分钟数（正式运营可改为 30） */
  PACK_REGEN_MINUTES: 5,
  /** 自然恢复卡包上限 */
  MAX_STORED_PACKS: 5,
  /** 货架全服同步刷新周期（分钟，正式运营可改为 180） */
  SHELF_REFRESH_MINUTES: 8,
  /** 货架每次生成的免费主题包数量范围 */
  SHELF_SLOT_MIN: 4,
  SHELF_SLOT_MAX: 6,
  /** 商店「基础包 ×5」独立冷却分钟数 */
  BASIC_BUNDLE_COOLDOWN_MINUTES: 8,
  BASIC_BUNDLE_COUNT: 5,
  /** 每日首次登录宝箱赠送数量（额外 +3 包） */
  DAILY_CHEST_BONUS_PACKS: 3,
  /** 等级上限与经验曲线 */
  MAX_LEVEL: 100,
  BASE_LEVEL_EXP: 10,
  EXP_STEP_PER_LEVEL: 4,
  /** 抽卡经验值 */
  EXP_BY_RARITY: {
    N: 1,
    R: 2,
    SR: 4,
    SSR: 8,
    UR: 16,
    LR: 24,
    SP: 32,
  } as Record<Rarity, number>,
  /** 仅重复卡分解积分（确保十连 100pt 期望返还约 55~65pt，绝不倒赚） */
  DUP_DISMANTLE_POINTS: {
    N: 4,
    R: 6,
    SR: 12,
    SSR: 25,
    UR: 45,
    LR: 75,
    SP: 120,
  } as Record<Rarity, number>,
  /** Lv1 基准概率（%） */
  ODDS_LV1: {
    SP: 0.02,
    LR: 0.05,
    UR: 0.15,
    SSR: 0.8,
    SR: 3.0,
    R: 30.0,
  },
  /** Lv100 满级概率（%） */
  ODDS_LV100: {
    SP: 0.3,
    LR: 0.5,
    UR: 1.5,
    SSR: 6.0,
    SR: 12.0,
    R: 30.0,
  },
  /** Milky 8周年 UP 池：SP 概率倍增系数与目标池内提升 */
  MILKY_UP_SP_MULT: 2.0,
  MILKY_UP_TARGET_RATE: 0.18,
  /** 保底参数 */
  NEWBIE_SR_PITY_DRAWS: 30,
  SSR_HARD_PITY_DRAWS: 80,
  /** 积分消耗项 */
  TEN_PULL_COST: 100,
  NOMINATE_COST: 500,
  REQUEST_VUP_COST: 2000,
  /** 渐进式 UI 解锁等级门槛 */
  UNLOCK_LEVELS: {
    SHOP_AND_CHEST: 2,
    GIFT_AND_BINDER: 3,
    NOMINATE: 5,
    MILESTONE_GOLD_PACK: 10,
  },
  /** 里程碑黄金包步长（10/20/30...） */
  MILESTONE_STEP: 10,
} as const;

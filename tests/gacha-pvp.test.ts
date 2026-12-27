import { describe, expect, it } from "vitest";
import {
  PVP_MAX_TEAM_COST,
  buildPvpUnit,
  buildTeamSnapshot,
  computePvpRewards,
  getCounterMultiplier,
  initBattle,
  resolveBattleRound,
  validateTeamCost,
  type PvpStrategy,
} from "@/lib/gachaPvp";
import { validateSaveObject } from "@/lib/gachaSafety";
import type { VupCard } from "@/lib/gachaTypes";

function makeCard(overrides: Partial<VupCard>): VupCard {
  return {
    id: overrides.id ?? "vup-1",
    uid: overrides.uid ?? "10001",
    name: overrides.name ?? "测试VUP",
    face: "https://i0.hdslb.com/bfs/face/member/noface.jpg",
    fans: overrides.fans ?? 50000,
    room: overrides.room ?? 12345,
    guard: overrides.guard ?? 20,
    sign: overrides.sign ?? "每天开心直播！",
    rarity: overrides.rarity ?? "SR",
    isSpecial: overrides.isSpecial,
  };
}

describe("XuHuan-inspired 3v3 VUP PVP Engine & Numerical Balance", () => {
  it("enforces 3 unique cards and Cost <= 12 balance rule", () => {
    const sp = makeCard({ id: "sp-1", uid: "410741448", rarity: "SP", fans: 54558 });
    const lr1 = makeCard({ id: "lr-1", uid: "11073", rarity: "LR", fans: 5000000 });
    const lr2 = makeCard({ id: "lr-2", uid: "282994", rarity: "LR", fans: 3400000 });
    const sr = makeCard({ id: "sr-1", uid: "30001", rarity: "SR", fans: 60000 });
    const r = makeCard({ id: "r-1", uid: "40001", rarity: "R", fans: 15000 });

    // SP(6) + LR(5) + LR(5) = 16 > 12 -> rejected
    const over = validateTeamCost([sp, lr1, lr2]);
    expect(over.ok).toBe(false);
    expect(over.totalCost).toBe(16);

    // SP(6) + LR(5) + R(1) = 12 <= 12 -> accepted
    const exact = validateTeamCost([sp, lr1, r]);
    expect(exact.ok).toBe(true);
    expect(exact.totalCost).toBe(PVP_MAX_TEAM_COST);

    // Duplicate card -> rejected
    expect(validateTeamCost([sr, sr, r]).ok).toBe(false);
  });

  it("applies soft-counter cycle (break -> guard -> crit -> evade -> break) with 1.30 / 1.00 / 0.75", () => {
    expect(getCounterMultiplier("break", "guard")).toBe(1.3);
    expect(getCounterMultiplier("guard", "crit")).toBe(1.3);
    expect(getCounterMultiplier("crit", "evade")).toBe(1.3);
    expect(getCounterMultiplier("evade", "break")).toBe(1.3);

    expect(getCounterMultiplier("guard", "break")).toBe(0.75);
    expect(getCounterMultiplier("break", "break")).toBe(1.0);
    expect(getCounterMultiplier("break", "crit")).toBe(1.0);
  });

  it("compresses fans logarithmically and keeps high-star R/SR competitive against 1-star UR/LR", () => {
    const millionLr = buildPvpUnit(makeCard({ id: "lr", uid: "11073", rarity: "LR", fans: 5_000_000, guard: 1200 }), 1);
    const smallR5Star = buildPvpUnit(makeCard({ id: "r5", uid: "998877", rarity: "R", fans: 15_000, guard: 5 }), 12);

    // Log compression: 5M fans should NOT have >2x HP of 15k fans
    expect(millionLr.hpContribution / smallR5Star.hpContribution).toBeLessThan(1.75);

    // Total 4D stat budget of 5★ R (376 * 1.12 = 421) is very close to 1★ LR (440)
    const sum = (u: ReturnType<typeof buildPvpUnit>) =>
      u.stats.break + u.stats.guard + u.stats.crit + u.stats.evade;
    expect(sum(smallR5Star)).toBeGreaterThanOrEqual(410);
    expect(sum(millionLr) - sum(smallR5Star)).toBeLessThan(35);
  });

  it("runs a 100-match Monte Carlo check verifying underdog 5★ SR/R team can beat 1★ LR/UR/SSR team", () => {
    const highCards = [
      makeCard({ id: "h1", uid: "11073", name: "LR头牌", rarity: "LR", fans: 3_000_000 }),
      makeCard({ id: "h2", uid: "20002", name: "UR歌姬", rarity: "UR", fans: 700_000 }),
      makeCard({ id: "h3", uid: "30003", name: "SSR主播", rarity: "SSR", fans: 250_000 }),
    ];
    const underdogCards = [
      makeCard({ id: "u1", uid: "40004", name: "5星SR", rarity: "SR", fans: 80_000 }),
      makeCard({ id: "u2", uid: "50005", name: "5星SR2", rarity: "SR", fans: 65_000 }),
      makeCard({ id: "u3", uid: "60006", name: "5星R", rarity: "R", fans: 20_000 }),
    ];

    const highTeam = buildTeamSnapshot("高稀有1星队", 1200, highCards, { h1: 1, h2: 1, h3: 1 }, ["first_strike", "star_barrier"], "aggressive");
    const underdogTeam = buildTeamSnapshot("草根5星队", 1200, underdogCards, { u1: 12, u2: 12, u3: 12 }, ["underdog_spirit", "last_stand"]);

    let underdogWins = 0;
    const strategies: PvpStrategy[] = ["evade", "guard", "evade"]; // 针对激进型 AI（破招/会心）做反制
    for (let i = 0; i < 100; i++) {
      let st = initBattle(underdogTeam, highTeam, 202600 + i);
      for (let r = 0; r < 3 && !st.finished; r++) {
        st = resolveBattleRound(st, strategies[r]);
      }
      if (st.winner === "player") underdogWins += 1;
    }

    // 有针对性策略时，草根 5★ 队应有明显可观胜率（既不是 0% 被碾压，也不是 100% 破坏平衡）
    expect(underdogWins).toBeGreaterThanOrEqual(25);
    expect(underdogWins).toBeLessThanOrEqual(95);
  });

  it("finishes in at most 3 rounds with valid diagnosis and computes positive Elo on win", () => {
    const cardsA = [
      makeCard({ id: "a1", uid: "101", rarity: "SSR" }),
      makeCard({ id: "a2", uid: "102", rarity: "SR" }),
      makeCard({ id: "a3", uid: "103", rarity: "R" }),
    ];
    const cardsB = [
      makeCard({ id: "b1", uid: "201", rarity: "SSR" }),
      makeCard({ id: "b2", uid: "202", rarity: "SR" }),
      makeCard({ id: "b3", uid: "203", rarity: "R" }),
    ];
    const teamA = buildTeamSnapshot("A队", 1000, cardsA, { a1: 2, a2: 3, a3: 4 }, ["first_strike"]);
    const teamB = buildTeamSnapshot("B队", 1050, cardsB, { b1: 2, b2: 3, b3: 4 }, ["star_barrier"], "balanced");

    let st = initBattle(teamA, teamB, 987654);
    st = resolveBattleRound(st, "break");
    if (!st.finished) st = resolveBattleRound(st, "guard");
    if (!st.finished) st = resolveBattleRound(st, "crit");

    expect(st.finished).toBe(true);
    expect(st.rounds.length).toBeLessThanOrEqual(3);
    expect(st.diagnosisHeadline.length).toBeGreaterThan(0);

    const winReward = computePvpRewards(1000, 1050, "player");
    expect(winReward.ratingDelta).toBeGreaterThan(0);
    expect(winReward.expGain).toBeGreaterThan(0);
  });

  it("migrates legacy v2 saves seamlessly with default PVP fields", () => {
    const res = validateSaveObject({
      version: 2,
      points: 100,
      totalDraws: 20,
      owned: { "vup-11073": 2 },
    });
    expect(res.ok).toBe(true);
    expect(res.save?.pvpRating).toBe(1000);
    expect(res.save?.pvpWins).toBe(0);
    expect(res.save?.pvpDeckIds).toEqual([]);
    expect(res.save?.pvpProtocols.length).toBeGreaterThan(0);
  });
});

import {
  COMBINATION_STATS,
  TALENT_POOL,
  TALENT_TIER_ORDER,
  computeTalentCombatModifiers,
  rollCardBuildProfile,
  rollTalentReforge,
  validateSkillLoadout,
} from "../src/lib/gachaTalents";

describe("百亿天赋池 · 术法自由搭配 · 洗练升阶系统", () => {
  it("天赋池恰好 264 条且不重复，组合总数超过 300 亿", () => {
    expect(TALENT_POOL.length).toBe(264);
    expect(new Set(TALENT_POOL.map((t) => t.id)).size).toBe(264);
    expect(new Set(TALENT_POOL.map((t) => t.name)).size).toBe(264);
    expect(COMBINATION_STATS.tripleCombos).toBe(3031864);
    expect(COMBINATION_STATS.totalCombinations).toBeGreaterThan(30_000_000_000);
  });

  it("每张卡抽出的 3 条天赋互不重复，且正确标注朱砂新/重复与粉尘奖励", () => {
    const r1 = rollCardBuildProfile("vup_test_1", 12345, []);
    expect(r1.profile.talents.length).toBe(3);
    const ids1 = r1.profile.talents.map((t) => t.talentId);
    expect(new Set(ids1).size).toBe(3);
    expect(r1.newTalentIds.length).toBe(3);
    expect(r1.dustReward).toBe(450);

    // 同一批天赋已被收录后再抽，重复词条标 isNew=false
    const r2 = rollCardBuildProfile("vup_test_1", 12345, ids1);
    expect(r2.newTalentIds.length).toBe(0);
    expect(r2.profile.talents.every((t) => t.isNew === false)).toBe(true);
    expect(r2.dustReward).toBe(120);
  });

  it("术法搭配强制保持 1 本命 + 2 条不重复主动 + 1 被动", () => {
    const fixed = validateSkillLoadout({
      ultimate: "ult_armor_breaker",
      actives: ["act_high_meme", "act_high_meme"],
      passive: "pas_unyielding",
    });
    expect(fixed.ultimate).toBe("ult_armor_breaker");
    expect(fixed.actives[0]).toBe("act_high_meme");
    expect(fixed.actives[1]).not.toBe("act_high_meme");
    expect(fixed.passive).toBe("pas_unyielding");
  });

  it("凡品洗练多次能稳定升至灵品，且单卡 PVP 词条总加成硬性封顶 15%", () => {
    let upgraded = 0;
    for (let i = 1; i <= 100; i++) {
      const res = rollTalentReforge(0, { talentId: "t_001", tier: "N" }, ["t_002", "t_003"], i * 997, []);
      if (res.tierDelta === 1 && res.newTalent.tier === "R") upgraded += 1;
    }
    expect(upgraded).toBeGreaterThan(25);
    expect(upgraded).toBeLessThan(65);

    // 即使三条全是仙品 SP 词条，PVP 总增益也严格封顶 <= 15%
    const maxMod = computeTalentCombatModifiers([
      { talentId: "t_001", tier: TALENT_TIER_ORDER[4] },
      { talentId: "t_002", tier: TALENT_TIER_ORDER[4] },
      { talentId: "t_003", tier: TALENT_TIER_ORDER[4] },
    ]);
    expect(maxMod.totalEffectivePct).toBeLessThanOrEqual(15);
  });
});

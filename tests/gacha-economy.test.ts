import { describe, expect, it } from "vitest";
import { GACHA_CONFIG } from "@/lib/gachaConfig";
import {
  applyExpGain,
  computeRegenPacks,
  estimateTenPullPointReturn,
  generateShelfOffers,
  getOddsForLevel,
} from "@/lib/gachaEconomy";
import { validateSaveObject } from "@/lib/gachaSafety";

describe("Gacha 第 1 部分经济与留存校验", () => {
  it("Lv1 到 Lv100 指数平滑插值准确且概率总和为 100%", () => {
    const lv1 = getOddsForLevel(1, "standard");
    expect(lv1.SR).toBeCloseTo(3.0, 2);
    expect(lv1.SSR).toBeCloseTo(0.8, 2);
    expect(lv1.UR).toBeCloseTo(0.15, 2);
    expect(lv1.LR).toBeCloseTo(0.05, 2);
    expect(lv1.SP).toBeCloseTo(0.02, 2);
    expect(lv1.SP + lv1.LR + lv1.UR + lv1.SSR + lv1.SR + lv1.R + lv1.N).toBeCloseTo(100, 1);

    const lv100 = getOddsForLevel(100, "standard");
    expect(lv100.SR).toBeCloseTo(12.0, 2);
    expect(lv100.SSR).toBeCloseTo(6.0, 2);
    expect(lv100.UR).toBeCloseTo(1.5, 2);
    expect(lv100.LR).toBeCloseTo(0.5, 2);
    expect(lv100.SP).toBeCloseTo(0.3, 2);
    expect(lv100.SP + lv100.LR + lv100.UR + lv100.SSR + lv100.SR + lv100.R + lv100.N).toBeCloseTo(100, 1);

    const lv50 = getOddsForLevel(50, "standard");
    expect(lv50.SSR).toBeGreaterThan(lv1.SSR);
    expect(lv50.SSR).toBeLessThan(lv100.SSR);
  });

  it("十连 100pt 期望返还控制在约 60pt，且满级全重复也绝不倒赚", () => {
    const midEv = estimateTenPullPointReturn(50, 0.75);
    expect(midEv).toBeGreaterThan(45);
    expect(midEv).toBeLessThan(75);

    const maxWorstCase = estimateTenPullPointReturn(100, 1.0);
    expect(maxWorstCase).toBeLessThan(GACHA_CONFIG.TEN_PULL_COST);
  });

  it("经验升级可正确处理连升多级与满级封顶", () => {
    const res = applyExpGain(1, 0, 30);
    // Lv1->2 需10, Lv2->3 需14 => 共耗 24 升至 Lv3 剩 6 exp
    expect(res.level).toBe(3);
    expect(res.exp).toBe(6);
    expect(res.levelsGained).toBe(2);

    const maxRes = applyExpGain(99, 0, 999999);
    expect(maxRes.level).toBe(100);
    expect(maxRes.exp).toBe(0);
  });

  it("卡包离线自然恢复至上限，超过上限时不扣减已有库存", () => {
    const t0 = 1_700_000_000_000;
    const stepMs = GACHA_CONFIG.PACK_REGEN_MINUTES * 60_000;
    const recovered = computeRegenPacks(1, t0, t0 + stepMs * 10);
    expect(recovered.basicPacks).toBe(GACHA_CONFIG.MAX_STORED_PACKS);

    const newbie = computeRegenPacks(10, t0, t0 + stepMs * 10);
    expect(newbie.basicPacks).toBe(10);
  });

  it("限时货架同一窗口全服确定性一致且为 4~6 格", () => {
    const a = generateShelfOffers(12345);
    const b = generateShelfOffers(12345);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThanOrEqual(4);
    expect(a.length).toBeLessThanOrEqual(6);
  });

  it("旧版 v1 存档无损迁移到 v2 并按总抽数换算初始等级", () => {
    const v1 = {
      points: 420,
      totalDraws: 50,
      owned: { "vup-410741448": 1 },
      history: [{ id: "vup-410741448", at: 1700000000000 }],
    };
    const checked = validateSaveObject(v1);
    expect(checked.ok).toBe(true);
    expect(checked.save?.version).toBe(2);
    expect(checked.save?.points).toBe(420);
    expect(checked.save?.owned["vup-410741448"]).toBe(1);
    expect(checked.save?.level).toBeGreaterThan(1);
    expect(checked.save?.basicPacks).toBe(GACHA_CONFIG.MAX_STORED_PACKS);
  });
});

import { describe, expect, it } from "vitest";
import { getTierVisualSpec, sortCardsForReveal } from "@/lib/gachaRitual";

describe("Gacha 第 2 部分开包仪式状态机与分层演出", () => {
  it("sortCardsForReveal 按稀有度从低到高排序，确保最高稀有度压轴", () => {
    const raw = [
      { card: { id: "sp", rarity: "SP" as const } },
      { card: { id: "n", rarity: "N" as const } },
      { card: { id: "ssr", rarity: "SSR" as const } },
      { card: { id: "r", rarity: "R" as const } },
      { card: { id: "lr", rarity: "LR" as const } },
      { card: { id: "sr", rarity: "SR" as const } },
      { card: { id: "ur", rarity: "UR" as const } },
    ];
    const sorted = sortCardsForReveal(raw);
    expect(sorted.map((x) => x.card.rarity)).toEqual([
      "N",
      "R",
      "SR",
      "SSR",
      "UR",
      "LR",
      "SP",
    ]);
  });

  it("SSR 卡背闪金停顿 500ms 后翻转，reduced-motion 显著缩短停顿", () => {
    const ssr = getTierVisualSpec("SSR", false);
    expect(ssr.preFlipPauseMs).toBe(500);
    expect(ssr.vibratePattern).toBe(45);

    const ssrReduced = getTierVisualSpec("SSR", true);
    expect(ssrReduced.preFlipPauseMs).toBeLessThan(ssr.preFlipPauseMs);

    const n = getTierVisualSpec("N", false);
    expect(n.preFlipPauseMs).toBe(0);
    expect(n.vibratePattern).toBeNull();
  });
});

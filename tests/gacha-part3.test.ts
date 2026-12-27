import { describe, expect, it } from "vitest";
import {
  buildPoolAnalyticsIndex,
  computeVupRadarStats,
  deriveTalentTags,
  getCardAnalytics,
  RADAR_AXES,
} from "@/lib/gachaStats";
import { computeLuckIndex } from "@/lib/gachaLuck";
import {
  evaluateTrophies,
  getTimeSlotBit,
  TROPHY_DEFS,
} from "@/lib/gachaTrophies";
import {
  countRecentClaims24h,
  extractGiftCodeFromText,
  isValidGiftCode,
  normalizeGiftCode,
} from "@/lib/gachaGift";
import { createEmptyGachaSave, validateSaveObject } from "@/lib/gachaSafety";
import type { VupCard } from "@/lib/gachaTypes";

const SAMPLE_POOL: VupCard[] = [
  {
    id: "sp-milky-8th",
    uid: "410741448",
    name: "Milky · 8周年限定橘猫",
    face: "https://i0.hdslb.com/bfs/face/5db942e8a3bd0161ecbff195debb8bea86cf1262.jpg",
    fans: 54558,
    room: 21399689,
    guard: 0,
    sign: "8周年隐藏彩蛋卡！喜欢游戏的宇宙猫耳族！",
    rarity: "SP",
    isSpecial: true,
  },
  {
    id: "vup-410741448",
    uid: "410741448",
    name: "Milky_Vtuber",
    face: "https://i0.hdslb.com/bfs/face/5db942e8a3bd0161ecbff195debb8bea86cf1262.jpg",
    fans: 54558,
    room: 21399689,
    guard: 0,
    sign: "喵吼，我是みるきぃ！喜欢游戏的vtuber！",
    rarity: "SR",
    isMilky: true,
  },
  {
    id: "vup-11073",
    uid: "11073",
    name: "hanser",
    face: "https://i0.hdslb.com/bfs/face/0d179321aca5adc3a18f5e257c2f8ada1956063b.jpg",
    fans: 5177023,
    room: 12345,
    guard: 1200,
    sign: "爱唱歌的元老歌姬，每晚八点直播杂谈",
    rarity: "LR",
  },
  {
    id: "vup-9999999999",
    uid: "9999999999",
    name: "新人小萌新",
    face: "https://i0.hdslb.com/bfs/face/member/noface.jpg",
    fans: 1200,
    room: 0,
    guard: 0,
    sign: "",
    rarity: "N",
  },
];

describe("Part 3.1: 六维确定性雷达算法与百分位排名", () => {
  it("相同 UID 每次生成的六维数值完全确定，且落在 [12, 99]", () => {
    const a = computeVupRadarStats(SAMPLE_POOL[2]);
    const b = computeVupRadarStats(SAMPLE_POOL[2]);
    expect(a).toEqual(b);
    for (const ax of RADAR_AXES) {
      expect(a[ax.key]).toBeGreaterThanOrEqual(12);
      expect(a[ax.key]).toBeLessThanOrEqual(99);
    }
  });

  it("高粉丝/高舰长/老 UID 卡片在人气、铁粉、资历维度显著高于新人卡", () => {
    const veteran = computeVupRadarStats(SAMPLE_POOL[2]);
    const rookie = computeVupRadarStats(SAMPLE_POOL[3]);
    expect(veteran.popularity).toBeGreaterThan(rookie.popularity);
    expect(veteran.devotion).toBeGreaterThan(rookie.devotion);
    expect(veteran.seniority).toBeGreaterThan(rookie.seniority);
  });

  it("全池索引计算粉丝百分位与六维排名准确，天赋标签数量在 1~3 个", () => {
    const idx = buildPoolAnalyticsIndex(SAMPLE_POOL);
    const top = getCardAnalytics(SAMPLE_POOL[2], idx);
    const low = getCardAnalytics(SAMPLE_POOL[3], idx);
    expect(top.fansPercentile).toBe(100);
    expect(low.fansPercentile).toBe(0);
    expect(top.axisRanks.popularity.rank).toBe(1);
    expect(top.talents.length).toBeGreaterThanOrEqual(1);
    expect(top.talents.length).toBeLessThanOrEqual(3);
    expect(deriveTalentTags(SAMPLE_POOL[0]).some((t) => t.label === "宇宙猫耳族")).toBe(true);
  });
});

describe("Part 3.4: 欧非指数算法", () => {
  it("抽到 SP 必为宇宙天选欧皇，全 N 低于 100 期望线", () => {
    const spReport = computeLuckIndex(["SP"], 1, "milky_up");
    expect(spReport.index).toBeGreaterThan(800);
    expect(spReport.tierTitle).toBe("宇宙天选欧皇");

    const allN = computeLuckIndex(["N", "N", "N", "N", "N"], 50, "standard");
    expect(allN.index).toBeLessThan(85);
  });
});

describe("Part 3.5: 60 奖杯成就系统", () => {
  it("包含 60 个唯一 ID 奖杯且均匀覆盖 6 大类", () => {
    expect(TROPHY_DEFS.length).toBe(60);
    const ids = new Set(TROPHY_DEFS.map((t) => t.id));
    expect(ids.size).toBe(60);
    const cats = new Set(TROPHY_DEFS.map((t) => t.category));
    expect(cats.size).toBe(6);
  });

  it("达成条件时正确解锁并计算经验奖励，重复评估不重复发奖", () => {
    const now = Date.UTC(2026, 11, 27, 13, 0, 0); // 东八区 21:00 (黄金档 + 周日)
    const save = createEmptyGachaSave(now, "11111111-1111-4111-8111-111111111111");
    save.totalDraws = 10;
    save.owned = {
      "sp-milky-8th": 1,
      "vup-410741448": 1,
      "vup-11073": 5,
    };
    save.favorites = { "vup-410741448": true };
    save.trophyCounters = {
      timeSlotsBitmask: getTimeSlotBit(now),
      shelfClaims: 1,
      chestsOpened: 1,
    };

    const first = evaluateTrophies(save, SAMPLE_POOL, now);
    expect(first.newlyUnlocked.length).toBeGreaterThan(5);
    expect(first.totalExpReward).toBeGreaterThan(0);
    expect(first.nextUnlockedMap.col_milky_sp).toBe(now);
    expect(first.nextUnlockedMap.stat_fans_3m).toBe(now);
    expect(first.nextUnlockedMap.stat_dup_5).toBe(now);

    const updatedSave = { ...save, trophiesUnlocked: first.nextUnlockedMap };
    const second = evaluateTrophies(updatedSave, SAMPLE_POOL, now + 1000);
    expect(second.newlyUnlocked.length).toBe(0);
    expect(second.totalExpReward).toBe(0);
    expect(second.closestLocked.length).toBeGreaterThan(0);
  });
});

describe("Part 3.2: 送卡码规范化与 24h 计数", () => {
  it("支持纯 25 位、带连字符及 URL ?gift= 参数提取", () => {
    const raw25 = "abcde12345fghjk67890mnpqr";
    const norm = normalizeGiftCode(raw25);
    expect(norm).toBe("ABCDE-12345-FGHJK-67890-MNPQR");
    expect(isValidGiftCode(norm)).toBe(true);
    expect(
      extractGiftCodeFromText(`https://milkyvtuber.space/gacha/?gift=${norm}`)
    ).toBe(norm);
    expect(extractGiftCodeFromText("无效内容")).toBeNull();
  });

  it("仅统计最近 24 小时内的领卡次数", () => {
    const now = 1_800_000_000_000;
    const log = [
      now - 26 * 3600_000, // 超过 24h
      now - 2 * 3600_000,
      now - 10 * 60_000,
    ];
    expect(countRecentClaims24h(log, now)).toBe(2);
  });
});

describe("存档无缝迁移兼容（v1/v2 → 第 3 部分）", () => {
  it("旧版 v2 存档无新增字段时可无损通过校验，并从 history 回填 firstObtainedAt", () => {
    const legacyV2 = {
      version: 2,
      points: 350,
      totalDraws: 12,
      owned: { "vup-11073": 2 },
      favorites: { "vup-11073": true },
      binderUnlocked: ["3x3"],
      binderSlots: {},
      history: [{ id: "vup-11073", at: 1730000000000 }],
      level: 4,
      exp: 5,
    };

    const res = validateSaveObject(legacyV2);
    expect(res.ok).toBe(true);
    expect(res.save?.firstObtainedAt["vup-11073"]).toBe(1730000000000);
    expect(res.save?.giftedCards).toEqual({});
    expect(res.save?.trophiesUnlocked).toEqual({});
    expect(res.save?.trophyCounters).toEqual({});
    expect(res.save?.giftClaimLog).toEqual([]);
  });
});

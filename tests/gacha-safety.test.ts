import { describe, expect, it } from "vitest";
import {
  FACE_FALLBACK_URL,
  formatTime24h,
  hasSensitiveWord,
  HISTORY_LIMIT,
  MAX_IMPORT_CODE_LEN,
  parseAndValidateImportCode,
  sanitizeDisplayText,
  sanitizeFaceUrl,
} from "@/lib/gachaSafety";

function encodeSave(obj: unknown): string {
  return btoa(unescape(encodeURIComponent(JSON.stringify(obj))));
}

describe("Gacha 第 0 部分安全与存档校验", () => {
  it("仅允许 B 站 i0/i1/i2.hdslb.com 头像，其余替换为默认兜底图", () => {
    expect(sanitizeFaceUrl("https://i0.hdslb.com/bfs/face/abc.jpg")).toBe(
      "https://i0.hdslb.com/bfs/face/abc.jpg"
    );
    expect(sanitizeFaceUrl("http://i2.hdslb.com/bfs/face/xyz.jpg")).toBe(
      "https://i2.hdslb.com/bfs/face/xyz.jpg"
    );
    expect(sanitizeFaceUrl("https://evil.example.com/a.jpg")).toBe(FACE_FALLBACK_URL);
    expect(sanitizeFaceUrl("javascript:alert(1)")).toBe(FACE_FALLBACK_URL);
    expect(sanitizeFaceUrl("")).toBe(FACE_FALLBACK_URL);
  });

  it("文本清洗移除控制字符并截断长度 + 敏感词过滤", () => {
    expect(sanitizeDisplayText("  Milky\u0000\u202E猫猫  ", 10)).toBe("Milky猫猫");
    expect(sanitizeDisplayText("A".repeat(50), 30)).toHaveLength(30);
    expect(hasSensitiveWord("欢迎来代充")).toBe(true);
    expect(hasSensitiveWord("宇宙猫耳族")).toBe(false);
  });

  it("时间格式化强制 24 小时制", () => {
    const out = formatTime24h(new Date("2026-12-07T20:05:09+08:00").getTime(), false);
    expect(out).not.toMatch(/AM|PM|上午|下午/i);
    expect(out).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  });

  it("继承码严格校验：拒绝超长/损坏/异常数值，兼容旧版 history 并返回预览", () => {
    expect(parseAndValidateImportCode("x".repeat(MAX_IMPORT_CODE_LEN + 1)).ok).toBe(false);
    expect(parseAndValidateImportCode("not-base64!!!").ok).toBe(false);
    expect(
      parseAndValidateImportCode(encodeSave({ points: -10, totalDraws: 5, owned: {} })).ok
    ).toBe(false);

    const legacySave = {
      points: 350,
      totalDraws: 42,
      owned: { "vup-410741448": 2, "sp-milky-8th": 1 },
      favorites: { "sp-milky-8th": true },
      binderUnlocked: ["3x3", "4x4"],
      binderSlots: { "3x3": { "0": "sp-milky-8th" } },
      history: Array.from({ length: HISTORY_LIMIT + 30 }, (_, i) => ({
        id: `vup-${i}`,
        at: 1700000000000 + i * 1000,
      })),
    };
    const res = parseAndValidateImportCode(encodeSave(legacySave));
    expect(res.ok).toBe(true);
    expect(res.preview).toEqual({
      points: 350,
      totalDraws: 42,
      ownedCount: 2,
      level: 5,
    });
    expect(res.save?.history).toHaveLength(HISTORY_LIMIT);
  });
});

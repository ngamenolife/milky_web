import { GACHA_CONFIG, type Rarity } from "@/lib/gachaConfig";
import { estimateLevelFromDraws, type ShelfThemeId, type TrayPack } from "@/lib/gachaEconomy";

export const FACE_FALLBACK_URL = "https://i0.hdslb.com/bfs/face/member/noface.jpg";
export const ALLOWED_BILI_FACE_RE = /^https:\/\/i[012]\.hdslb\.com\//i;
export const HISTORY_LIMIT = 200;
export const MAX_IMPORT_CODE_LEN = 250_000;
export const SAVE_BACKUP_KEY = "milky_bv_gacha_save_backup_v1";

const BAD_WORDS = [
  "代充",
  "菠菜",
  "博彩",
  "赌博",
  "色情",
  "裸聊",
  "私服",
  "办证",
  "发票",
  "兼职刷单",
];

const VALID_RARITIES = new Set<Rarity>(["SP", "LR", "UR", "SSR", "SR", "R", "N"]);
const VALID_PACK_KINDS = new Set(["basic", "theme", "gold", "sr_plus"]);
const VALID_THEMES = new Set<ShelfThemeId>([
  "million_hall",
  "rising_stars",
  "guard_fleet",
  "live_regulars",
  "milky_galaxy",
  "poet_sign",
]);

export interface GachaHistoryItem {
  id: string;
  at: number;
}

export interface ValidatedGachaSave {
  version: number;
  anonId: string;
  points: number;
  totalDraws: number;
  owned: Record<string, number>;
  favorites: Record<string, boolean>;
  binderUnlocked: string[];
  binderSlots: Record<string, Record<number, string>>;
  history: GachaHistoryItem[];
  level: number;
  exp: number;
  basicPacks: number;
  lastPackRegenAt: number;
  packTray: TrayPack[];
  chests: number;
  pitySinceSsr: number;
  hasSrPlusInFirst30: boolean;
  shelfClaimedWindow: number;
  shelfClaimedSlots: number[];
  lastBasicBundleAt: number;
  loginStreak: number;
  lastLoginDay: string;
  lastDailyChestDay: string;
  streakRewardClaimedDay: string;
  nextMilestoneLevel: number;
  updatedAt: number;
  /** 第 3 部分新增：每张卡首次获得时间戳（ms） */
  firstObtainedAt: Record<string, number>;
  /** 第 3 部分新增：通过送卡码受赠获得的卡片集合（禁止二次送礼） */
  giftedCards: Record<string, boolean>;
  /** 第 3 部分新增：已解锁奖杯 ID -> 解锁时间戳（ms） */
  trophiesUnlocked: Record<string, number>;
  /** 第 3 部分新增：奖杯进度累计计数器 */
  trophyCounters: Record<string, number>;
  /** 第 3 部分新增：近 24 小时领卡时间戳日志（前端快速展示，服务端二次硬校验） */
  giftClaimLog: number[];
  /** PVP 虚环对决模式新增字段（兼容旧存档，默认 1000 分） */
  pvpRating: number;
  pvpWins: number;
  pvpLosses: number;
  pvpDeckIds: string[];
  pvpProtocols: string[];
}

export interface ImportValidationResult {
  ok: boolean;
  error?: string;
  save?: ValidatedGachaSave;
  preview?: {
    points: number;
    totalDraws: number;
    ownedCount: number;
    level: number;
  };
}

export function createEmptyGachaSave(nowMs = Date.now(), anonId = ""): ValidatedGachaSave {
  return {
    version: 2,
    anonId,
    points: 0,
    totalDraws: 0,
    owned: {},
    favorites: {},
    binderUnlocked: ["3x3"],
    binderSlots: {},
    history: [],
    level: 1,
    exp: 0,
    basicPacks: GACHA_CONFIG.INITIAL_NEW_PLAYER_PACKS,
    lastPackRegenAt: nowMs,
    packTray: [],
    chests: 0,
    pitySinceSsr: 0,
    hasSrPlusInFirst30: false,
    shelfClaimedWindow: -1,
    shelfClaimedSlots: [],
    lastBasicBundleAt: 0,
    loginStreak: 0,
    lastLoginDay: "",
    lastDailyChestDay: "",
    streakRewardClaimedDay: "",
    nextMilestoneLevel: GACHA_CONFIG.MILESTONE_STEP,
    updatedAt: nowMs,
    firstObtainedAt: {},
    giftedCards: {},
    trophiesUnlocked: {},
    trophyCounters: {},
    giftClaimLog: [],
    pvpRating: 1000,
    pvpWins: 0,
    pvpLosses: 0,
    pvpDeckIds: [],
    pvpProtocols: ["first_strike", "star_barrier"],
  };
}

export function sanitizeFaceUrl(raw: unknown): string {
  const s = String(raw ?? "").trim().replace(/^http:\/\//i, "https://");
  return ALLOWED_BILI_FACE_RE.test(s) ? s : FACE_FALLBACK_URL;
}

export function sanitizeDisplayText(raw: unknown, maxLen: number): string {
  return String(raw ?? "")
    .replace(/[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function hasSensitiveWord(raw: string): boolean {
  const lower = raw.toLowerCase();
  return BAD_WORDS.some((w) => lower.includes(w));
}

/** 强制 24 小时制时间格式（HH:mm:ss 或 YYYY/MM/DD HH:mm） */
export function formatTime24h(ts: number, withDate = false): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "--:--:--";
  if (withDate) {
    return d.toLocaleString("zh-CN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  }
  return d.toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/** 带空间不足检测的 localStorage 写入，绝不静默失败 */
export function safeWriteLocalStorage(
  key: string,
  value: string
): { ok: boolean; quotaExceeded: boolean } {
  try {
    localStorage.setItem(key, value);
    return { ok: true, quotaExceeded: false };
  } catch (err) {
    const isQuota =
      err instanceof DOMException &&
      (err.name === "QuotaExceededError" || err.code === 22 || err.code === 1014);
    return { ok: false, quotaExceeded: isQuota };
  }
}

export function backupCurrentSave(currentSave: unknown): boolean {
  try {
    localStorage.setItem(
      SAVE_BACKUP_KEY,
      JSON.stringify({ backedUpAt: Date.now(), save: currentSave })
    );
    return true;
  } catch {
    return false;
  }
}

export function readBackupSave(): { backedUpAt: number; save: ValidatedGachaSave } | null {
  try {
    const raw = localStorage.getItem(SAVE_BACKUP_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { backedUpAt?: unknown; save?: unknown };
    if (!isPlainRecord(parsed) || !isPlainRecord(parsed.save)) return null;
    const checked = validateSaveObject(parsed.save);
    if (!checked.ok || !checked.save) return null;
    return {
      backedUpAt: typeof parsed.backedUpAt === "number" ? parsed.backedUpAt : Date.now(),
      save: checked.save,
    };
  } catch {
    return null;
  }
}

function isPlainRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === "object" && !Array.isArray(v);
}

function clampInt(raw: unknown, fallback: number, min: number, max: number): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(raw)));
}

export function validateSaveObject(parsed: unknown): ImportValidationResult {
  if (!isPlainRecord(parsed)) {
    return { ok: false, error: "存档根结构无效" };
  }

  const points = parsed.points;
  const totalDraws = parsed.totalDraws;
  if (
    typeof points !== "number" ||
    !Number.isFinite(points) ||
    points < 0 ||
    points > 100_000_000
  ) {
    return { ok: false, error: "存档积分字段异常" };
  }
  if (
    typeof totalDraws !== "number" ||
    !Number.isFinite(totalDraws) ||
    totalDraws < 0 ||
    totalDraws > 10_000_000
  ) {
    return { ok: false, error: "存档累计抽数字段异常" };
  }
  if (!isPlainRecord(parsed.owned)) {
    return { ok: false, error: "存档已拥有卡片表结构异常" };
  }

  const cleanOwned: Record<string, number> = {};
  for (const [k, v] of Object.entries(parsed.owned)) {
    if (
      typeof k === "string" &&
      k.length > 0 &&
      k.length <= 64 &&
      typeof v === "number" &&
      Number.isFinite(v) &&
      v > 0
    ) {
      cleanOwned[k] = Math.min(9999, Math.floor(v));
    }
  }

  const cleanFav: Record<string, boolean> = {};
  if (isPlainRecord(parsed.favorites)) {
    for (const [k, v] of Object.entries(parsed.favorites)) {
      if (typeof k === "string" && k.length > 0 && k.length <= 64 && v === true) {
        cleanFav[k] = true;
      }
    }
  }

  const allowedGrids = new Set(["3x3", "4x4", "6x6", "9x9"]);
  const cleanUnlocked = Array.isArray(parsed.binderUnlocked)
    ? parsed.binderUnlocked.filter((x): x is string => typeof x === "string" && allowedGrids.has(x))
    : ["3x3"];
  if (!cleanUnlocked.includes("3x3")) cleanUnlocked.unshift("3x3");

  const cleanSlots: Record<string, Record<number, string>> = {};
  if (isPlainRecord(parsed.binderSlots)) {
    for (const [gridKey, slotObj] of Object.entries(parsed.binderSlots)) {
      if (!allowedGrids.has(gridKey) || !isPlainRecord(slotObj)) continue;
      const map: Record<number, string> = {};
      for (const [idxStr, cardId] of Object.entries(slotObj)) {
        const idx = Number(idxStr);
        if (
          Number.isInteger(idx) &&
          idx >= 0 &&
          idx < 81 &&
          typeof cardId === "string" &&
          cardId.length > 0 &&
          cardId.length <= 64
        ) {
          map[idx] = cardId;
        }
      }
      cleanSlots[gridKey] = map;
    }
  }

  const cleanHistory: GachaHistoryItem[] = [];
  if (Array.isArray(parsed.history)) {
    for (const item of parsed.history.slice(0, HISTORY_LIMIT)) {
      if (!isPlainRecord(item)) continue;
      const rawId =
        typeof item.id === "string"
          ? item.id
          : typeof item.cardId === "string"
            ? item.cardId
            : "";
      if (!rawId) continue;
      cleanHistory.push({
        id: rawId.slice(0, 64),
        at: typeof item.at === "number" && Number.isFinite(item.at) ? item.at : Date.now(),
      });
    }
  }

  const nowMs = Date.now();
  const safeDraws = Math.floor(totalDraws);
  const isV2 = parsed.version === 2;
  const migratedEst = estimateLevelFromDraws(safeDraws);

  const rawLevel =
    typeof parsed.level === "number" && Number.isFinite(parsed.level) && parsed.level >= 1
      ? clampInt(parsed.level, 1, 1, GACHA_CONFIG.MAX_LEVEL)
      : migratedEst.level;
  const rawExp =
    typeof parsed.exp === "number" && Number.isFinite(parsed.exp) && parsed.exp >= 0
      ? clampInt(parsed.exp, 0, 0, 100_000)
      : isV2
        ? 0
        : migratedEst.exp;

  const defaultPacks = isV2
    ? GACHA_CONFIG.MAX_STORED_PACKS
    : safeDraws > 0
      ? GACHA_CONFIG.MAX_STORED_PACKS
      : GACHA_CONFIG.INITIAL_NEW_PLAYER_PACKS;

  const cleanTray: TrayPack[] = [];
  if (Array.isArray(parsed.packTray)) {
    for (const p of parsed.packTray.slice(0, 60)) {
      if (!isPlainRecord(p)) continue;
      const kind = typeof p.kind === "string" && VALID_PACK_KINDS.has(p.kind) ? p.kind : "theme";
      const minR =
        typeof p.guaranteeMinRarity === "string" && VALID_RARITIES.has(p.guaranteeMinRarity as Rarity)
          ? (p.guaranteeMinRarity as Rarity)
          : undefined;
      const themeFilter =
        typeof p.themeFilter === "string" && VALID_THEMES.has(p.themeFilter as ShelfThemeId)
          ? (p.themeFilter as ShelfThemeId)
          : undefined;
      cleanTray.push({
        uid: sanitizeDisplayText(p.uid, 48) || `pack-${cleanTray.length}-${nowMs}`,
        kind: kind as TrayPack["kind"],
        title: sanitizeDisplayText(p.title, 32) || "主题卡包",
        subtitle: sanitizeDisplayText(p.subtitle, 48),
        cardCount: clampInt(p.cardCount, 3, 1, 10),
        guaranteeMinRarity: minR,
        themeFilter,
        createdAt: clampInt(p.createdAt, nowMs, 0, 4_102_444_800_000),
      });
    }
  }

  const cleanShelfSlots = Array.isArray(parsed.shelfClaimedSlots)
    ? parsed.shelfClaimedSlots
        .filter((x): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 12)
        .slice(0, 12)
    : [];

  // 第 3 部分新增字段清洗（无缝兼容 v1 / v2 旧存档）
  const cleanFirstObtained: Record<string, number> = {};
  if (isPlainRecord(parsed.firstObtainedAt)) {
    for (const [k, v] of Object.entries(parsed.firstObtainedAt)) {
      if (
        typeof k === "string" &&
        k.length > 0 &&
        k.length <= 64 &&
        typeof v === "number" &&
        Number.isFinite(v) &&
        v > 0
      ) {
        cleanFirstObtained[k] = Math.min(4_102_444_800_000, Math.floor(v));
      }
    }
  }
  // 从旧存档 history 中回填缺失的首次抽到时间
  for (let i = cleanHistory.length - 1; i >= 0; i--) {
    const h = cleanHistory[i];
    if (cleanOwned[h.id] && !cleanFirstObtained[h.id]) {
      cleanFirstObtained[h.id] = h.at;
    }
  }

  const cleanGifted: Record<string, boolean> = {};
  if (isPlainRecord(parsed.giftedCards)) {
    for (const [k, v] of Object.entries(parsed.giftedCards)) {
      if (typeof k === "string" && k.length > 0 && k.length <= 64 && v === true) {
        cleanGifted[k] = true;
      }
    }
  }

  const cleanTrophies: Record<string, number> = {};
  if (isPlainRecord(parsed.trophiesUnlocked)) {
    for (const [k, v] of Object.entries(parsed.trophiesUnlocked)) {
      if (
        typeof k === "string" &&
        k.length > 0 &&
        k.length <= 48 &&
        typeof v === "number" &&
        Number.isFinite(v) &&
        v > 0
      ) {
        cleanTrophies[k] = Math.min(4_102_444_800_000, Math.floor(v));
      }
    }
  }

  const cleanCounters: Record<string, number> = {};
  if (isPlainRecord(parsed.trophyCounters)) {
    for (const [k, v] of Object.entries(parsed.trophyCounters)) {
      if (
        typeof k === "string" &&
        k.length > 0 &&
        k.length <= 48 &&
        typeof v === "number" &&
        Number.isFinite(v) &&
        v >= 0
      ) {
        cleanCounters[k] = Math.min(100_000_000, Math.floor(v));
      }
    }
  }

  const cleanGiftClaimLog = Array.isArray(parsed.giftClaimLog)
    ? parsed.giftClaimLog
        .filter((x): x is number => typeof x === "number" && Number.isFinite(x) && x > 0)
        .slice(-30)
    : [];

  const save: ValidatedGachaSave = {
    version: 2,
    anonId: typeof parsed.anonId === "string" ? sanitizeDisplayText(parsed.anonId, 64) : "",
    points: Math.floor(points),
    totalDraws: safeDraws,
    owned: cleanOwned,
    favorites: cleanFav,
    binderUnlocked: cleanUnlocked,
    binderSlots: cleanSlots,
    history: cleanHistory,
    level: rawLevel,
    exp: rawExp,
    basicPacks: clampInt(parsed.basicPacks, defaultPacks, 0, 999),
    lastPackRegenAt: clampInt(parsed.lastPackRegenAt, nowMs, 0, 4_102_444_800_000),
    packTray: cleanTray,
    chests: clampInt(parsed.chests, 0, 0, 999),
    pitySinceSsr: clampInt(parsed.pitySinceSsr, 0, 0, GACHA_CONFIG.SSR_HARD_PITY_DRAWS),
    hasSrPlusInFirst30:
      typeof parsed.hasSrPlusInFirst30 === "boolean"
        ? parsed.hasSrPlusInFirst30
        : safeDraws >= GACHA_CONFIG.NEWBIE_SR_PITY_DRAWS,
    shelfClaimedWindow: clampInt(parsed.shelfClaimedWindow, -1, -1, 100_000_000),
    shelfClaimedSlots: cleanShelfSlots,
    lastBasicBundleAt: clampInt(parsed.lastBasicBundleAt, 0, 0, 4_102_444_800_000),
    loginStreak: clampInt(parsed.loginStreak, 0, 0, 3650),
    lastLoginDay: typeof parsed.lastLoginDay === "string" ? parsed.lastLoginDay.slice(0, 10) : "",
    lastDailyChestDay:
      typeof parsed.lastDailyChestDay === "string" ? parsed.lastDailyChestDay.slice(0, 10) : "",
    streakRewardClaimedDay:
      typeof parsed.streakRewardClaimedDay === "string"
        ? parsed.streakRewardClaimedDay.slice(0, 10)
        : "",
    nextMilestoneLevel: clampInt(
      parsed.nextMilestoneLevel,
      GACHA_CONFIG.MILESTONE_STEP,
      GACHA_CONFIG.MILESTONE_STEP,
      GACHA_CONFIG.MAX_LEVEL + 10
    ),
    updatedAt: clampInt(parsed.updatedAt, nowMs, 0, 4_102_444_800_000),
    firstObtainedAt: cleanFirstObtained,
    giftedCards: cleanGifted,
    trophiesUnlocked: cleanTrophies,
    trophyCounters: cleanCounters,
    giftClaimLog: cleanGiftClaimLog,
    pvpRating: clampInt(parsed.pvpRating, 1000, 100, 9999),
    pvpWins: clampInt(parsed.pvpWins, 0, 0, 999_999),
    pvpLosses: clampInt(parsed.pvpLosses, 0, 0, 999_999),
    pvpDeckIds: Array.isArray(parsed.pvpDeckIds)
      ? parsed.pvpDeckIds
          .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 64)
          .slice(0, 3)
      : [],
    pvpProtocols: Array.isArray(parsed.pvpProtocols)
      ? parsed.pvpProtocols
          .filter((x): x is string => typeof x === "string" && x.length > 0 && x.length <= 32)
          .slice(0, 2)
      : ["first_strike", "star_barrier"],
  };

  return {
    ok: true,
    save,
    preview: {
      points: save.points,
      totalDraws: save.totalDraws,
      ownedCount: Object.keys(save.owned).length,
      level: save.level,
    },
  };
}

/** 零依赖严格 Schema 校验继承码（防篡改、防超大字符串、防白屏） */
export function parseAndValidateImportCode(rawInput: string): ImportValidationResult {
  const trimmed = rawInput.trim();
  if (!trimmed) return { ok: false, error: "请先粘贴存档继承码" };
  if (trimmed.length > MAX_IMPORT_CODE_LEN) {
    return { ok: false, error: "继承码长度超出安全上限，已拒绝解析" };
  }

  let parsed: unknown;
  try {
    const jsonStr = decodeURIComponent(escape(atob(trimmed)));
    parsed = JSON.parse(jsonStr);
  } catch {
    return { ok: false, error: "继承码格式损坏或不是有效的 Base64 存档" };
  }

  return validateSaveObject(parsed);
}

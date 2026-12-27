"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Award,
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Gift,
  Heart,
  History,
  ImageDown,
  Lock,
  Package,
  RotateCcw,
  Search,
  ShieldAlert,
  ShoppingBag,
  Sparkles,
  Swords,
  Target,
  Upload,
  X,
} from "lucide-react";
import TopNav from "@/components/TopNav";
import TcgCard from "@/components/TcgCard";
import CardDetailModal from "@/components/CardDetailModal";
import GiftPanel from "@/components/GiftPanel";
import TrophyPanel from "@/components/TrophyPanel";
import { PvpArenaPanel } from "@/components/PvpArenaPanel";
import GachaBinder from "@/components/GachaBinder";
import GachaShopPanel from "@/components/GachaShopPanel";
import PackOpeningStage, { type RitualRevealItem } from "@/components/PackOpeningStage";
import TurnstileWidget from "@/components/TurnstileWidget";
import { useLocale } from "@/components/LocaleProvider";
import { playPackChargeSfx, playPingSfx } from "@/lib/gachaSfx";
import { GACHA_CONFIG, RARITY_ORDER, type Rarity } from "@/lib/gachaConfig";
import { type RitualPhase, sortCardsForReveal } from "@/lib/gachaRitual";
import {
  applyExpGain,
  computeRegenPacks,
  diffDaysCN,
  expNeededForNextLevel,
  filterPoolByTheme,
  formatMmSs,
  generateShelfOffers,
  getDayKeyCN,
  getOddsForLevel,
  getShelfResetRemainingSec,
  getShelfWindowIndex,
  type OddsTable,
  pickRarityWithFloor,
  rarityRankIndex,
  type ShelfPackOffer,
  type TrayPack,
} from "@/lib/gachaEconomy";
import {
  fetchServerTimeOffsetMs,
  getOrCreateAnonId,
  loadSaveFromCloud,
  syncSaveToCloud,
} from "@/lib/gachaCloud";
import {
  HAS_SUPABASE_CONFIG,
  SUPABASE_ANON_KEY,
  SUPABASE_URL,
  TURNSTILE_SITE_KEY,
} from "@/lib/supabaseEnv";
import {
  backupCurrentSave,
  createEmptyGachaSave,
  FACE_FALLBACK_URL,
  formatTime24h,
  HISTORY_LIMIT,
  type ImportValidationResult,
  parseAndValidateImportCode,
  readBackupSave,
  safeWriteLocalStorage,
  sanitizeDisplayText,
  sanitizeFaceUrl,
  type ValidatedGachaSave,
  validateSaveObject,
} from "@/lib/gachaSafety";
import { fmtFans, type PoolPayload, RARITY_META, type VupCard } from "@/lib/gachaTypes";
import { buildPoolAnalyticsIndex, getCardAnalytics } from "@/lib/gachaStats";
import { computeLuckIndex } from "@/lib/gachaLuck";
import { evaluateTrophies, getTimeSlotBit } from "@/lib/gachaTrophies";
import { extractGiftCodeFromText, reportCardDrawsToCloud } from "@/lib/gachaGift";
import { renderDrawSummaryPng, triggerCanvasDownload } from "@/lib/gachaCanvas";

type GachaSave = ValidatedGachaSave;
type DrawnResult = RitualRevealItem<VupCard>;

const SAVE_KEY = "milky_bv_gacha_save_v1";
const TEN_PULL_COST = GACHA_CONFIG.TEN_PULL_COST;
const NOMINATE_COST = GACHA_CONFIG.NOMINATE_COST;
const REQUEST_VUP_COST = GACHA_CONFIG.REQUEST_VUP_COST;

function emptySave(): GachaSave {
  return createEmptyGachaSave(Date.now(), "");
}

function pickStarterLowRarityCard(pool: VupCard[]): VupCard | null {
  if (pool.length === 0) return null;
  const lowPool = pool.filter((c) => c.rarity === "N" || c.rarity === "R");
  const list = lowPool.length > 0 ? lowPool : pool;
  const withFunnySign = list.find((c) => (c.sign || "").length >= 6);
  return withFunnySign || list[0] || null;
}

function getUnlockedNotices(oldLv: number, newLv: number): string[] {
  const notes: string[] = [];
  if (oldLv < 2 && newLv >= 2) notes.push("🔓 解锁「限时商店」与「宝箱」");
  if (oldLv < 3 && newLv >= 3) notes.push("🔓 解锁「礼物」与「实体卡册」");
  if (oldLv < 5 && newLv >= 5) notes.push("🔓 解锁「天井指名」");
  if (oldLv < 10 && newLv >= 10) notes.push("🔓 解锁「Lv.10 黄金包里程碑」");
  return notes;
}

export default function BvGachaClient() {
  const { locale } = useLocale();
  const isJa = locale === "ja";

  const [pool, setPool] = useState<VupCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<"milky_up" | "standard">("milky_up");
  const [tab, setTab] = useState<"draw" | "pvp" | "shop" | "gift" | "trophies" | "binder" | "dex" | "search" | "history">("draw");
  const [save, setSave] = useState<GachaSave>(emptySave);
  const [results, setResults] = useState<DrawnResult[]>([]);
  const [ritualPhase, setRitualPhase] = useState<RitualPhase>("idle");
  const [revealIndex, setRevealIndex] = useState(0);
  const [packRarity, setPackRarity] = useState<Rarity>("SR");
  const [pendingResults, setPendingResults] = useState<DrawnResult[]>([]);
  const [singleShared, setSingleShared] = useState(false);
  const [modalCard, setModalCard] = useState<{ card: VupCard; isNew?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  useEffect(() => { try { setMuted(localStorage.getItem("milky_gacha_muted") === "1"); } catch {} }, []);
  const toggleMute = () => setMuted((m) => { const n = !m; try { localStorage.setItem("milky_gacha_muted", n ? "1" : "0"); } catch {} if (!n) playPingSfx(); return n; });
  const [searchQ, setSearchQ] = useState("");
  const [dexFilter, setDexFilter] = useState<Rarity | "ALL" | "FAV">("ALL");
  const [dexSort, setDexSort] = useState<"rarity" | "fans" | "guard" | "pool_order" | "first_obtained">("rarity");
  const [trophyToast, setTrophyToast] = useState<string | null>(null);
  const [closestTrophyIdx, setClosestTrophyIdx] = useState(0);
  const [giftPreselectCardId, setGiftPreselectCardId] = useState<string | null>(null);
  const [urlGiftCode, setUrlGiftCode] = useState<string | null>(null);
  const [savingSummaryPng, setSavingSummaryPng] = useState(false);
  const [transferMsg, setTransferMsg] = useState("");
  const [importCode, setImportCode] = useState("");
  const [reqInput, setReqInput] = useState("");
  const [reqLoading, setReqLoading] = useState(false);
  const [reqMsg, setReqMsg] = useState("");
  const [sbOnline, setSbOnline] = useState<boolean>(HAS_SUPABASE_CONFIG);
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileReset, setTurnstileReset] = useState(0);
  const [storageQuotaWarn, setStorageQuotaWarn] = useState(false);
  const [importPreview, setImportPreview] = useState<ImportValidationResult | null>(null);
  const [hasBackup, setHasBackup] = useState(false);
  const [removalModal, setRemovalModal] = useState(false);
  const [dexPage, setDexPage] = useState(1);
  const [histPage, setHistPage] = useState(1);
  const DEX_PAGE_SIZE = 30;
  const HIST_PAGE_SIZE = 25;

  // 第 1 部分经济与留存状态
  const [serverOffsetMs, setServerOffsetMs] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [cloudSyncStatus, setCloudSyncStatus] = useState<"idle" | "syncing" | "synced" | "local">("idle");
  const [loadedTrayPackUid, setLoadedTrayPackUid] = useState<string | null>(null);
  const [levelUpNotice, setLevelUpNotice] = useState<{
    oldLevel: number;
    newLevel: number;
    oldOdds: OddsTable;
    newOdds: OddsTable;
    chestsEarned: number;
    unlocks: string[];
  } | null>(null);
  const [dailyGiftModal, setDailyGiftModal] = useState<{
    dayKey: string;
    streak: number;
    chestsAdded: number;
    basicPacksAdded: number;
    bonusPackTitle?: string;
  } | null>(null);
  const [lastChestLoot, setLastChestLoot] = useState<{
    title: string;
    packs: TrayPack[];
    bonusBasic: number;
  } | null>(null);
  const [nominateConfirmCard, setNominateConfirmCard] = useState<VupCard | null>(null);
  const [sealDragX, setSealDragX] = useState(0);
  const sealDragRef = useRef<{ active: boolean; startX: number }>({ active: false, startX: 0 });
  const cloudSyncTimerRef = useRef<number | null>(null);
  const saveLoadedRef = useRef(false);

  const handleRequestVup = async () => {
    const q = reqInput.trim();
    if (!q || reqLoading) return;
    if (!sbOnline || !HAS_SUPABASE_CONFIG) {
      setReqMsg("⚠️ 云端收录服务暂不可用（离线静态模式），请稍后再试");
      return;
    }
    if (!TURNSTILE_SITE_KEY) {
      setReqMsg("⚠️ 尚未配置 Cloudflare Turnstile 密钥，收录功能暂未启用");
      return;
    }
    if (!turnstileToken) {
      setReqMsg("⚠️ 请先完成下方 Cloudflare 人机验证");
      return;
    }
    if (save.points < REQUEST_VUP_COST) {
      setReqMsg(`❌ 积分不足，收录新 VUP 需要 ${REQUEST_VUP_COST} pt（还差 ${REQUEST_VUP_COST - save.points} pt）`);
      return;
    }
    const uidMatch = q.match(/space\.bilibili\.com\/(\d+)/i)?.at(1) || (/^\d{1,16}$/.test(q) ? q : "");
    const localHit = pool.find(
      (x) => (uidMatch && x.uid === uidMatch) || x.name.toLowerCase() === q.toLowerCase()
    );
    if (localHit) {
      setReqMsg(`ℹ️ [${localHit.rarity}] ${localHit.name} 已在卡池中，未扣除积分！`);
      setModalCard({ card: localHit });
      return;
    }
    setReqLoading(true);
    setReqMsg("⏳ 正在校验人机验证并向 B 站抓取数据...");
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/add-vup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q, turnstileToken }),
        signal: AbortSignal.timeout(12000),
      });
      const d = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        pending?: boolean;
        alreadyExists?: boolean;
        message?: string;
        card?: VupCard;
      };
      setTurnstileReset((n) => n + 1);

      if (!res.ok || !d?.ok || !d?.card) {
        setReqMsg("❌ " + (d?.error || "抓取失败，未扣除积分"));
        return;
      }

      const nc: VupCard = {
        ...d.card,
        name: sanitizeDisplayText(d.card.name, 30),
        face: sanitizeFaceUrl(d.card.face),
        sign: sanitizeDisplayText(d.card.sign, 80),
      };
      const dup = pool.find((x) => x.uid === nc.uid || x.id === nc.id);
      if (dup) {
        setReqMsg(`ℹ️ [${dup.rarity}] ${dup.name} 已在卡池中，未扣除积分！`);
        setModalCard({ card: dup });
        return;
      }

      if (d.pending || d.alreadyExists) {
        setReqInput("");
        setReqMsg(
          `✅ ${d.message || "已提交至管理员审核队列！审核通过后将自动加入全站卡池（当前仅供预览，未扣除积分）。"}`
        );
        setModalCard({ card: nc });
      }
    } catch {
      setTurnstileReset((n) => n + 1);
      setReqMsg("❌ 网络异常或超时，未扣除积分，请稍后再试");
    } finally {
      setReqLoading(false);
    }
  };
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const packTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const prefix =
      typeof window !== "undefined" && window.location.pathname.startsWith("/milky_web")
        ? "/milky_web"
        : "";
    fetch(`${prefix}/data/bv-gacha-pool.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PoolPayload | null) => {
        const rawCards: VupCard[] = d?.cards && Array.isArray(d.cards) ? d.cards : [];
        const baseCards: VupCard[] = rawCards.map((c) => ({
          ...c,
          name: sanitizeDisplayText(c.name, 30) || `VUP-${c.uid}`,
          face: sanitizeFaceUrl(c.face),
          sign: sanitizeDisplayText(c.sign, 80),
        }));

        if (HAS_SUPABASE_CONFIG) {
          const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
          const qUrl =
            `${SUPABASE_URL}/rest/v1/custom_vups` +
            `?select=uid,name,face,fans,room,guard,sign,rarity` +
            `&status=eq.approved` +
            `&created_at=gte.${encodeURIComponent(since24h)}` +
            `&order=created_at.desc&limit=100`;

          fetch(qUrl, {
            headers: { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${SUPABASE_ANON_KEY}` },
            signal: AbortSignal.timeout(6000),
          })
            .then(async (r) => {
              if (!r.ok) throw new Error(`HTTP ${r.status}`);
              const rows = (await r.json()) as Array<Record<string, unknown>>;
              const map = new Map(baseCards.map((x) => [x.id, x]));
              if (Array.isArray(rows)) {
                for (const r of rows) {
                  if (!r?.uid || !r?.name) continue;
                  const id = `vup-${r.uid}`;
                  if (!map.has(id)) {
                    map.set(id, {
                      id,
                      uid: String(r.uid),
                      name: sanitizeDisplayText(r.name, 30),
                      face: sanitizeFaceUrl(r.face),
                      fans: Number(r.fans || 0),
                      room: Number(r.room || 0),
                      guard: Number(r.guard || 0),
                      sign: sanitizeDisplayText(r.sign, 80),
                      rarity: (r.rarity || "N") as Rarity,
                    });
                  }
                }
              }
              setSbOnline(true);
              setPool([...map.values()]);
            })
            .catch(() => {
              setSbOnline(false);
              setPool(baseCards);
            });
        } else {
          setSbOnline(false);
          setPool(baseCards);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    try {
      const sp = new URLSearchParams(window.location.search);
      const g = sp.get("gift");
      if (g) {
        const extracted = extractGiftCodeFromText(g);
        if (extracted) setUrlGiftCode(extracted);
      }
    } catch {}

    const anonId = getOrCreateAnonId();
    let localInitial = createEmptyGachaSave(Date.now(), anonId);

    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        const checked = validateSaveObject(parsed);
        if (checked.ok && checked.save) {
          localInitial = { ...checked.save, anonId: checked.save.anonId || anonId };
        }
      }
      setHasBackup(Boolean(readBackupSave()));
    } catch {}

    setSave(localInitial);
    saveLoadedRef.current = true;

    // 并行校准服务器时间 + 检查云端匿名存档（离线时静默降级本地）
    Promise.all([
      fetchServerTimeOffsetMs(),
      anonId ? loadSaveFromCloud(anonId) : Promise.resolve(null),
    ])
      .then(([timeRes, cloudRaw]) => {
        const offset = timeRes.offsetMs;
        setServerOffsetMs(offset);
        const calibratedNow = Date.now() + offset;
        setNowMs(calibratedNow);

        let base = localInitial;
        if (cloudRaw) {
          const cloudChecked = validateSaveObject(cloudRaw);
          if (
            cloudChecked.ok &&
            cloudChecked.save &&
            (cloudChecked.save.totalDraws > base.totalDraws ||
              (cloudChecked.save.totalDraws === base.totalDraws &&
                cloudChecked.save.updatedAt > base.updatedAt))
          ) {
            base = { ...cloudChecked.save, anonId };
            setCloudSyncStatus("synced");
          }
        }

        // 计算离线自然恢复卡包 + 货架窗口
        const regen = computeRegenPacks(base.basicPacks, base.lastPackRegenAt, calibratedNow);
        const curWindow = getShelfWindowIndex(calibratedNow);
        let nextSave: GachaSave = {
          ...base,
          basicPacks: regen.basicPacks,
          lastPackRegenAt: regen.lastRegenAt,
          shelfClaimedSlots: base.shelfClaimedWindow === curWindow ? base.shelfClaimedSlots : [],
          shelfClaimedWindow: curWindow,
        };

        // 每日首次登录奖励（非新手首屏时触发：+1 宝箱 +3 基础包 + 连登奖励）
        const todayKey = getDayKeyCN(calibratedNow);
        if (nextSave.totalDraws >= 1 && nextSave.lastDailyChestDay !== todayKey) {
          const dayDiff = diffDaysCN(nextSave.lastLoginDay, todayKey);
          const nextStreak =
            nextSave.lastLoginDay === todayKey
              ? Math.max(1, nextSave.loginStreak)
              : dayDiff === 1
                ? nextSave.loginStreak + 1
                : 1;

          let bonusChests = 1;
          let bonusBasic = GACHA_CONFIG.DAILY_CHEST_BONUS_PACKS;
          const extraTray: TrayPack[] = [];
          let bonusTitle: string | undefined;

          if (nextStreak === 2) {
            bonusBasic += 2;
            bonusTitle = "连登 2 日额外 +2 基础包";
          } else if (nextStreak === 3) {
            bonusChests += 1;
            extraTray.push({
              uid: `streak3-${calibratedNow}`,
              kind: "theme",
              title: "连登 3 日精选主题包",
              subtitle: "连续登录第 3 天特赠 3 连包",
              cardCount: 3,
              themeFilter: "milky_galaxy",
              createdAt: calibratedNow,
            });
            bonusTitle = "连登 3 日额外 +1 主题包 +1 宝箱";
          } else if (nextStreak > 0 && nextStreak % 7 === 0) {
            bonusChests += 1;
            extraTray.push({
              uid: `streak7-${calibratedNow}`,
              kind: "sr_plus",
              title: "7日连登·保底SR+豪华包",
              subtitle: "连续登录第 7 天必出 SR+！",
              cardCount: 3,
              guaranteeMinRarity: "SR",
              createdAt: calibratedNow,
            });
            bonusTitle = "连登 7 日额外赠送「保底 SR+ 豪华包」";
          }

          nextSave = {
            ...nextSave,
            chests: nextSave.chests + bonusChests,
            basicPacks: nextSave.basicPacks + bonusBasic,
            packTray: [...extraTray, ...nextSave.packTray],
            loginStreak: nextStreak,
            lastLoginDay: todayKey,
            lastDailyChestDay: todayKey,
            streakRewardClaimedDay: todayKey,
          };

          setDailyGiftModal({
            dayKey: todayKey,
            streak: nextStreak,
            chestsAdded: bonusChests,
            basicPacksAdded: bonusBasic,
            bonusPackTitle: bonusTitle,
          });
        } else if (!nextSave.lastLoginDay) {
          nextSave = {
            ...nextSave,
            loginStreak: Math.max(1, nextSave.loginStreak),
            lastLoginDay: todayKey,
          };
        }

        setSave(nextSave);
        safeWriteLocalStorage(SAVE_KEY, JSON.stringify(nextSave));
      })
      .catch(() => {});
  }, []);

  // 每秒驱动倒计时 + 自动自然恢复卡包
  useEffect(() => {
    const id = window.setInterval(() => {
      const calibrated = Date.now() + serverOffsetMs;
      setNowMs(calibrated);
      setSave((cur) => {
        if (!saveLoadedRef.current) return cur;
        const regen = computeRegenPacks(cur.basicPacks, cur.lastPackRegenAt, calibrated);
        const curWin = getShelfWindowIndex(calibrated);
        const winChanged = cur.shelfClaimedWindow !== curWin;
        if (
          regen.basicPacks === cur.basicPacks &&
          regen.lastRegenAt === cur.lastPackRegenAt &&
          !winChanged
        ) {
          return cur;
        }
        const updated: GachaSave = {
          ...cur,
          basicPacks: regen.basicPacks,
          lastPackRegenAt: regen.lastRegenAt,
          shelfClaimedWindow: curWin,
          shelfClaimedSlots: winChanged ? [] : cur.shelfClaimedSlots,
        };
        safeWriteLocalStorage(SAVE_KEY, JSON.stringify(updated));
        return updated;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [serverOffsetMs]);

  const persistSave = useCallback(
    (next: GachaSave) => {
      const calibrated = Date.now() + serverOffsetMs;
      const trimmed: GachaSave = {
        ...next,
        version: 2,
        history: next.history.slice(0, HISTORY_LIMIT),
        updatedAt: calibrated,
      };
      setSave(trimmed);
      const res = safeWriteLocalStorage(SAVE_KEY, JSON.stringify(trimmed));
      setStorageQuotaWarn(!res.ok);

      if (trimmed.anonId && HAS_SUPABASE_CONFIG) {
        setCloudSyncStatus("syncing");
        if (cloudSyncTimerRef.current) window.clearTimeout(cloudSyncTimerRef.current);
        cloudSyncTimerRef.current = window.setTimeout(() => {
          syncSaveToCloud(trimmed.anonId, trimmed)
            .then((ok) => setCloudSyncStatus(ok ? "synced" : "local"))
            .catch(() => setCloudSyncStatus("local"));
        }, 1200);
      } else {
        setCloudSyncStatus("local");
      }
    },
    [serverOffsetMs]
  );

  const byRarity = useMemo(() => {
    const map: Record<Rarity, VupCard[]> = { SP: [], LR: [], UR: [], SSR: [], SR: [], R: [], N: [] };
    for (const c of pool) if (map[c.rarity]) map[c.rarity].push(c);
    return map;
  }, [pool]);

  const cardById = useMemo(() => {
    const m = new Map<string, { card: VupCard; no: number }>();
    pool.forEach((c, i) => m.set(c.id, { card: c, no: i + 1 }));
    return m;
  }, [pool]);

  const poolAnalytics = useMemo(() => buildPoolAnalyticsIndex(pool), [pool]);

  const trophyEval = useMemo(
    () => evaluateTrophies(save, pool, nowMs),
    [save, pool, nowMs]
  );

  // 首页“离你最近的奖杯”轮播
  useEffect(() => {
    if (trophyEval.closestLocked.length <= 1) return;
    const id = window.setInterval(() => {
      setClosestTrophyIdx((i) => (i + 1) % trophyEval.closestLocked.length);
    }, 6000);
    return () => window.clearInterval(id);
  }, [trophyEval.closestLocked.length]);

  /** 统一持久化并自动检测新解锁奖杯（发放奖杯经验与升级提醒 + 横幅通知） */
  const persistWithTrophyCheck = useCallback(
    (candidate: GachaSave, counterPatch?: Record<string, number>) => {
      const calibrated = Date.now() + serverOffsetMs;
      let mergedCounters = candidate.trophyCounters || {};
      if (counterPatch) {
        mergedCounters = { ...mergedCounters };
        for (const [k, v] of Object.entries(counterPatch)) {
          if (k === "timeSlotsBitmask") {
            mergedCounters[k] = (mergedCounters[k] || 0) | v;
          } else if (k.startsWith("best") || k.startsWith("max")) {
            mergedCounters[k] = Math.max(mergedCounters[k] || 0, v);
          } else {
            mergedCounters[k] = (mergedCounters[k] || 0) + v;
          }
        }
      }

      let nextSave: GachaSave = {
        ...candidate,
        trophyCounters: mergedCounters,
      };

      if (pool.length > 0) {
        const evalRes = evaluateTrophies(nextSave, pool, calibrated);
        if (evalRes.newlyUnlocked.length > 0) {
          const oldLv = nextSave.level;
          const expRes = applyExpGain(oldLv, nextSave.exp, evalRes.totalExpReward);
          if (expRes.levelsGained > 0) {
            setLevelUpNotice({
              oldLevel: oldLv,
              newLevel: expRes.level,
              oldOdds: getOddsForLevel(oldLv, banner),
              newOdds: getOddsForLevel(expRes.level, banner),
              chestsEarned: expRes.levelsGained,
              unlocks: getUnlockedNotices(oldLv, expRes.level),
            });
          }
          nextSave = {
            ...nextSave,
            level: expRes.level,
            exp: expRes.exp,
            chests: nextSave.chests + expRes.levelsGained,
            trophiesUnlocked: evalRes.nextUnlockedMap,
          };
          const firstT = evalRes.newlyUnlocked[0];
          const extra =
            evalRes.newlyUnlocked.length > 1
              ? ` 等 ${evalRes.newlyUnlocked.length} 项`
              : "";
          setTrophyToast(
            `解锁奖杯「${firstT.title}」${extra} (+${evalRes.totalExpReward} EXP)`
          );
          window.setTimeout(() => setTrophyToast(null), 5000);
        }
      }

      persistSave(nextSave);
    },
    [banner, persistSave, pool, serverOffsetMs]
  );

  const fireCelebration = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#fb923c", "#f472b6", "#facc15", "#38bdf8", "#c084fc"];
    const parts = Array.from({ length: 100 }, (_, i) => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 180,
      y: canvas.height * 0.4,
      vx: (Math.random() - 0.5) * 15,
      vy: -7 - Math.random() * 9,
      size: 5 + Math.random() * 6,
      color: colors.at(i % colors.length) || "#fb923c",
      life: 1,
    }));
    const tick = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      let alive = false;
      for (const p of parts) {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.25;
        p.life -= 0.014;
        if (p.life > 0) {
          alive = true;
          ctx.globalAlpha = p.life;
          ctx.fillStyle = p.color;
          ctx.fillRect(p.x, p.y, p.size, p.size * 0.65);
        }
      }
      if (alive) requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, canvas.width, canvas.height);
    };
    requestAnimationFrame(tick);
  }, []);

  const currentOdds = useMemo(
    () => getOddsForLevel(save.level, banner),
    [save.level, banner]
  );

  const rollFromPool = useCallback(
    (
      sourcePool: VupCard[],
      odds: OddsTable,
      minRarity?: Rarity
    ): VupCard | null => {
      const candidates = sourcePool.length > 0 ? sourcePool : pool;
      if (candidates.length === 0) return null;
      const pickedRarity = pickRarityWithFloor(odds, minRarity);

      if (banner === "milky_up" && Math.random() < GACHA_CONFIG.MILKY_UP_TARGET_RATE) {
        const milkyNormal = cardById.get("vup-410741448")?.card;
        if (milkyNormal && milkyNormal.rarity === pickedRarity && candidates.some((c) => c.id === milkyNormal.id)) {
          return milkyNormal;
        }
      }

      const matching = candidates.filter((c) => c.rarity === pickedRarity);
      if (matching.length > 0) {
        return matching.at(Math.floor(Math.random() * matching.length)) || candidates[0] || null;
      }
      const fallback = byRarity[pickedRarity];
      if (fallback.length > 0) {
        return fallback.at(Math.floor(Math.random() * fallback.length)) || pool[0] || null;
      }
      return candidates.at(Math.floor(Math.random() * candidates.length)) || null;
    },
    [banner, byRarity, cardById, pool]
  );

  // 抽卡演出期间自动隐藏右下角吉祥物，结束或离开页面时恢复
  useEffect(() => {
    const active = ritualPhase === "tearing" || ritualPhase === "revealing";
    window.dispatchEvent(new CustomEvent("milky:mascot-hide", { detail: { hidden: active } }));
    return () => {
      window.dispatchEvent(new CustomEvent("milky:mascot-hide", { detail: { hidden: false } }));
    };
  }, [ritualPhase]);

  const completeRitualToSummary = useCallback(
    (drawn: DrawnResult[]) => {
      if (packTimerRef.current) window.clearTimeout(packTimerRef.current);
      setResults(drawn);
      setRitualPhase("summary");
      if (drawn.some((d) => ["SP", "LR", "UR"].includes(d.card.rarity))) {
        fireCelebration();
      }
    },
    [fireCelebration]
  );

  const startPackRitual = useCallback((rawDrawn: DrawnResult[]) => {
    const ordered = sortCardsForReveal(rawDrawn);
    const bestRarity = ordered.reduce<Rarity>(
      (best, cur) =>
        rarityRankIndex(cur.card.rarity) < rarityRankIndex(best) ? cur.card.rarity : best,
      "N"
    );
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (packTimerRef.current) window.clearTimeout(packTimerRef.current);
    setPendingResults(ordered);
    setRevealIndex(0);
    setPackRarity(bestRarity);
    setRitualPhase("tearing");
    playPackChargeSfx(bestRarity, muted);
    packTimerRef.current = window.setTimeout(() => {
      setRitualPhase("revealing");
    }, reduced ? 140 : 480);
  }, [muted]);

  const handleShareSingleCard = useCallback((card: VupCard) => {
    const text = `🎴 我在 Milky 站 B站VUP抽卡机抽到了 [${card.rarity}] ${sanitizeDisplayText(card.name, 30)}（${fmtFans(card.fans, false)}粉 · UID:${card.uid}）！\n👉 来试试能不能抽到你的推：https://milkyvtuber.space/gacha`;
    navigator.clipboard?.writeText(text).then(() => {
      setSingleShared(true);
      window.setTimeout(() => setSingleShared(false), 2000);
    }).catch(() => {});
  }, []);

  /** 执行一批抽卡结算：新手第1卡/30抽SR+保底/80抽SSR保底、仅重复卡分解积分、经验升级与开宝箱计数 */
  const executePackDraw = (opts: {
    count: number;
    pointCost: number;
    consumeBasicPacks: number;
    consumeTrayPackUid?: string;
    guaranteeLastMinRarity?: Rarity;
    sourcePool?: VupCard[];
  }) => {
    if (pool.length === 0 || ritualPhase === "tearing" || ritualPhase === "revealing") return;
    if (opts.pointCost > 0 && save.points < opts.pointCost) return;
    if (opts.consumeBasicPacks > 0 && save.basicPacks < opts.consumeBasicPacks) return;

    const calibratedNow = Date.now() + serverOffsetMs;
    const nextOwned = { ...save.owned };
    const nextFirstObtained = { ...(save.firstObtainedAt || {}) };
    const drawn: DrawnResult[] = [];
    let earnedPt = 0;
    let earnedExp = 0;
    let curDraws = save.totalDraws;
    let curPitySsr = save.pitySinceSsr;
    let curHasSr30 = save.hasSrPlusInFirst30;
    const subPool = opts.sourcePool && opts.sourcePool.length > 0 ? opts.sourcePool : pool;

    for (let i = 0; i < opts.count; i++) {
      let card: VupCard | null = null;
      const nextDrawIndex = curDraws + 1;

      if (curDraws === 0 && !opts.guaranteeLastMinRarity) {
        // 新手保护：全账号第 1 张固定趣味低稀卡
        card = pickStarterLowRarityCard(pool);
      } else {
        let minRarity: Rarity | undefined =
          i === opts.count - 1 ? opts.guaranteeLastMinRarity : undefined;

        // 80 抽 SSR 硬保底
        if (curPitySsr + 1 >= GACHA_CONFIG.SSR_HARD_PITY_DRAWS) {
          if (!minRarity || rarityRankIndex("SSR") < rarityRankIndex(minRarity)) {
            minRarity = "SSR";
          }
        } else if (!curHasSr30 && nextDrawIndex >= GACHA_CONFIG.NEWBIE_SR_PITY_DRAWS) {
          // 前 30 抽必出 SR+
          if (!minRarity || rarityRankIndex("SR") < rarityRankIndex(minRarity)) {
            minRarity = "SR";
          }
        }

        card = rollFromPool(subPool, currentOdds, minRarity);
      }

      if (!card) continue;
      const isNew = !nextOwned[card.id];
      const ownedAfter = (nextOwned[card.id] || 0) + 1;
      nextOwned[card.id] = ownedAfter;
      if (isNew && !nextFirstObtained[card.id]) {
        nextFirstObtained[card.id] = calibratedNow;
      }

      // 仅重复卡分解得积分，新卡只得经验
      const ptGained = isNew ? 0 : GACHA_CONFIG.DUP_DISMANTLE_POINTS[card.rarity];
      const expGained = GACHA_CONFIG.EXP_BY_RARITY[card.rarity];
      earnedPt += ptGained;
      earnedExp += expGained;

      curDraws += 1;
      if (rarityRankIndex(card.rarity) <= rarityRankIndex("SR")) {
        curHasSr30 = true;
      }
      if (rarityRankIndex(card.rarity) <= rarityRankIndex("SSR")) {
        curPitySsr = 0;
      } else {
        curPitySsr += 1;
      }

      drawn.push({ card, isNew, ptGained, expGained, ownedAfter });
    }

    if (drawn.length === 0) return;

    const oldLevel = save.level;
    const oldOdds = getOddsForLevel(oldLevel, banner);
    const expRes = applyExpGain(oldLevel, save.exp, earnedExp);
    const newOdds = getOddsForLevel(expRes.level, banner);

    if (expRes.levelsGained > 0) {
      setLevelUpNotice({
        oldLevel,
        newLevel: expRes.level,
        oldOdds,
        newOdds,
        chestsEarned: expRes.levelsGained,
        unlocks: getUnlockedNotices(oldLevel, expRes.level),
      });
    }

    const wasAtCap = save.basicPacks >= GACHA_CONFIG.MAX_STORED_PACKS;
    const nextBasicPacks = Math.max(0, save.basicPacks - opts.consumeBasicPacks);
    const nextAnchor =
      wasAtCap && nextBasicPacks < GACHA_CONFIG.MAX_STORED_PACKS
        ? calibratedNow
        : save.lastPackRegenAt;

    const nextTray = opts.consumeTrayPackUid
      ? save.packTray.filter((p) => p.uid !== opts.consumeTrayPackUid)
      : save.packTray;
    if (opts.consumeTrayPackUid && loadedTrayPackUid === opts.consumeTrayPackUid) {
      setLoadedTrayPackUid(null);
    }

    const batchSrPlus = drawn.filter(
      (d) => rarityRankIndex(d.card.rarity) <= rarityRankIndex("SR")
    ).length;
    const batchSsrPlus = drawn.filter(
      (d) => rarityRankIndex(d.card.rarity) <= rarityRankIndex("SSR")
    ).length;
    const batchLuck = computeLuckIndex(
      drawn.map((d) => d.card.rarity),
      save.level,
      banner
    );

    persistWithTrophyCheck(
      {
        ...save,
        points: Math.max(0, save.points - opts.pointCost + earnedPt),
        totalDraws: curDraws,
        owned: nextOwned,
        firstObtainedAt: nextFirstObtained,
        level: expRes.level,
        exp: expRes.exp,
        chests: save.chests + expRes.levelsGained,
        basicPacks: nextBasicPacks,
        lastPackRegenAt: nextAnchor,
        packTray: nextTray,
        pitySinceSsr: curPitySsr,
        hasSrPlusInFirst30: curHasSr30,
        history: [
          ...drawn.map((d) => ({ id: d.card.id, at: calibratedNow })).reverse(),
          ...save.history,
        ].slice(0, HISTORY_LIMIT),
      },
      {
        timeSlotsBitmask: getTimeSlotBit(calibratedNow),
        bestBatchSrPlus: batchSrPlus,
        bestBatchSsrPlus: batchSsrPlus,
        maxLuckIndex: batchLuck.index,
        ...(opts.count >= 10 ? { tenPullCount: 1 } : {}),
      }
    );

    reportCardDrawsToCloud(drawn.map((d) => d.card.uid));
    startPackRitual(drawn);
  };

  const activeTrayPack = useMemo(
    () => save.packTray.find((p) => p.uid === loadedTrayPackUid) || null,
    [save.packTray, loadedTrayPackUid]
  );

  const handleOpenActivePack = () => {
    if (activeTrayPack) {
      const subPool = filterPoolByTheme(pool, activeTrayPack.themeFilter);
      executePackDraw({
        count: activeTrayPack.cardCount,
        pointCost: 0,
        consumeBasicPacks: 0,
        consumeTrayPackUid: activeTrayPack.uid,
        guaranteeLastMinRarity: activeTrayPack.guaranteeMinRarity,
        sourcePool: subPool,
      });
      return;
    }
    if (save.basicPacks <= 0) return;
    executePackDraw({
      count: 1,
      pointCost: 0,
      consumeBasicPacks: 1,
    });
  };

  const handleOpenTenPull = () => {
    if (save.points < TEN_PULL_COST) return;
    executePackDraw({
      count: 10,
      pointCost: TEN_PULL_COST,
      consumeBasicPacks: 0,
      guaranteeLastMinRarity: "SR",
    });
  };

  const toggleFavorite = (cardId: string) => {
    const nextFav = { ...(save.favorites || {}) };
    if (nextFav[cardId]) delete nextFav[cardId];
    else nextFav[cardId] = true;
    persistWithTrophyCheck({ ...save, favorites: nextFav });
  };

  const handleConfirmNominate = () => {
    const card = nominateConfirmCard;
    if (!card || save.points < NOMINATE_COST || save.level < GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE) {
      return;
    }
    setNominateConfirmCard(null);
    const calibratedNow = Date.now() + serverOffsetMs;
    const nextOwned = { ...save.owned };
    const isNew = !nextOwned[card.id];
    const ownedAfter = (nextOwned[card.id] || 0) + 1;
    nextOwned[card.id] = ownedAfter;
    const expGained = GACHA_CONFIG.EXP_BY_RARITY[card.rarity];
    const expRes = applyExpGain(save.level, save.exp, expGained);
    if (expRes.levelsGained > 0) {
      setLevelUpNotice({
        oldLevel: save.level,
        newLevel: expRes.level,
        oldOdds: getOddsForLevel(save.level, banner),
        newOdds: getOddsForLevel(expRes.level, banner),
        chestsEarned: expRes.levelsGained,
        unlocks: getUnlockedNotices(save.level, expRes.level),
      });
    }
    const nextFirstObtained = { ...(save.firstObtainedAt || {}) };
    if (isNew && !nextFirstObtained[card.id]) {
      nextFirstObtained[card.id] = calibratedNow;
    }
    persistWithTrophyCheck(
      {
        ...save,
        points: save.points - NOMINATE_COST,
        totalDraws: save.totalDraws + 1,
        owned: nextOwned,
        firstObtainedAt: nextFirstObtained,
        level: expRes.level,
        exp: expRes.exp,
        chests: save.chests + expRes.levelsGained,
        history: [{ id: card.id, at: calibratedNow }, ...save.history].slice(0, HISTORY_LIMIT),
      },
      { timeSlotsBitmask: getTimeSlotBit(calibratedNow) }
    );
    reportCardDrawsToCloud([card.uid]);
    const drawn: DrawnResult[] = [{ card, isNew, ptGained: 0, expGained, ownedAfter }];
    setTab("draw");
    startPackRitual(drawn);
  };

  // === 商店、里程碑与宝箱逻辑 ===
  const shelfWindow = getShelfWindowIndex(nowMs);
  const shelfOffers = useMemo(() => generateShelfOffers(shelfWindow), [shelfWindow]);
  const shelfResetSec = getShelfResetRemainingSec(nowMs);
  const regenState = computeRegenPacks(save.basicPacks, save.lastPackRegenAt, nowMs);
  const bundleCooldownEnd =
    save.lastBasicBundleAt + GACHA_CONFIG.BASIC_BUNDLE_COOLDOWN_MINUTES * 60_000;
  const basicBundleCooldownSec =
    save.lastBasicBundleAt > 0 ? Math.max(0, Math.ceil((bundleCooldownEnd - nowMs) / 1000)) : 0;

  const unclaimedShelfCount = shelfOffers.filter(
    (o) => !save.shelfClaimedSlots.includes(o.slotIndex)
  ).length;
  const milestoneReady = save.level >= save.nextMilestoneLevel;
  const shopBadgeCount =
    (save.level >= GACHA_CONFIG.UNLOCK_LEVELS.SHOP_AND_CHEST ? 1 : 0) *
    (unclaimedShelfCount + (basicBundleCooldownSec <= 0 ? 1 : 0) + (milestoneReady ? 1 : 0) + save.chests);

  const handleClaimMilestone = () => {
    if (save.level < save.nextMilestoneLevel) return;
    const goldPack: TrayPack = {
      uid: `gold-lv${save.nextMilestoneLevel}-${nowMs}`,
      kind: "gold",
      title: `Lv.${save.nextMilestoneLevel} 里程碑黄金包`,
      subtitle: "3 连必出 SSR+ 闪卡！",
      cardCount: 3,
      guaranteeMinRarity: "SSR",
      createdAt: nowMs,
    };
    if (!muted) playPingSfx();
    persistWithTrophyCheck(
      {
        ...save,
        packTray: [goldPack, ...save.packTray],
        nextMilestoneLevel: save.nextMilestoneLevel + GACHA_CONFIG.MILESTONE_STEP,
      },
      { milestoneClaims: 1 }
    );
  };

  const handleClaimBasicBundle = () => {
    if (basicBundleCooldownSec > 0) return;
    if (!muted) playPingSfx();
    persistWithTrophyCheck(
      {
        ...save,
        basicPacks: save.basicPacks + GACHA_CONFIG.BASIC_BUNDLE_COUNT,
        lastBasicBundleAt: nowMs,
      },
      { bundleClaims: 1 }
    );
  };

  const handleClaimShelfOffer = (offer: ShelfPackOffer) => {
    if (save.shelfClaimedSlots.includes(offer.slotIndex)) return;
    const trayItem: TrayPack = {
      uid: `shelf-${shelfWindow}-${offer.slotIndex}-${nowMs}`,
      kind: "theme",
      title: offer.title,
      subtitle: offer.subtitle,
      cardCount: offer.cardCount,
      themeFilter: offer.themeId,
      createdAt: nowMs,
    };
    if (!muted) playPingSfx();
    persistWithTrophyCheck(
      {
        ...save,
        shelfClaimedWindow: shelfWindow,
        shelfClaimedSlots: [...save.shelfClaimedSlots, offer.slotIndex],
        packTray: [trayItem, ...save.packTray],
      },
      { shelfClaims: 1 }
    );
  };

  const handleOpenChest = () => {
    if (save.chests <= 0) return;
    const randomOffer =
      shelfOffers[Math.floor(Math.random() * shelfOffers.length)] || {
        themeId: "milky_galaxy" as const,
        title: "宇宙猫耳精选包",
        subtitle: "Milky 8周年巡礼卡组",
        cardCount: 3,
      };
    const lootPack: TrayPack = {
      uid: `chest-${nowMs}-${Math.random().toString(36).slice(2, 6)}`,
      kind: "theme",
      title: `宝箱·${randomOffer.title}`,
      subtitle: randomOffer.subtitle,
      cardCount: randomOffer.cardCount,
      themeFilter: randomOffer.themeId,
      createdAt: nowMs,
    };
    const bonusBasic = 2;
    if (!muted) playPingSfx();
    setLastChestLoot({ title: "开启宝箱成功", packs: [lootPack], bonusBasic });
    persistWithTrophyCheck(
      {
        ...save,
        chests: save.chests - 1,
        basicPacks: save.basicPacks + bonusBasic,
        packTray: [lootPack, ...save.packTray],
      },
      { chestsOpened: 1 }
    );
  };

  const lastDrawLuck = useMemo(
    () =>
      computeLuckIndex(
        results.map((r) => r.card.rarity),
        save.level,
        banner
      ),
    [results, save.level, banner]
  );

  const handleCopyShare = () => {
    if (results.length === 0) return;
    const best = [...results].sort(
      (a, b) => RARITY_ORDER.indexOf(a.card.rarity) - RARITY_ORDER.indexOf(b.card.rarity)
    );
    const lines = best
      .slice(0, 5)
      .map((r) => `[${r.card.rarity}] ${r.card.name} (${fmtFans(r.card.fans, false)}粉)`)
      .join("\n");
    const text = `🎴 我在 Milky 站 B站VUP抽卡机抽了 ${results.length} 发！欧非指数 ${lastDrawLuck.index}（${lastDrawLuck.tierEmoji} ${lastDrawLuck.tierTitle} · 累计 ${save.totalDraws} 抽 / 图鉴 ${Object.keys(save.owned).length}/${pool.length}）\n${lines}\n👉 来试试能不能抽到你的推：https://milkyvtuber.space/gacha`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      persistWithTrophyCheck(save, { sharesCount: 1 });
    });
  };

  const handleSaveSummaryPng = async () => {
    if (results.length === 0 || savingSummaryPng) return;
    setSavingSummaryPng(true);
    try {
      const canvas = await renderDrawSummaryPng({
        items: results.map((r) => ({ card: r.card, isNew: r.isNew })),
        luck: lastDrawLuck,
        level: save.level,
        totalDraws: save.totalDraws,
        ownedCount: Object.keys(save.owned).length,
        totalPool: pool.length,
      });
      triggerCanvasDownload(canvas, `milky-gacha-summary-${Date.now()}.png`);
      persistWithTrophyCheck(save, { sharesCount: 1 });
    } finally {
      setSavingSummaryPng(false);
    }
  };

  const handleGiftClaimed = (card: VupCard) => {
    const calibratedNow = Date.now() + serverOffsetMs;
    const nextOwned = { ...save.owned };
    const isNew = !nextOwned[card.id];
    const ownedAfter = (nextOwned[card.id] || 0) + 1;
    nextOwned[card.id] = ownedAfter;

    const nextFirstObtained = { ...(save.firstObtainedAt || {}) };
    if (isNew && !nextFirstObtained[card.id]) {
      nextFirstObtained[card.id] = calibratedNow;
    }

    const nextGifted = { ...(save.giftedCards || {}), [card.id]: true };
    const expGained = GACHA_CONFIG.EXP_BY_RARITY[card.rarity];
    const expRes = applyExpGain(save.level, save.exp, expGained);
    if (expRes.levelsGained > 0) {
      setLevelUpNotice({
        oldLevel: save.level,
        newLevel: expRes.level,
        oldOdds: getOddsForLevel(save.level, banner),
        newOdds: getOddsForLevel(expRes.level, banner),
        chestsEarned: expRes.levelsGained,
        unlocks: getUnlockedNotices(save.level, expRes.level),
      });
    }

    persistWithTrophyCheck(
      {
        ...save,
        owned: nextOwned,
        firstObtainedAt: nextFirstObtained,
        giftedCards: nextGifted,
        level: expRes.level,
        exp: expRes.exp,
        chests: save.chests + expRes.levelsGained,
        giftClaimLog: [...(save.giftClaimLog || []), calibratedNow].slice(-30),
        history: [{ id: card.id, at: calibratedNow }, ...save.history].slice(0, HISTORY_LIMIT),
      },
      { giftsClaimed: 1 }
    );

    if (urlGiftCode) {
      setUrlGiftCode(null);
      try {
        const u = new URL(window.location.href);
        u.searchParams.delete("gift");
        window.history.replaceState({}, "", u.pathname + u.search);
      } catch {}
    }

    setTab("draw");
    startPackRitual([{ card, isNew, ptGained: 0, expGained, ownedAfter }]);
  };

  const handleExportSave = () => {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(save))));
    navigator.clipboard?.writeText(code).then(() => {
      setTransferMsg(isJa ? "✅ 引き継ぎコードをコピーしました" : "✅ 存档继承码已复制到剪贴板");
      setTimeout(() => setTransferMsg(""), 3000);
    });
  };

  const handleImportSave = () => {
    const result = parseAndValidateImportCode(importCode);
    if (!result.ok || !result.save) {
      setTransferMsg("❌ " + (result.error || "继承码无效"));
      setTimeout(() => setTransferMsg(""), 3500);
      return;
    }
    setImportPreview(result);
  };

  const handleConfirmImport = () => {
    if (!importPreview?.save) return;
    const backed = backupCurrentSave(save);
    if (backed) setHasBackup(true);
    persistSave({ ...emptySave(), ...importPreview.save });
    setImportPreview(null);
    setImportCode("");
    setDexPage(1);
    setHistPage(1);
    setTransferMsg(
      isJa
        ? "✅ 旧データを自動バックアップして復元しました！"
        : "✅ 已自动备份旧存档并完成恢复！"
    );
    setTimeout(() => setTransferMsg(""), 4000);
  };

  const handleRestoreBackup = () => {
    const bk = readBackupSave();
    if (!bk) {
      setTransferMsg("❌ 未找到可用的本地备份");
      return;
    }
    persistSave({ ...emptySave(), ...bk.save });
    setDexPage(1);
    setHistPage(1);
    setTransferMsg(`✅ 已还原 ${formatTime24h(bk.backedUpAt, true)} 的自动备份存档`);
    setTimeout(() => setTransferMsg(""), 4000);
  };

  const ownedCount = Object.keys(save.owned).length;
  const searchMatches = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return pool.slice(0, 24);
    return pool.filter((c) => c.name.toLowerCase().includes(q) || c.uid.includes(q)).slice(0, 40);
  }, [pool, searchQ]);

  const dexCards = useMemo(() => {
    const filtered = pool.filter((c) => {
      if (!save.owned[c.id]) return false;
      if (dexFilter === "FAV") return Boolean(save.favorites?.[c.id]);
      return dexFilter === "ALL" || c.rarity === dexFilter;
    });
    return filtered.sort((a, b) => {
      switch (dexSort) {
        case "fans":
          return (b.fans || 0) - (a.fans || 0);
        case "guard":
          return (b.guard || 0) - (a.guard || 0);
        case "pool_order":
          return (cardById.get(a.id)?.no || 0) - (cardById.get(b.id)?.no || 0);
        case "first_obtained":
          return (save.firstObtainedAt?.[b.id] || 0) - (save.firstObtainedAt?.[a.id] || 0);
        default:
          return RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
      }
    });
  }, [pool, save.owned, save.favorites, save.firstObtainedAt, dexFilter, dexSort, cardById]);

  const dexTotalPages = Math.max(1, Math.ceil(dexCards.length / DEX_PAGE_SIZE));
  const safeDexPage = Math.min(dexPage, dexTotalPages);
  const pagedDexCards = dexCards.slice(
    (safeDexPage - 1) * DEX_PAGE_SIZE,
    safeDexPage * DEX_PAGE_SIZE
  );

  const histTotalPages = Math.max(1, Math.ceil(save.history.length / HIST_PAGE_SIZE));
  const safeHistPage = Math.min(histPage, histTotalPages);
  const pagedHistory = save.history.slice(
    (safeHistPage - 1) * HIST_PAGE_SIZE,
    safeHistPage * HIST_PAGE_SIZE
  );

  const isBusyRitual = ritualPhase === "tearing" || ritualPhase === "revealing";

  return (
    <main className="mx-auto max-w-5xl px-3 py-5 sm:px-6 sm:py-6">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50" />
      <TopNav />

      {storageQuotaWarn && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-200">
          <span className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
            浏览器本地存储空间已满，当前最新进度未能写入！请立即导出存档继承码备份，避免刷新丢失。
          </span>
          <button
            type="button"
            onClick={handleExportSave}
            className="cursor-pointer rounded-lg bg-amber-600 px-3 py-1 font-bold text-white hover:bg-amber-700"
          >
            立即导出继承码
          </button>
        </div>
      )}

      {/* 第 2 部分：状态机开包仪式（idle → tearing → revealing(i) → summary，无开包前文字剧透） */}
      {trophyToast && ritualPhase !== "revealing" && (
        <div className="gacha-banner-pop fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-full border border-amber-300 bg-gradient-to-r from-amber-500 to-orange-500 px-5 py-2 text-xs font-black text-white shadow-xl">
          🏆 {trophyToast}
        </div>
      )}

      <PackOpeningStage
        phase={ritualPhase}
        packRarity={packRarity}
        items={pendingResults}
        revealIndex={revealIndex}
        muted={muted}
        isJa={isJa}
        trophyToast={trophyToast}
        onSkipToSummary={() => completeRitualToSummary(pendingResults)}
        onNextCard={() => setRevealIndex((i) => i + 1)}
        onShareCard={handleShareSingleCard}
        renderCard={(item) => (
          <TcgCard
            card={item.card}
            indexNo={cardById.get(item.card.id)?.no || 1}
            totalPool={pool.length}
            isNew={item.isNew}
            isJa={isJa}
          />
        )}
      />

      {/* 非阻塞式升级弹窗（可合并连升，不挡开包与托盘） */}
      {levelUpNotice && (
        <div className="mb-4 rounded-2xl border border-emerald-300/80 bg-gradient-to-r from-emerald-50 via-white to-teal-50 p-4 shadow-sm dark:border-emerald-500/40 dark:from-emerald-950/35 dark:via-slate-900 dark:to-teal-950/25">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="text-sm font-black text-emerald-800 dark:text-emerald-300">
                🎉 等级提升！Lv.{levelUpNotice.oldLevel} → Lv.{levelUpNotice.newLevel}
                <span className="ml-2 rounded-full bg-violet-500/15 px-2 py-0.5 text-[11px] font-bold text-violet-700 dark:text-violet-300">
                  +{levelUpNotice.chestsEarned} 宝箱
                </span>
              </div>
              <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono">
                {(["SR", "SSR", "UR", "LR", "SP"] as const).map((r) => (
                  <span key={r} className="text-stone-600 dark:text-slate-300">
                    {r}: {levelUpNotice.oldOdds[r]}% →{" "}
                    <b className="text-emerald-600 dark:text-emerald-400">
                      {levelUpNotice.newOdds[r]}%
                    </b>
                  </span>
                ))}
              </div>
              {levelUpNotice.unlocks.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {levelUpNotice.unlocks.map((u) => (
                    <span
                      key={u}
                      className="rounded-lg bg-orange-500/15 px-2 py-0.5 text-[11px] font-bold text-orange-700 dark:text-orange-300"
                    >
                      {u}
                    </span>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setLevelUpNotice(null)}
              className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* 渐进式 UI：新手首抽前仅显示极简卡包台与拖动/点击提示 */}
      {!loading && save.totalDraws === 0 ? (
        <section className="mx-auto max-w-md rounded-3xl border border-orange-200/70 bg-gradient-to-br from-orange-50/90 via-white to-pink-50/80 p-8 text-center shadow-lg dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 px-3 py-1 text-xs font-extrabold text-orange-700 dark:text-orange-300">
            <Package className="h-3.5 w-3.5" />
            剩余新手卡包：{save.basicPacks} 包
          </div>
          <h1 className="mt-1 text-xl font-black text-stone-900 dark:text-slate-100">
            {isJa ? "Bilibili VUP ガチャ" : "Milky · B站 VUP 实体卡包"}
          </h1>
          <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
            点击开包，或向右拖动顶部封口撕开你的第 1 包！
          </p>

          <div
            onClick={handleOpenActivePack}
            onPointerDown={(e) => {
              sealDragRef.current = { active: true, startX: e.clientX };
            }}
            onPointerMove={(e) => {
              if (!sealDragRef.current.active) return;
              const dx = Math.max(0, Math.min(90, e.clientX - sealDragRef.current.startX));
              setSealDragX(dx);
              if (dx >= 58) {
                sealDragRef.current.active = false;
                setSealDragX(0);
                handleOpenActivePack();
              }
            }}
            onPointerUp={() => {
              sealDragRef.current.active = false;
              setSealDragX(0);
            }}
            className="mx-auto mt-6 flex h-[280px] w-[178px] cursor-pointer touch-none select-none flex-col items-center justify-between rounded-xl border-2 border-orange-300/80 bg-gradient-to-br from-white via-orange-50 to-pink-50 p-4 shadow-xl transition hover:-translate-y-1 dark:border-orange-500/40 dark:from-slate-800 dark:to-slate-900"
          >
            <div
              style={{ transform: `translateX(${sealDragX}px)` }}
              className="w-full rounded-md border border-dashed border-orange-400 bg-orange-500/10 py-1 text-[10px] font-black tracking-widest text-orange-600 transition-transform dark:text-orange-300"
            >
              ✂ 向右拖动封口 →
            </div>
            <div className="flex flex-col items-center">
              <div className="mb-2 flex h-16 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 via-pink-500 to-amber-400 text-2xl text-white shadow-md">
                🐱
              </div>
              <div className="text-sm font-black text-stone-900 dark:text-white">BILIBILI VUP</div>
              <div className="text-[10px] font-bold text-pink-500">8周年纪念卡包</div>
            </div>
            <div className="rounded-full bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-1.5 text-xs font-extrabold text-white shadow">
              点击立即开包
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* 顶部栏 */}
          <section className="mb-5 rounded-3xl border border-orange-200/70 bg-white/85 p-5 shadow-sm backdrop-blur-md dark:border-slate-700/60 dark:bg-slate-900/80">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="flex items-center gap-2 text-2xl font-extrabold text-stone-900 dark:text-slate-100">
                  <Sparkles className="h-6 w-6 text-orange-500" />
                  {isJa ? "Bilibili VUP ガチャ" : "B站 VUP 抽卡机"}
                </h1>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-slate-400">
                  <span>
                    {isJa
                      ? `登録VUP ${pool.length}名 · 8周年限定 Milky SP 実装中`
                      : `收录 ${pool.length} 名真实 B 站 VUP · 含 8 周年限定 Milky SP 隐藏卡`}
                  </span>
                  <span className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    {cloudSyncStatus === "synced"
                      ? "· 进度已云端保存（建议定期导出继承码）"
                      : cloudSyncStatus === "syncing"
                        ? "· 正在同步进度..."
                        : "· 进度已本地保存（建议定期导出继承码）"}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 rounded-xl bg-purple-50 px-3 py-1.5 font-bold text-purple-700 dark:bg-purple-500/20 dark:text-purple-300">
                  ⭐ Lv.{save.level}
                  <span className="font-mono text-[10px] opacity-80">
                    ({save.level >= GACHA_CONFIG.MAX_LEVEL ? "MAX" : `${save.exp}/${expNeededForNextLevel(save.level)}`})
                  </span>
                </span>
                <span className="rounded-xl bg-sky-50 px-3 py-1.5 font-bold text-sky-700 dark:bg-sky-500/20 dark:text-sky-300">
                  📦 {save.basicPacks} 包{save.packTray.length > 0 ? ` + ${save.packTray.length}托盘` : ""}
                </span>
                <span className="rounded-xl bg-orange-50 px-3 py-1.5 font-bold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
                  🪙 {save.points} pt
                </span>
                <span className="rounded-xl bg-stone-100 px-3 py-1.5 font-semibold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
                  📖 {ownedCount} / {pool.length}
                </span>
                <span className="rounded-xl bg-stone-100 px-3 py-1.5 font-semibold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
                  🎲 {save.totalDraws} {isJa ? "回" : "抽"}
                </span>
                <button type="button" onClick={toggleMute} className="cursor-pointer rounded-xl bg-stone-100 px-2.5 py-1.5 font-semibold text-stone-700 transition hover:bg-orange-100 dark:bg-slate-800 dark:text-slate-200" title="音效开关">{muted ? "🔇" : "🔊"}</button>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 rounded-xl bg-stone-100 p-1 text-xs font-semibold dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setBanner("milky_up")}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    banner === "milky_up"
                      ? "bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow-sm"
                      : "text-stone-600 dark:text-slate-300"
                  }`}
                >
                  🎂 {isJa ? "8周年 Milky UP" : "8周年 Milky 概率UP池"}
                </button>
                <button
                  type="button"
                  onClick={() => setBanner("standard")}
                  className={`cursor-pointer rounded-lg px-3 py-1.5 transition ${
                    banner === "standard"
                      ? "bg-white text-stone-900 shadow-sm dark:bg-slate-700 dark:text-white"
                      : "text-stone-600 dark:text-slate-300"
                  }`}
                >
                  🌐 {isJa ? "通常VUPプール" : "全员常规池"}
                </button>
              </div>

              <div className="flex w-full flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 text-xs font-semibold sm:w-auto sm:flex-wrap sm:overflow-visible sm:pb-0">
                {(
                  [
                    { id: "draw", icon: Sparkles, label: isJa ? "ガチャ" : "抽卡", minLv: 1, badge: 0 },
                    { id: "pvp", icon: Swords, label: isJa ? "対戦 PVP" : "虚环对决 PVP", minLv: 1, badge: 0 },
                    { id: "shop", icon: ShoppingBag, label: isJa ? "ショップ" : "商店/宝箱", minLv: GACHA_CONFIG.UNLOCK_LEVELS.SHOP_AND_CHEST, badge: shopBadgeCount },
                    { id: "gift", icon: Gift, label: isJa ? "ギフト" : "礼物", minLv: GACHA_CONFIG.UNLOCK_LEVELS.GIFT_AND_BINDER, badge: 0 },
                    { id: "trophies", icon: Award, label: isJa ? "トロフィー" : `奖杯 ${trophyEval.statuses.filter((s) => s.unlocked).length}/${trophyEval.statuses.length}`, minLv: 1, badge: 0 },
                    { id: "binder", icon: BookOpen, label: isJa ? "バインダー" : "卡册", minLv: GACHA_CONFIG.UNLOCK_LEVELS.GIFT_AND_BINDER, badge: 0 },
                    { id: "dex", icon: BookOpen, label: isJa ? "図鑑" : "图鉴", minLv: 1, badge: 0 },
                    { id: "search", icon: Search, label: isJa ? "この人いる？/指名" : "查人 / 天井指名", minLv: 1, badge: 0 },
                    { id: "history", icon: History, label: isJa ? "履歴" : "记录", minLv: 1, badge: 0 },
                  ] as const
                ).map((t) => {
                  const locked = save.level < t.minLv;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      disabled={locked}
                      onClick={() => setTab(t.id)}
                      title={locked ? `Lv.${t.minLv} 解锁` : undefined}
                      className={`relative inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-xl border px-3 py-1.5 transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        tab === t.id
                          ? "border-orange-400 bg-orange-50 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300"
                          : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      }`}
                    >
                      {locked ? <Lock className="h-3 w-3" /> : <t.icon className="h-3.5 w-3.5" />}
                      <span>{t.label}</span>
                      {locked && <span className="text-[10px] opacity-75">Lv.{t.minLv}</span>}
                      {!locked && t.badge > 0 && (
                        <span className="ml-0.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white">
                          {t.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </section>

      {loading ? (
        <div className="rounded-3xl border border-stone-100 bg-white/80 p-12 text-center text-sm text-stone-400">
          {isJa ? "VUPカードプールを読み込み中..." : "正在加载 B 站 VUP 卡池..."}
        </div>
      ) : tab === "draw" ? (
        <section className="space-y-6">
          <div className="rounded-3xl border border-orange-200/60 bg-gradient-to-br from-orange-50/80 via-white to-pink-50/70 p-6 text-center shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
            <div className="mb-2 inline-flex flex-wrap items-center justify-center gap-2 text-[11px] text-stone-500 dark:text-slate-400">
              <span className="rounded bg-stone-100 px-1.5 py-0.5 font-bold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
                Lv.{save.level} 实时概率（{banner === "milky_up" ? "Milky UP ×2 SP" : "常规池"}）
              </span>
              <span>SP {currentOdds.SP}%</span>
              <span>· LR {currentOdds.LR}%</span>
              <span>· UR {currentOdds.UR}%</span>
              <span>· SSR {currentOdds.SSR}%</span>
              <span>· SR {currentOdds.SR}%</span>
              <span>· R {currentOdds.R}%</span>
              <span>· N {currentOdds.N}%</span>
            </div>

            <div className="mb-4 flex flex-wrap items-center justify-center gap-2 text-[11px]">
              <span className="rounded-full bg-amber-500/15 px-3 py-0.5 font-bold text-amber-800 dark:text-amber-300">
                🎯 距 SSR 保底还有 {Math.max(1, GACHA_CONFIG.SSR_HARD_PITY_DRAWS - save.pitySinceSsr)} 抽
              </span>
              {!save.hasSrPlusInFirst30 && save.totalDraws < GACHA_CONFIG.NEWBIE_SR_PITY_DRAWS && (
                <span className="rounded-full bg-purple-500/15 px-3 py-0.5 font-bold text-purple-700 dark:text-purple-300">
                  🐣 新手前 30 抽必出 SR+（剩余 {GACHA_CONFIG.NEWBIE_SR_PITY_DRAWS - save.totalDraws} 抽）
                </span>
              )}
              <span className="text-stone-400">
                · 仅重复卡分解积分（新卡仅获经验）
              </span>
            </div>

            {/* 卡包台：支持点击或向右拖动封口 */}
            <div className="mb-4 flex flex-col items-center">
              <div
                onClick={() => {
                  if (activeTrayPack || save.basicPacks > 0) handleOpenActivePack();
                }}
                onPointerDown={(e) => {
                  if (!activeTrayPack && save.basicPacks <= 0) return;
                  sealDragRef.current = { active: true, startX: e.clientX };
                }}
                onPointerMove={(e) => {
                  if (!sealDragRef.current.active) return;
                  const dx = Math.max(0, Math.min(90, e.clientX - sealDragRef.current.startX));
                  setSealDragX(dx);
                  if (dx >= 58) {
                    sealDragRef.current.active = false;
                    setSealDragX(0);
                    handleOpenActivePack();
                  }
                }}
                onPointerUp={() => {
                  sealDragRef.current.active = false;
                  setSealDragX(0);
                }}
                className={`mb-3 flex w-full max-w-xs touch-none select-none flex-col items-center rounded-2xl border-2 p-3 transition ${
                  activeTrayPack
                    ? "cursor-pointer border-amber-400 bg-gradient-to-r from-amber-50 to-orange-50 shadow-md dark:from-amber-950/30 dark:to-orange-950/20"
                    : save.basicPacks > 0
                      ? "cursor-pointer border-orange-200 bg-white/90 shadow-sm hover:border-orange-400 dark:border-slate-700 dark:bg-slate-800/80"
                      : "border-dashed border-stone-300 bg-stone-100/70 opacity-75 dark:border-slate-700 dark:bg-slate-900/50"
                }`}
              >
                <div
                  style={{ transform: `translateX(${sealDragX}px)` }}
                  className="mb-1.5 w-full rounded bg-orange-500/10 py-0.5 text-[10px] font-bold tracking-wider text-orange-600 transition-transform dark:text-orange-300"
                >
                  {activeTrayPack
                    ? `✨ 已装填：${activeTrayPack.title}（${activeTrayPack.cardCount}张）· 向右拖动封口`
                    : save.basicPacks > 0
                      ? `✂ 点击开包，或向右拖动封口（库存 ${save.basicPacks} 包）`
                      : `⏳ 基础包已用完 · 下一包 ${formatMmSs(regenState.nextRegenSec)}`}
                </div>
                {regenState.nextRegenSec > 0 && save.basicPacks > 0 && (
                  <div className="text-[10px] font-mono text-stone-400">
                    自然恢复中：下一包 {formatMmSs(regenState.nextRegenSec)}（上限 {GACHA_CONFIG.MAX_STORED_PACKS}）
                  </div>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              {activeTrayPack ? (
                <button
                  type="button"
                  onClick={handleOpenActivePack}
                  disabled={isBusyRitual || pool.length === 0}
                  className="cursor-pointer rounded-2xl bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 active:scale-95 disabled:opacity-50"
                >
                  🎁 撕开「{activeTrayPack.title}」({activeTrayPack.cardCount}连)
                </button>
              ) : save.basicPacks > 0 ? (
                <button
                  type="button"
                  onClick={handleOpenActivePack}
                  disabled={isBusyRitual || pool.length === 0}
                  className="cursor-pointer rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:-translate-y-0.5 active:scale-95 disabled:opacity-50"
                >
                  🎴 打开 1 包基础包（剩 {save.basicPacks}）
                </button>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled
                    className="cursor-not-allowed rounded-2xl bg-stone-300 px-6 py-3.5 text-sm font-extrabold text-stone-600 dark:bg-slate-800 dark:text-slate-400"
                  >
                    ⏳ 下一包 {formatMmSs(regenState.nextRegenSec)}
                  </button>
                  {save.level >= GACHA_CONFIG.UNLOCK_LEVELS.SHOP_AND_CHEST && (
                    <button
                      type="button"
                      onClick={() => setTab("shop")}
                      className="cursor-pointer rounded-2xl bg-gradient-to-r from-sky-500 to-indigo-500 px-5 py-3.5 text-sm font-extrabold text-white shadow-md transition hover:-translate-y-0.5"
                    >
                      🛒 去商店领免费包
                    </button>
                  )}
                </div>
              )}
              <button
                type="button"
                onClick={handleOpenTenPull}
                disabled={isBusyRitual || save.points < TEN_PULL_COST}
                className="cursor-pointer rounded-2xl border-2 border-amber-400 bg-amber-50 px-6 py-3.5 text-sm font-extrabold text-amber-800 shadow-sm transition hover:-translate-y-0.5 hover:bg-amber-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-amber-500/20 dark:text-amber-200"
              >
                ✨ {isJa ? `10連ガチャ (${TEN_PULL_COST}pt / SR以上確定)` : `十连抽 (${TEN_PULL_COST}pt · 保底SR+)`}
              </button>
            </div>

            {/* 我的卡包托盘 */}
            {save.packTray.length > 0 && (
              <div className="mt-5 rounded-2xl border border-stone-200/80 bg-white/80 p-3 text-left dark:border-slate-700 dark:bg-slate-900/70">
                <div className="mb-2 flex items-center justify-between text-xs font-extrabold text-stone-700 dark:text-slate-200">
                  <span>🎒 我的卡包托盘（点击装填上卡包台）</span>
                  {activeTrayPack && (
                    <button
                      type="button"
                      onClick={() => setLoadedTrayPackUid(null)}
                      className="cursor-pointer text-[11px] font-semibold text-stone-400 hover:text-orange-500"
                    >
                      换回基础包
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {save.packTray.map((tp) => {
                    const selected = loadedTrayPackUid === tp.uid;
                    return (
                      <button
                        key={tp.uid}
                        type="button"
                        onClick={() => setLoadedTrayPackUid(selected ? null : tp.uid)}
                        className={`cursor-pointer rounded-xl border px-3 py-1.5 text-left text-xs transition ${
                          selected
                            ? "border-amber-500 bg-amber-50 font-extrabold text-amber-900 ring-2 ring-amber-400/50 dark:bg-amber-500/20 dark:text-amber-200"
                            : "border-stone-200 bg-stone-50 font-semibold text-stone-700 hover:border-orange-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                        }`}
                      >
                        <div>{tp.title}</div>
                        <div className="text-[10px] font-normal opacity-75">
                          {tp.cardCount} 连{tp.guaranteeMinRarity ? ` · 保底${tp.guaranteeMinRarity}+` : ""}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 离你最近的 1 个奖杯轮播提示 */}
            {trophyEval.closestLocked.length > 0 && (() => {
              const closest =
                trophyEval.closestLocked[closestTrophyIdx % trophyEval.closestLocked.length];
              const pct = Math.round(closest.ratio * 100);
              return (
                <button
                  type="button"
                  onClick={() => setTab("trophies")}
                  className="mx-auto mt-4 flex w-full max-w-md cursor-pointer items-center justify-between gap-3 rounded-2xl border border-amber-200/80 bg-amber-50/70 px-3.5 py-2 text-left text-xs transition hover:border-amber-400 dark:border-amber-500/30 dark:bg-amber-950/25"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="text-base">{closest.def.icon}</span>
                    <div className="min-w-0">
                      <div className="truncate font-extrabold text-amber-900 dark:text-amber-200">
                        🏆 离你最近的奖杯：{closest.def.title}
                      </div>
                      <div className="truncate text-[10px] text-amber-700/80 dark:text-amber-300/80">
                        {closest.def.description}（+{closest.def.expReward} EXP）
                      </div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right font-mono text-[11px] font-bold text-amber-700 dark:text-amber-300">
                    {closest.current}/{closest.def.target} ({pct}%)
                  </div>
                </button>
              );
            })()}

            {results.length > 0 && (
              <div className="mt-4 space-y-2">
                <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                  <span className={`inline-flex items-center gap-1 rounded-full px-3 py-1 font-black shadow-sm ${lastDrawLuck.tierClass}`}>
                    {lastDrawLuck.tierEmoji} 欧非指数 {lastDrawLuck.index} · {lastDrawLuck.tierTitle}
                  </span>
                  <span className="text-[11px] text-stone-500 dark:text-slate-400">
                    {lastDrawLuck.comment}
                  </span>
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyShare}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-600 transition hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    {copied ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied
                      ? isJa
                        ? "結果をコピーしました！"
                        : "已复制晒卡战绩！"
                      : isJa
                        ? "結果をコピーしてシェア"
                        : "一键复制晒卡战绩"}
                  </button>
                  <button
                    type="button"
                    disabled={savingSummaryPng}
                    onClick={handleSaveSummaryPng}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-1.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100 disabled:opacity-50 dark:border-orange-500/40 dark:bg-orange-950/30 dark:text-orange-300"
                  >
                    <ImageDown className="h-3.5 w-3.5" />
                    {savingSummaryPng ? "生成长图中..." : "保存战绩长图 PNG"}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* 单抽：大图实体 TCG 卡片 + 积分/经验回执 + 胶囊按钮 */}
          {results.length === 1 && (
            <div className="mx-auto flex max-w-[320px] flex-col items-center">
              <div className="mb-2 flex items-center gap-2 text-xs font-bold">
                <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-emerald-700 dark:text-emerald-300">
                  exp+{results[0].expGained}
                </span>
                {results[0].isNew ? (
                  <span className="rounded-full bg-rose-500/15 px-2.5 py-0.5 text-rose-600 dark:text-rose-300">
                    NEW 新图鉴（不分解积分）
                  </span>
                ) : (
                  <span className="rounded-full bg-orange-500/15 px-2.5 py-0.5 text-orange-700 dark:text-orange-300">
                    重复分解 +{results[0].ptGained} pt
                  </span>
                )}
              </div>
              <div className="w-full">
                <TcgCard
                  card={results[0].card}
                  indexNo={cardById.get(results[0].card.id)?.no || 1}
                  totalPool={pool.length}
                  isNew={results[0].isNew}
                  isJa={isJa}
                  onClick={() => setModalCard({ card: results[0].card, isNew: results[0].isNew })}
                />
              </div>
              <div className="mt-4 flex w-full flex-wrap items-center justify-center gap-2">
                <a
                  href={`https://space.bilibili.com/${results[0].card.uid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-stone-100 px-4 py-2.5 text-xs font-bold text-stone-800 shadow-sm transition hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-pink-500" />
                  {isJa ? "チャンネルを見る" : "去 B 站主页"}
                </a>
                <button
                  type="button"
                  onClick={() => handleShareSingleCard(results[0].card)}
                  className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-full bg-orange-50 px-3.5 py-2.5 text-xs font-bold text-orange-600 shadow-sm transition hover:bg-orange-100 dark:bg-orange-950/40 dark:text-orange-300"
                >
                  {singleShared ? "已复制" : "分享这张"}
                </button>
                <a
                  href={`https://danmakus.com/channel/${results[0].card.uid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center justify-center rounded-full bg-sky-50 px-3.5 py-2.5 text-xs font-bold text-sky-600 shadow-sm transition hover:bg-sky-100 dark:bg-sky-900/40 dark:text-sky-300"
                >
                  弹幕站 ↗
                </a>
                <button
                  type="button"
                  onClick={() => toggleFavorite(results[0].card.id)}
                  aria-label="Favorite"
                  className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full bg-stone-100 text-stone-600 shadow-sm transition hover:bg-rose-50 hover:text-rose-500 dark:bg-slate-800 dark:text-slate-300"
                >
                  <Heart
                    className={`h-4 w-4 ${
                      save.favorites?.[results[0].card.id] ? "fill-rose-500 text-rose-500" : ""
                    }`}
                  />
                </button>
              </div>
            </div>
          )}

          {/* 多卡 / 十连：紧凑 TCG 卡面网格，点击任意一张放大欣赏 3D 实体卡 */}
          {results.length > 1 && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-center gap-2 text-xs font-bold">
                <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-700 dark:text-emerald-300">
                  本次总经验 +{results.reduce((s, r) => s + r.expGained, 0)} EXP
                </span>
                <span className="rounded-full bg-orange-500/15 px-3 py-1 text-orange-700 dark:text-orange-300">
                  重复分解总计 +{results.reduce((s, r) => s + r.ptGained, 0)} pt
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-5">
                {results.map(({ card, isNew }, idx) => (
                  <TcgCard
                    key={`${card.id}-${idx}`}
                    card={card}
                    indexNo={cardById.get(card.id)?.no || idx + 1}
                    totalPool={pool.length}
                    isNew={isNew}
                    isJa={isJa}
                    compact
                    onClick={() => setModalCard({ card, isNew })}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      ) : tab === "pvp" ? (
        <PvpArenaPanel
          pool={pool}
          save={save}
          onUpdateDeck={(deckIds, protocols) => {
            setSave((prev) => ({
              ...prev,
              pvpDeckIds: deckIds,
              pvpProtocols: protocols,
              updatedAt: Date.now(),
            }));
          }}
          onBattleComplete={({ winner, ratingDelta, expGain, pointsGain }) => {
            setSave((prev) => {
              const expRes = applyExpGain(prev.level, prev.exp, expGain);
              return {
                ...prev,
                level: expRes.level,
                exp: expRes.exp,
                points: prev.points + pointsGain,
                pvpRating: Math.max(100, Math.min(9999, prev.pvpRating + ratingDelta)),
                pvpWins: prev.pvpWins + (winner === "player" ? 1 : 0),
                pvpLosses: prev.pvpLosses + (winner === "enemy" ? 1 : 0),
                updatedAt: Date.now(),
              };
            });
          }}
        />
      ) : tab === "shop" ? (
        <GachaShopPanel
          level={save.level}
          basicPacks={save.basicPacks}
          chests={save.chests}
          loginStreak={save.loginStreak}
          nextMilestoneLevel={save.nextMilestoneLevel}
          shelfOffers={shelfOffers}
          shelfClaimedSlots={save.shelfClaimedSlots}
          shelfResetSec={shelfResetSec}
          basicBundleCooldownSec={basicBundleCooldownSec}
          packTrayCount={save.packTray.length}
          isJa={isJa}
          onClaimMilestone={handleClaimMilestone}
          onClaimBasicBundle={handleClaimBasicBundle}
          onClaimShelfOffer={handleClaimShelfOffer}
          onOpenChest={handleOpenChest}
          lastChestLoot={lastChestLoot}
        />
      ) : tab === "gift" ? (
        <GiftPanel
          pool={pool}
          cardById={cardById}
          owned={save.owned}
          giftedCards={save.giftedCards || {}}
          giftClaimLog={save.giftClaimLog || []}
          anonId={save.anonId}
          sbOnline={sbOnline}
          isJa={isJa}
          preselectedCardId={giftPreselectCardId}
          onGiftCreated={() => persistWithTrophyCheck(save, { giftsCreated: 1 })}
          onGiftClaimed={handleGiftClaimed}
        />
      ) : tab === "trophies" ? (
        <TrophyPanel statuses={trophyEval.statuses} isJa={isJa} />
      ) : tab === "binder" ? (
        <GachaBinder
          pool={pool}
          owned={save.owned}
          points={save.points}
          unlocked={save.binderUnlocked || ["3x3"]}
          slotsMap={save.binderSlots || {}}
          isJa={isJa}
          muted={muted}
          onUnlock={(tierId, cost) => {
            if (save.points < cost) return;
            const prev = save.binderUnlocked || ["3x3"];
            persistSave({
              ...save,
              points: save.points - cost,
              binderUnlocked: prev.includes(tierId) ? prev : [...prev, tierId],
            });
          }}
          onUpdateSlots={(tierId, nextSlots) => {
            persistSave({
              ...save,
              binderSlots: { ...(save.binderSlots || {}), [tierId]: nextSlots },
            });
          }}
          onInspectCard={(card) => {
            const full = cardById.get(card.id)?.card;
            if (full) setModalCard({ card: full });
          }}
        />
      ) : tab === "dex" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(["ALL", "FAV", ...RARITY_ORDER] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setDexFilter(r);
                    setDexPage(1);
                  }}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 ${
                    dexFilter === r
                      ? "bg-orange-500 text-white"
                      : "bg-white text-stone-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {r === "FAV" ? "❤️ 收藏" : r}
                </button>
              ))}
              <select
                value={dexSort}
                onChange={(e) => {
                  setDexSort(e.target.value as typeof dexSort);
                  setDexPage(1);
                }}
                aria-label="图鉴排序方式"
                className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <option value="rarity">排序：稀有度</option>
                <option value="fans">排序：粉丝数</option>
                <option value="guard">排序：舰长数</option>
                <option value="pool_order">排序：收录顺序</option>
                <option value="first_obtained">排序：首次抽到时间</option>
              </select>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button
                type="button"
                onClick={handleExportSave}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 font-semibold text-stone-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Download className="h-3.5 w-3.5" /> 导出存档码
              </button>
              <input
                value={importCode}
                onChange={(e) => setImportCode(e.target.value)}
                placeholder="粘贴继承码..."
                className="w-32 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                onClick={handleImportSave}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1 font-semibold text-white dark:bg-orange-500"
              >
                <Upload className="h-3.5 w-3.5" /> 预览恢复
              </button>
              {hasBackup && (
                <button
                  type="button"
                  onClick={handleRestoreBackup}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-300"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> 还原备份
                </button>
              )}
            </div>
          </div>

          {transferMsg && <div className="text-xs font-semibold text-orange-600">{transferMsg}</div>}

          {dexCards.length === 0 ? (
            <div className="rounded-3xl border border-stone-100 bg-white/80 p-10 text-center text-sm text-stone-400">
              还没有解锁该分类的图鉴，快去抽几发试试手气吧！
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
                {pagedDexCards.map((card) => (
                  <TcgCard
                    key={card.id}
                    card={card}
                    indexNo={cardById.get(card.id)?.no || 1}
                    totalPool={pool.length}
                    isJa={isJa}
                    compact
                    onClick={() => setModalCard({ card })}
                  />
                ))}
              </div>
              {dexTotalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-2 text-xs">
                  <button
                    type="button"
                    disabled={safeDexPage <= 1}
                    onClick={() => setDexPage((p) => Math.max(1, p - 1))}
                    className="cursor-pointer rounded-xl border border-stone-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800"
                  >
                    上一页
                  </button>
                  <span className="font-mono text-stone-500 dark:text-slate-400">
                    第 {safeDexPage} / {dexTotalPages} 页（共 {dexCards.length} 张）
                  </span>
                  <button
                    type="button"
                    disabled={safeDexPage >= dexTotalPages}
                    onClick={() => setDexPage((p) => Math.min(dexTotalPages, p + 1))}
                    className="cursor-pointer rounded-xl border border-stone-200 bg-white px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800"
                  >
                    下一页
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      ) : tab === "search" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-white/85 p-4 dark:border-slate-700 dark:bg-slate-900/75">
            <div className="relative min-w-[220px] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder={isJa ? "VUP名 または Bilibili UID で検索..." : "输入 VUP 名字或 B 站 UID 查查我推在不在..."}
                className="w-full rounded-xl border border-stone-200 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>
            <div className="text-xs text-stone-500 dark:text-slate-400">
              🎯 天井指名需 <b>{NOMINATE_COST} pt</b>（当前 {save.points} pt）
            </div>
          </div>

          {/* 请求收录不在池子里的 VUP 成卡 */}
          <div className="rounded-2xl border border-orange-200/80 bg-orange-50/60 p-4 dark:border-orange-500/30 dark:bg-orange-950/20">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-orange-800 dark:text-orange-300">
              <span>
                ✨ 没找到你的推？输入 B 站 UID / 空间链接 / 昵称，提交审核后收录进全站卡池！
              </span>
              {!sbOnline && (
                <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[11px] text-amber-700 dark:text-amber-300">
                  云端暂不可用（静态模式）
                </span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={reqInput}
                onChange={(e) => setReqInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRequestVup()}
                disabled={!sbOnline}
                placeholder="例如：410741448 或 https://space.bilibili.com/410741448 或 VUP昵称"
                className="min-w-[220px] flex-1 rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs outline-none focus:border-orange-400 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                disabled={
                  !sbOnline ||
                  reqLoading ||
                  !reqInput.trim() ||
                  save.points < REQUEST_VUP_COST ||
                  !TURNSTILE_SITE_KEY ||
                  !turnstileToken
                }
                onClick={handleRequestVup}
                title={!sbOnline ? "云端服务暂不可用" : !turnstileToken ? "请先完成人机验证" : undefined}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
              >
                {!sbOnline
                  ? "云端暂不可用"
                  : reqLoading
                    ? "提交审核中..."
                    : `➕ 提交收录审核 (${REQUEST_VUP_COST}pt门槛)`}
              </button>
            </div>
            {sbOnline && TURNSTILE_SITE_KEY ? (
              <TurnstileWidget
                siteKey={TURNSTILE_SITE_KEY}
                resetSignal={turnstileReset}
                onToken={setTurnstileToken}
              />
            ) : sbOnline && !TURNSTILE_SITE_KEY ? (
              <div className="mt-2 text-[11px] text-amber-700 dark:text-amber-300">
                ℹ️ 管理员尚未配置 Turnstile 验证密钥（NEXT_PUBLIC_TURNSTILE_SITE_KEY），收录入口已安全锁定。
              </div>
            ) : null}
            {reqMsg && <div className="mt-2 text-xs font-semibold text-orange-700 dark:text-orange-300">{reqMsg}</div>}
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {searchMatches.map((card) => {
              const meta = RARITY_META[card.rarity];
              const own = save.owned[card.id] || 0;
              return (
                <div
                  key={card.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/85 p-3 dark:border-slate-700 dark:bg-slate-900/75"
                >
                  <div
                    onClick={() => setModalCard({ card })}
                    className="flex min-w-0 cursor-pointer items-center gap-3"
                  >
                    <img
                      src={sanitizeFaceUrl(card.face)}
                      alt={sanitizeDisplayText(card.name, 30)}
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.src !== FACE_FALLBACK_URL) {
                          e.currentTarget.src = FACE_FALLBACK_URL;
                        }
                      }}
                      className="h-11 w-11 shrink-0 rounded-full object-cover"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                          {card.rarity}
                        </span>
                        <span className="truncate text-sm font-bold text-stone-800 dark:text-slate-100">
                          {card.name}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-500">
                        UID {card.uid} · {fmtFans(card.fans, false)}粉 {own > 0 ? `· 已拥有×${own}` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={
                      save.points < NOMINATE_COST ||
                      save.level < GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE
                    }
                    onClick={() => setNominateConfirmCard(card)}
                    title={
                      save.level < GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE
                        ? `Lv.${GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE} 解锁天井指名`
                        : undefined
                    }
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {save.level < GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE ? (
                      <>
                        <Lock className="h-3.5 w-3.5" /> Lv.{GACHA_CONFIG.UNLOCK_LEVELS.NOMINATE}
                      </>
                    ) : (
                      <>
                        <Target className="h-3.5 w-3.5" /> 指名
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="rounded-3xl border border-stone-100 bg-white/85 p-5 dark:border-slate-700 dark:bg-slate-900/75">
          {save.history.length === 0 ? (
            <div className="py-8 text-center text-sm text-stone-400">暂无抽卡记录</div>
          ) : (
            <>
              <div className="mb-2 flex items-center justify-between text-[11px] text-stone-400">
                <span>仅保留最近 {HISTORY_LIMIT} 条抽卡记录（24 小时制）</span>
                <span>共 {save.history.length} 条</span>
              </div>
              <div className="divide-y divide-stone-100 dark:divide-slate-800">
                {pagedHistory.map((h, i) => {
                  const entry = cardById.get(h.id);
                  if (!entry) return null;
                  const c = entry.card;
                  const meta = RARITY_META[c.rarity];
                  return (
                    <div
                      key={`${h.id}-${h.at}-${i}`}
                      onClick={() => setModalCard({ card: c })}
                      className="flex cursor-pointer items-center justify-between py-2.5 text-xs hover:bg-stone-50/60 dark:hover:bg-slate-800/40"
                    >
                      <div className="flex items-center gap-2.5">
                        <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                          {c.rarity}
                        </span>
                        <span className="font-bold text-stone-800 dark:text-slate-100">
                          {sanitizeDisplayText(c.name, 30)}
                        </span>
                        <span className="text-stone-400">{fmtFans(c.fans, false)}粉</span>
                      </div>
                      <span className="font-mono text-[11px] text-stone-400">
                        {formatTime24h(h.at, true)}
                      </span>
                    </div>
                  );
                })}
              </div>
              {histTotalPages > 1 && (
                <div className="mt-4 flex items-center justify-center gap-3 text-xs">
                  <button
                    type="button"
                    disabled={safeHistPage <= 1}
                    onClick={() => setHistPage((p) => Math.max(1, p - 1))}
                    className="cursor-pointer rounded-xl border border-stone-200 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
                  >
                    上一页
                  </button>
                  <span className="font-mono text-stone-500">
                    {safeHistPage} / {histTotalPages}
                  </span>
                  <button
                    type="button"
                    disabled={safeHistPage >= histTotalPages}
                    onClick={() => setHistPage((p) => Math.min(histTotalPages, p + 1))}
                    className="cursor-pointer rounded-xl border border-stone-200 px-3 py-1.5 font-semibold disabled:opacity-40 dark:border-slate-700"
                  >
                    下一页
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      )}
        </>
      )}

      {/* 页脚合规声明与移除申请入口 */}
      <footer className="mt-10 flex flex-wrap items-center justify-center gap-2 border-t border-stone-200/70 pt-4 text-center text-xs text-stone-500 dark:border-slate-800 dark:text-slate-400">
        <span>非官方粉丝作品，数据来自 B站公开信息</span>
        <span>·</span>
        <button
          type="button"
          onClick={() => setRemovalModal(true)}
          className="cursor-pointer font-semibold underline hover:text-orange-500"
        >
          申请移除
        </button>
        {!sbOnline && (
          <span className="rounded bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-600 dark:text-amber-400">
            离线静态模式
          </span>
        )}
      </footer>

      {/* 天井指名二次确认弹窗 */}
      {nominateConfirmCard && (
        <div
          onClick={() => setNominateConfirmCard(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <h3 className="text-base font-extrabold text-stone-900 dark:text-slate-100">
              🎯 确认天井指名？
            </h3>
            <p className="mt-2 text-xs text-stone-600 dark:text-slate-300">
              将消耗 <b className="text-orange-600">{NOMINATE_COST} pt</b> 直接获得{" "}
              <b>
                [{nominateConfirmCard.rarity}] {sanitizeDisplayText(nominateConfirmCard.name, 30)}
              </b>
              （当前拥有 {save.points} pt）。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setNominateConfirmCard(null)}
                className="cursor-pointer rounded-xl border border-stone-200 px-4 py-2 text-xs font-bold text-stone-600 dark:border-slate-700 dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmNominate}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-2 text-xs font-extrabold text-white shadow"
              >
                确认花费 {NOMINATE_COST}pt 指名
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 每日首次进入宝箱 + 连续登录弹窗 */}
      {dailyGiftModal && (
        <div
          onClick={() => setDailyGiftModal(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl border border-amber-300/80 bg-white p-6 text-center shadow-2xl dark:border-amber-500/40 dark:bg-slate-900"
          >
            <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-pink-500 text-2xl text-white shadow-lg">
              🎁
            </div>
            <h3 className="text-lg font-black text-stone-900 dark:text-slate-100">
              每日签到补给到账！
            </h3>
            <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
              连续登录第 <b className="text-orange-600">{dailyGiftModal.streak}</b> 天（{dailyGiftModal.dayKey}）
            </p>
            <div className="mt-4 space-y-1.5 rounded-2xl bg-amber-50/80 p-3 text-xs font-bold text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
              <div>🧰 宝箱 ×{dailyGiftModal.chestsAdded}</div>
              <div>📦 基础卡包 ×{dailyGiftModal.basicPacksAdded}</div>
              {dailyGiftModal.bonusPackTitle && (
                <div className="text-pink-600 dark:text-pink-300">✨ {dailyGiftModal.bonusPackTitle}</div>
              )}
            </div>
            <button
              type="button"
              onClick={() => setDailyGiftModal(null)}
              className="mt-5 w-full cursor-pointer rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 py-2.5 text-sm font-extrabold text-white shadow"
            >
              开心收下！
            </button>
          </div>
        </div>
      )}

      {/* 存档继承码预览与二次确认弹窗 */}
      {importPreview?.ok && importPreview.preview && (
        <div
          onClick={() => setImportPreview(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-extrabold text-stone-900 dark:text-slate-100">
                <ShieldAlert className="h-5 w-5 text-orange-500" />
                确认恢复存档？
              </h3>
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              检测到有效存档继承码。覆盖前将自动把你当前的本地进度备份到浏览器，随时可一键还原。
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5 rounded-2xl bg-stone-50 p-3.5 text-xs dark:bg-slate-800/80">
              <div>
                <div className="text-stone-400">积分</div>
                <div className="font-mono text-base font-black text-orange-600">{importPreview.preview.points} pt</div>
              </div>
              <div>
                <div className="text-stone-400">拥有张数</div>
                <div className="font-mono text-base font-black text-stone-900 dark:text-white">{importPreview.preview.ownedCount} 张</div>
              </div>
              <div>
                <div className="text-stone-400">累计抽数</div>
                <div className="font-mono text-base font-black text-stone-900 dark:text-white">{importPreview.preview.totalDraws} 抽</div>
              </div>
              <div>
                <div className="text-stone-400">预估等级</div>
                <div className="font-mono text-base font-black text-purple-600 dark:text-purple-400">Lv.{importPreview.preview.level}</div>
              </div>
            </div>
            <div className="mt-5 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportPreview(null)}
                className="cursor-pointer rounded-xl border border-stone-200 px-4 py-2 text-xs font-bold text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:text-slate-300"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmImport}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-2 text-xs font-extrabold text-white shadow-sm"
              >
                备份旧档并覆盖恢复
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 申请移除 VUP 卡片说明弹窗 */}
      {removalModal && (
        <div
          onClick={() => setRemovalModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-stone-200 bg-white p-6 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-extrabold text-stone-900 dark:text-slate-100">
                申请移除 VUP 卡片
              </h3>
              <button
                type="button"
                onClick={() => setRemovalModal(false)}
                className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="text-xs leading-relaxed text-stone-600 dark:text-slate-300">
              本站为非官方粉丝应援作品，所有 VUP 卡片信息均来自 B 站公开个人资料。如果你是相关创作者本人或版权方且不希望被收录展示，请附带你的 B 站 UID 与身份证明提交移除申请，我们将在核实后第一时间下架。
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRemovalModal(false)}
                className="cursor-pointer rounded-xl border border-stone-200 px-4 py-2 text-xs font-semibold text-stone-600 dark:border-slate-700 dark:text-slate-300"
              >
                关闭
              </button>
              <a
                href="https://github.com/ngamenolife/milky_web/issues/new?title=%E7%94%B3%E8%AF%B7%E7%A7%BB%E9%99%A4VUP%E5%8D%A1%E7%89%87&body=%E8%AF%B7%E6%8F%90%E4%BE%9B%E9%9C%80%E8%A6%81%E7%A7%BB%E9%99%A4%E7%9A%84%20B%E7%AB%99%20UID%20%E4%B8%8E%E8%BA%AB%E4%BB%BD%E8%AF%B4%E6%98%8E%EF%BC%9A"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl bg-orange-500 px-4 py-2 text-xs font-bold text-white hover:bg-orange-600"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                前往 GitHub 提交移除申请
              </a>
            </div>
          </div>
        </div>
      )}

      {/* URL ?gift=XXXXX-... 自动弹窗（即使 Lv.1 新手也能立刻领好友赠卡） */}
      {urlGiftCode && pool.length > 0 && (
        <div
          onClick={() => setUrlGiftCode(null)}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative my-auto w-full max-w-2xl rounded-3xl border border-orange-300/70 bg-white p-5 shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-black text-stone-900 dark:text-white">
                🎁 收到好友赠送的 VUP 实体卡！
              </h3>
              <button
                type="button"
                onClick={() => setUrlGiftCode(null)}
                className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <GiftPanel
              pool={pool}
              cardById={cardById}
              owned={save.owned}
              giftedCards={save.giftedCards || {}}
              giftClaimLog={save.giftClaimLog || []}
              anonId={save.anonId}
              sbOnline={sbOnline}
              isJa={isJa}
              initialClaimCode={urlGiftCode}
              onGiftCreated={() => persistWithTrophyCheck(save, { giftsCreated: 1 })}
              onGiftClaimed={handleGiftClaimed}
            />
          </div>
        </div>
      )}

      {/* 第 3 部分：卡面故事与详情增强弹窗 */}
      {modalCard && (
        <CardDetailModal
          card={modalCard.card}
          indexNo={cardById.get(modalCard.card.id)?.no || 1}
          totalPool={pool.length}
          isNew={modalCard.isNew}
          ownedCount={save.owned[modalCard.card.id] || 0}
          firstObtainedAt={save.firstObtainedAt?.[modalCard.card.id]}
          isFavorite={Boolean(save.favorites?.[modalCard.card.id])}
          isGiftedCard={Boolean(save.giftedCards?.[modalCard.card.id])}
          canGift={save.level >= GACHA_CONFIG.UNLOCK_LEVELS.GIFT_AND_BINDER}
          analytics={getCardAnalytics(modalCard.card, poolAnalytics)}
          isJa={isJa}
          onClose={() => setModalCard(null)}
          onToggleFavorite={toggleFavorite}
          onOpenGiftForCard={(c) => {
            setModalCard(null);
            setGiftPreselectCardId(c.id);
            setTab("gift");
          }}
          onCardPngSaved={() => persistWithTrophyCheck(save, { cardSavesCount: 1 })}
        />
      )}
    </main>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  History,
  Search,
  Sparkles,
  Target,
  Upload,
} from "lucide-react";
import TopNav from "@/components/TopNav";
import { useLocale } from "@/components/LocaleProvider";

type Rarity = "SP" | "LR" | "UR" | "SSR" | "SR" | "R" | "N";

interface VupCard {
  id: string;
  uid: string;
  name: string;
  face: string;
  fans: number;
  room: number;
  guard?: number;
  sign?: string;
  rarity: Rarity;
  isSpecial?: boolean;
  isMilky?: boolean;
}

interface PoolPayload {
  updatedAt: string;
  total: number;
  stats: Record<string, number>;
  cards: VupCard[];
}

interface GachaSave {
  points: number;
  totalDraws: number;
  owned: Record<string, number>;
  history: Array<{ id: string; at: number }>;
}

const SAVE_KEY = "milky_bv_gacha_save_v1";
const TEN_PULL_COST = 100;
const NOMINATE_COST = 500;
const RARITY_ORDER: Rarity[] = ["SP", "LR", "UR", "SSR", "SR", "R", "N"];

const RARITY_META: Record<
  Rarity,
  { label: string; badge: string; cardBg: string; border: string; glow: string; ptBonus: number }
> = {
  SP: {
    label: "SP · 8周年限定",
    badge: "bg-gradient-to-r from-orange-500 via-pink-500 to-amber-400 text-white shadow",
    cardBg:
      "bg-gradient-to-br from-orange-50 via-pink-50 to-amber-100 dark:from-orange-950/70 dark:via-pink-950/60 dark:to-amber-950/70",
    border: "border-orange-400 ring-2 ring-pink-400/70",
    glow: "shadow-[0_0_28px_rgba(249,115,22,0.55)]",
    ptBonus: 88,
  },
  LR: {
    label: "LR",
    badge: "bg-gradient-to-r from-rose-500 via-fuchsia-500 to-indigo-500 text-white",
    cardBg:
      "bg-gradient-to-br from-rose-50 via-fuchsia-50 to-indigo-50 dark:from-rose-950/60 dark:to-indigo-950/60",
    border: "border-fuchsia-400 ring-2 ring-fuchsia-300/60",
    glow: "shadow-[0_0_24px_rgba(217,70,239,0.45)]",
    ptBonus: 50,
  },
  UR: {
    label: "UR",
    badge: "bg-gradient-to-r from-amber-500 to-rose-500 text-white",
    cardBg: "bg-gradient-to-br from-amber-50 to-rose-50 dark:from-amber-950/50 dark:to-rose-950/50",
    border: "border-amber-400",
    glow: "shadow-[0_0_18px_rgba(245,158,11,0.4)]",
    ptBonus: 30,
  },
  SSR: {
    label: "SSR",
    badge: "bg-amber-500 text-white",
    cardBg: "bg-amber-50/80 dark:bg-amber-950/40",
    border: "border-amber-300",
    glow: "shadow-md shadow-amber-200/60 dark:shadow-amber-900/40",
    ptBonus: 20,
  },
  SR: {
    label: "SR",
    badge: "bg-purple-500 text-white",
    cardBg: "bg-purple-50/70 dark:bg-purple-950/30",
    border: "border-purple-300",
    glow: "shadow-sm",
    ptBonus: 14,
  },
  R: {
    label: "R",
    badge: "bg-sky-500 text-white",
    cardBg: "bg-sky-50/70 dark:bg-sky-950/30",
    border: "border-sky-200",
    glow: "shadow-sm",
    ptBonus: 11,
  },
  N: {
    label: "N",
    badge: "bg-stone-500 text-white",
    cardBg: "bg-white dark:bg-slate-900/70",
    border: "border-stone-200 dark:border-slate-700",
    glow: "",
    ptBonus: 10,
  },
};

function fmtFans(n: number) {
  if (!n) return "--";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}万`;
  return n.toLocaleString();
}

function emptySave(): GachaSave {
  return { points: 0, totalDraws: 0, owned: {}, history: [] };
}

export default function BvGachaClient() {
  const { locale } = useLocale();
  const isJa = locale === "ja";

  const [pool, setPool] = useState<VupCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<"milky_up" | "standard">("milky_up");
  const [tab, setTab] = useState<"draw" | "dex" | "history" | "search">("draw");
  const [save, setSave] = useState<GachaSave>(emptySave);
  const [results, setResults] = useState<Array<{ card: VupCard; isNew: boolean }>>([]);
  const [isOpening, setIsOpening] = useState(false);
  const [copied, setCopied] = useState(false);
  const [searchQ, setSearchQ] = useState("");
  const [dexFilter, setDexFilter] = useState<Rarity | "ALL">("ALL");
  const [transferMsg, setTransferMsg] = useState("");
  const [importCode, setImportCode] = useState("");
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const prefix =
      typeof window !== "undefined" && window.location.pathname.startsWith("/milky_web")
        ? "/milky_web"
        : "";
    fetch(`${prefix}/data/bv-gacha-pool.json`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: PoolPayload | null) => {
        if (d?.cards && Array.isArray(d.cards)) setPool(d.cards);
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GachaSave;
        if (parsed && typeof parsed.totalDraws === "number") setSave(parsed);
      }
    } catch {}
  }, []);

  const persistSave = useCallback((next: GachaSave) => {
    setSave(next);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(next));
    } catch {}
  }, []);

  const byRarity = useMemo(() => {
    const map: Record<Rarity, VupCard[]> = { SP: [], LR: [], UR: [], SSR: [], SR: [], R: [], N: [] };
    for (const c of pool) {
      if (map[c.rarity]) map[c.rarity].push(c);
    }
    return map;
  }, [pool]);

  const cardById = useMemo(() => {
    const m = new Map<string, VupCard>();
    for (const c of pool) m.set(c.id, c);
    return m;
  }, [pool]);

  const fireCelebration = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = window.innerWidth;
    canvas.height = window.innerHeight;
    const colors = ["#fb923c", "#f472b6", "#facc15", "#38bdf8", "#c084fc"];
    const parts = Array.from({ length: 90 }, (_, i) => ({
      x: canvas.width / 2 + (Math.random() - 0.5) * 160,
      y: canvas.height * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -6 - Math.random() * 9,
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

  const rollOne = useCallback(
    (guaranteeSrPlus: boolean): VupCard | null => {
      if (pool.length === 0) return null;
      const isUp = banner === "milky_up";
      const weights: Array<[Rarity, number]> = guaranteeSrPlus
        ? [
            ["SP", isUp ? 2.5 : 0.6],
            ["LR", 2.0],
            ["UR", 6.5],
            ["SSR", 24.0],
            ["SR", 65.0],
          ]
        : [
            ["SP", isUp ? 1.5 : 0.3],
            ["LR", 0.5],
            ["UR", 1.5],
            ["SSR", 6.0],
            ["SR", 12.0],
            ["R", 30.0],
            ["N", isUp ? 48.5 : 49.7],
          ];

      const totalW = weights.reduce((s, [, w]) => s + w, 0);
      let r = Math.random() * totalW;
      let pickedRarity: Rarity = "N";
      for (const [rar, w] of weights) {
        r -= w;
        if (r <= 0) {
          pickedRarity = rar;
          break;
        }
      }

      if (isUp && Math.random() < 0.15) {
        const milkyNormal = cardById.get("vup-410741448");
        if (milkyNormal && milkyNormal.rarity === pickedRarity) return milkyNormal;
      }

      const list = byRarity[pickedRarity];
      if (list.length > 0) {
        return list.at(Math.floor(Math.random() * list.length)) || pool.at(0) || null;
      }
      return pool.at(Math.floor(Math.random() * pool.length)) || null;
    },
    [banner, byRarity, cardById, pool]
  );

  const handleDraw = (count: 1 | 10) => {
    if (pool.length === 0 || isOpening) return;
    if (count === 10 && save.points < TEN_PULL_COST) return;

    setIsOpening(true);
    setTimeout(() => {
      const nextOwned = { ...save.owned };
      const drawn: Array<{ card: VupCard; isNew: boolean }> = [];
      let earnedPt = 0;

      for (let i = 0; i < count; i++) {
        const card = rollOne(count === 10 && i === 9);
        if (!card) continue;
        const isNew = !nextOwned[card.id];
        nextOwned[card.id] = (nextOwned[card.id] || 0) + 1;
        earnedPt += RARITY_META[card.rarity].ptBonus;
        drawn.push({ card, isNew });
      }

      const now = Date.now();
      const nextSave: GachaSave = {
        points: save.points - (count === 10 ? TEN_PULL_COST : 0) + earnedPt,
        totalDraws: save.totalDraws + drawn.length,
        owned: nextOwned,
        history: [...drawn.map((d) => ({ id: d.card.id, at: now })), ...save.history].slice(0, 120),
      };

      persistSave(nextSave);
      setResults(drawn);
      setIsOpening(false);
      if (drawn.some((d) => d.card.rarity === "SP" || d.card.rarity === "LR")) {
        fireCelebration();
      }
    }, 240);
  };

  const handleNominate = (card: VupCard) => {
    if (save.points < NOMINATE_COST) return;
    const nextOwned = { ...save.owned };
    const isNew = !nextOwned[card.id];
    nextOwned[card.id] = (nextOwned[card.id] || 0) + 1;
    persistSave({
      points: save.points - NOMINATE_COST,
      totalDraws: save.totalDraws + 1,
      owned: nextOwned,
      history: [{ id: card.id, at: Date.now() }, ...save.history].slice(0, 120),
    });
    setResults([{ card, isNew }]);
    setTab("draw");
    fireCelebration();
  };

  const handleCopyShare = () => {
    if (results.length === 0) return;
    const best = [...results].sort(
      (a, b) => RARITY_ORDER.indexOf(a.card.rarity) - RARITY_ORDER.indexOf(b.card.rarity)
    );
    const lines = best
      .slice(0, 5)
      .map((r) => `[${r.card.rarity}] ${r.card.name} (${fmtFans(r.card.fans)}粉)`)
      .join("\n");
    const text = `🎴 我在 Milky 站 B站VUP抽卡机抽了 ${results.length} 发！（累计 ${save.totalDraws} 抽 / 图鉴 ${Object.keys(save.owned).length}/${pool.length}）\n${lines}\n👉 来试试能不能抽到你的推：https://ngamenolife.github.io/milky_web/gacha`;
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  const handleExportSave = () => {
    const code = btoa(unescape(encodeURIComponent(JSON.stringify(save))));
    navigator.clipboard?.writeText(code).then(() => {
      setTransferMsg(isJa ? "✅ 引き継ぎコードをコピーしました" : "✅ 存档继承码已复制到剪贴板");
      setTimeout(() => setTransferMsg(""), 3000);
    });
  };

  const handleImportSave = () => {
    try {
      const parsed = JSON.parse(decodeURIComponent(escape(atob(importCode.trim())))) as GachaSave;
      if (parsed && typeof parsed.totalDraws === "number" && parsed.owned) {
        persistSave(parsed);
        setImportCode("");
        setTransferMsg(isJa ? "✅ データを復元しました！" : "✅ 存档恢复成功！");
      } else {
        setTransferMsg("❌ 继承码格式无效");
      }
    } catch {
      setTransferMsg("❌ 继承码解析失败");
    }
    setTimeout(() => setTransferMsg(""), 3000);
  };

  const ownedCount = Object.keys(save.owned).length;
  const searchMatches = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    if (!q) return pool.slice(0, 24);
    return pool.filter((c) => c.name.toLowerCase().includes(q) || c.uid.includes(q)).slice(0, 40);
  }, [pool, searchQ]);

  const dexCards = useMemo(() => {
    return pool
      .filter((c) => save.owned[c.id] && (dexFilter === "ALL" || c.rarity === dexFilter))
      .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
  }, [pool, save.owned, dexFilter]);

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50" />
      <TopNav />

      <section className="mb-5 rounded-3xl border border-orange-200/70 bg-white/85 p-5 shadow-sm backdrop-blur-md dark:border-slate-700/60 dark:bg-slate-900/80">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-extrabold text-stone-900 dark:text-slate-100">
              <Sparkles className="h-6 w-6 text-orange-500" />
              {isJa ? "Bilibili VUP ガチャ" : "B站 VUP 抽卡机"}
            </h1>
            <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
              {isJa
                ? `登録VUP ${pool.length}名 · ファン数が多いほど高レア！8周年限定 Milky SP 実装中`
                : `收录 ${pool.length} 名真实 B 站 VUP · 粉丝越多越稀有 · 含 8 周年限定 Milky SP 隐藏卡`}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded-xl bg-orange-50 px-3 py-1.5 font-bold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
              🪙 {save.points} pt
            </span>
            <span className="rounded-xl bg-stone-100 px-3 py-1.5 font-semibold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
              📖 {ownedCount} / {pool.length}
            </span>
            <span className="rounded-xl bg-stone-100 px-3 py-1.5 font-semibold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
              🎲 {save.totalDraws} {isJa ? "回" : "抽"}
            </span>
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

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            {(
              [
                { id: "draw", icon: Sparkles, label: isJa ? "ガチャ" : "抽卡" },
                { id: "dex", icon: BookOpen, label: isJa ? "図鑑" : "图鉴" },
                { id: "search", icon: Search, label: isJa ? "この人いる？/指名" : "查人 / 天井指名" },
                { id: "history", icon: History, label: isJa ? "履歴" : "记录" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex cursor-pointer items-center gap-1 rounded-xl border px-3 py-1.5 transition ${
                  tab === t.id
                    ? "border-orange-400 bg-orange-50 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300"
                    : "border-stone-200 bg-white text-stone-600 hover:bg-stone-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                <t.icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="rounded-3xl border border-stone-100 bg-white/80 p-12 text-center text-sm text-stone-400">
          {isJa ? "VUPカードプールを読み込み中..." : "正在加载 B 站 VUP 卡池..."}
        </div>
      ) : tab === "draw" ? (
        <section className="space-y-5">
          <div className="rounded-3xl border border-orange-200/60 bg-gradient-to-br from-orange-50/80 via-white to-pink-50/70 p-6 text-center shadow-sm dark:border-slate-700 dark:from-slate-900 dark:via-slate-900 dark:to-slate-800">
            <div className="mb-4 inline-flex flex-wrap items-center justify-center gap-2 text-[11px] text-stone-500 dark:text-slate-400">
              <span>SP {banner === "milky_up" ? "1.5%" : "0.3%"}</span>
              <span>· LR 0.5%</span>
              <span>· UR 1.5%</span>
              <span>· SSR 6%</span>
              <span>· SR 12%</span>
              <span>· R 30%</span>
              <span>· N {banner === "milky_up" ? "48.5%" : "49.7%"}</span>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => handleDraw(1)}
                disabled={isOpening || pool.length === 0}
                className="cursor-pointer rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:-translate-y-0.5 active:scale-95 disabled:opacity-50"
              >
                {isOpening
                  ? isJa
                    ? "開封中..."
                    : "撕开卡包中..."
                  : isJa
                    ? "🎴 無料で1回引く (+pt)"
                    : "🎴 免费单抽 (+积分)"}
              </button>
              <button
                type="button"
                onClick={() => handleDraw(10)}
                disabled={isOpening || save.points < TEN_PULL_COST}
                className="cursor-pointer rounded-2xl border-2 border-amber-400 bg-amber-50 px-6 py-3.5 text-sm font-extrabold text-amber-800 shadow-sm transition hover:-translate-y-0.5 hover:bg-amber-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-amber-500/20 dark:text-amber-200"
              >
                ✨ {isJa ? `10連ガチャ (${TEN_PULL_COST}pt / SR以上確定)` : `十连抽 (${TEN_PULL_COST}pt · 保底SR+)`}
              </button>
            </div>

            {results.length > 0 && (
              <div className="mt-4 flex justify-center">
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
              </div>
            )}
          </div>

          {results.length > 0 && (
            <div
              className={`grid gap-3 ${
                results.length === 1
                  ? "mx-auto max-w-sm grid-cols-1"
                  : "grid-cols-2 sm:grid-cols-3 md:grid-cols-5"
              }`}
            >
              {results.map(({ card, isNew }, idx) => {
                const meta = RARITY_META[card.rarity];
                return (
                  <div
                    key={`${card.id}-${idx}`}
                    className={`relative flex flex-col items-center rounded-2xl border p-4 text-center transition duration-300 hover:-translate-y-1 ${meta.cardBg} ${meta.border} ${meta.glow}`}
                  >
                    {isNew && (
                      <span className="absolute top-2 right-2 rounded-full bg-emerald-500 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        NEW
                      </span>
                    )}
                    <span className={`mb-2 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${meta.badge}`}>
                      {meta.label}
                    </span>
                    <img
                      src={card.face}
                      alt={card.name}
                      referrerPolicy="no-referrer"
                      className="h-20 w-20 rounded-full border-2 border-white object-cover shadow-md"
                    />
                    <h3 className="mt-2.5 line-clamp-1 text-sm font-extrabold text-stone-900 dark:text-slate-100">
                      {card.name}
                    </h3>
                    <div className="mt-0.5 font-mono text-xs text-stone-500 dark:text-slate-400">
                      {fmtFans(card.fans)} {isJa ? "フォロワー" : "粉丝"}
                    </div>
                    {card.isSpecial && (
                      <p className="mt-1.5 text-[11px] font-medium text-orange-600 dark:text-orange-300">
                        {card.sign}
                      </p>
                    )}
                    <div className="mt-2.5 flex items-center gap-2.5 text-[11px] font-semibold">
                      <a
                        href={`https://space.bilibili.com/${card.uid}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-orange-600 hover:underline dark:text-orange-400"
                      >
                        B站 <ExternalLink className="h-3 w-3" />
                      </a>
                      <a
                        href={`https://danmakus.com/channel/${card.uid}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-0.5 text-sky-600 hover:underline dark:text-sky-400"
                      >
                        弹幕站 <ExternalLink className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : tab === "dex" ? (
        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
              {(["ALL", ...RARITY_ORDER] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setDexFilter(r)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 ${
                    dexFilter === r
                      ? "bg-orange-500 text-white"
                      : "bg-white text-stone-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {r}
                </button>
              ))}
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
                <Upload className="h-3.5 w-3.5" /> 恢复
              </button>
            </div>
          </div>

          {transferMsg && <div className="text-xs font-semibold text-orange-600">{transferMsg}</div>}

          {dexCards.length === 0 ? (
            <div className="rounded-3xl border border-stone-100 bg-white/80 p-10 text-center text-sm text-stone-400">
              还没有解锁该稀有度的图鉴，快去抽几发试试手气吧！
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {dexCards.map((card) => {
                const meta = RARITY_META[card.rarity];
                return (
                  <a
                    key={card.id}
                    href={`https://space.bilibili.com/${card.uid}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`flex flex-col items-center rounded-2xl border p-3 text-center transition hover:-translate-y-0.5 ${meta.cardBg} ${meta.border}`}
                  >
                    <span className={`mb-1.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                      {card.rarity} · ×{save.owned[card.id]}
                    </span>
                    <img
                      src={card.face}
                      alt={card.name}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-full object-cover"
                    />
                    <div className="mt-2 line-clamp-1 text-xs font-bold text-stone-800 dark:text-slate-100">
                      {card.name}
                    </div>
                    <div className="font-mono text-[11px] text-stone-500">{fmtFans(card.fans)}</div>
                  </a>
                );
              })}
            </div>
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

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {searchMatches.map((card) => {
              const meta = RARITY_META[card.rarity];
              const own = save.owned[card.id] || 0;
              return (
                <div
                  key={card.id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/85 p-3 dark:border-slate-700 dark:bg-slate-900/75"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src={card.face}
                      alt={card.name}
                      referrerPolicy="no-referrer"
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
                        UID {card.uid} · {fmtFans(card.fans)}粉 {own > 0 ? `· 已拥有×${own}` : ""}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={save.points < NOMINATE_COST}
                    onClick={() => handleNominate(card)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <Target className="h-3.5 w-3.5" /> 指名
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
            <div className="divide-y divide-stone-100 dark:divide-slate-800">
              {save.history.slice(0, 50).map((h, i) => {
                const c = cardById.get(h.id);
                if (!c) return null;
                const meta = RARITY_META[c.rarity];
                return (
                  <div key={`${h.id}-${i}`} className="flex items-center justify-between py-2.5 text-xs">
                    <div className="flex items-center gap-2.5">
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                        {c.rarity}
                      </span>
                      <span className="font-bold text-stone-800 dark:text-slate-100">{c.name}</span>
                      <span className="text-stone-400">{fmtFans(c.fans)}粉</span>
                    </div>
                    <span className="font-mono text-[11px] text-stone-400">
                      {new Date(h.at).toLocaleTimeString()}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

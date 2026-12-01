"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Check,
  Copy,
  Download,
  ExternalLink,
  Heart,
  History,
  Search,
  Sparkles,
  Target,
  Upload,
  X,
} from "lucide-react";
import TopNav from "@/components/TopNav";
import GachaBinder from "@/components/GachaBinder";
import { useLocale } from "@/components/LocaleProvider";
import { playPackChargeSfx, playPackRevealSfx, playPingSfx } from "@/lib/gachaSfx";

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
  favorites?: Record<string, boolean>;
  binderUnlocked?: string[];
  binderSlots?: Record<string, Record<number, string>>;
  history: Array<{ id: string; at: number }>;
}

const SAVE_KEY = "milky_bv_gacha_save_v1";
const SB_GACHA_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const SB_GACHA_KEY = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
const TEN_PULL_COST = 100;
const NOMINATE_COST = 500;
const REQUEST_VUP_COST = 2000;
const RARITY_ORDER: Rarity[] = ["SP", "LR", "UR", "SSR", "SR", "R", "N"];

const RARITY_META: Record<
  Rarity,
  {
    label: string;
    frame: string;
    badge: string;
    line: string;
    footer: string;
    packBg: string;
    packGlow: string;
    ptBonus: number;
  }
> = {
  SP: {
    label: "SP",
    frame: "from-orange-400 via-pink-500 to-amber-400",
    badge: "bg-gradient-to-br from-orange-500 via-pink-500 to-amber-400 text-white",
    line: "bg-gradient-to-r from-orange-400 via-pink-500 to-amber-400",
    footer: "bg-gradient-to-r from-orange-500 via-pink-500 to-amber-500 text-white",
    packBg: "from-orange-500 via-pink-600 to-amber-600",
    packGlow: "rgba(249,115,22,0.85)",
    ptBonus: 88,
  },
  LR: {
    label: "LR",
    frame: "from-rose-500 via-fuchsia-500 to-indigo-500",
    badge: "bg-gradient-to-br from-rose-500 via-fuchsia-500 to-indigo-500 text-white",
    line: "bg-gradient-to-r from-rose-500 via-fuchsia-500 to-indigo-500",
    footer: "bg-gradient-to-r from-rose-500 via-fuchsia-600 to-indigo-600 text-white",
    packBg: "from-rose-600 via-fuchsia-700 to-indigo-900",
    packGlow: "rgba(217,70,239,0.85)",
    ptBonus: 50,
  },
  UR: {
    label: "UR",
    frame: "from-amber-400 via-orange-500 to-rose-500",
    badge: "bg-gradient-to-br from-amber-400 to-rose-500 text-white",
    line: "bg-gradient-to-r from-amber-400 to-rose-500",
    footer: "bg-gradient-to-r from-amber-500 to-rose-500 text-white",
    packBg: "from-amber-500 via-orange-600 to-rose-800",
    packGlow: "rgba(245,158,11,0.8)",
    ptBonus: 30,
  },
  SSR: {
    label: "SSR",
    frame: "from-yellow-300 via-amber-400 to-yellow-500",
    badge: "bg-gradient-to-br from-amber-400 to-yellow-600 text-white",
    line: "bg-amber-400",
    footer: "bg-amber-500 text-white",
    packBg: "from-amber-500 via-yellow-600 to-amber-900",
    packGlow: "rgba(251,191,36,0.8)",
    ptBonus: 20,
  },
  SR: {
    label: "SR",
    frame: "from-violet-400 via-purple-500 to-fuchsia-400",
    badge: "bg-gradient-to-br from-violet-500 to-purple-600 text-white",
    line: "bg-purple-500",
    footer: "bg-gradient-to-r from-violet-500 to-purple-600 text-white",
    packBg: "from-purple-600 via-violet-700 to-purple-950",
    packGlow: "rgba(168,85,247,0.8)",
    ptBonus: 14,
  },
  R: {
    label: "R",
    frame: "from-sky-300 via-blue-400 to-cyan-400",
    badge: "bg-gradient-to-br from-sky-400 to-blue-600 text-white",
    line: "bg-sky-400",
    footer: "bg-gradient-to-r from-sky-500 to-blue-500 text-white",
    packBg: "from-sky-500 via-blue-700 to-slate-900",
    packGlow: "rgba(56,189,248,0.75)",
    ptBonus: 11,
  },
  N: {
    label: "N",
    frame: "from-stone-300 via-slate-300 to-stone-400",
    badge: "bg-stone-500 text-white",
    line: "bg-stone-300",
    footer: "bg-stone-500 text-white",
    packBg: "from-slate-500 via-slate-700 to-slate-900",
    packGlow: "rgba(148,163,184,0.65)",
    ptBonus: 10,
  },
};

function fmtFans(n: number, isJa: boolean) {
  if (!n) return "--";
  if (n >= 10000) return `${(n / 10000).toFixed(1)}${isJa ? "万人" : "万"}`;
  return `${n.toLocaleString()}${isJa ? "人" : ""}`;
}

function emptySave(): GachaSave {
  return { points: 0, totalDraws: 0, owned: {}, favorites: {}, history: [] };
}

/* 3D TCG 实体卡面组件（1:1 还原参考图风格 + 鼠标 3D 视差倾斜） */
function TcgCard({
  card,
  indexNo,
  totalPool,
  isNew,
  isJa,
  compact = false,
  onClick,
}: {
  card: VupCard;
  indexNo: number;
  totalPool: number;
  isNew?: boolean;
  isJa: boolean;
  compact?: boolean;
  onClick?: () => void;
}) {
  const meta = RARITY_META[card.rarity];
  const [tilt, setTilt] = useState({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const onMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: (0.5 - py) * 16,
      ry: (px - 0.5) * 16,
      gx: px * 100,
      gy: py * 100,
      active: true,
    });
  };

  const resetTilt = () => setTilt({ rx: 0, ry: 0, gx: 50, gy: 50, active: false });

  const noStr = String(indexNo).padStart(4, "0");

  return (
    <div
      onClick={onClick}
      onMouseMove={onMove}
      onMouseLeave={resetTilt}
      style={({ "--gx": `${tilt.gx}%`, "--gy": `${tilt.gy}%`, transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.active ? 1.02 : 1})`,
        transition: tilt.active ? "transform 80ms ease-out" : "transform 320ms cubic-bezier(0.22,1,0.36,1)", } as React.CSSProperties)}
      className={`gacha-holo-card gacha-r-${card.rarity} relative select-none rounded-[20px] bg-gradient-to-br p-[5px] shadow-xl ${meta.frame} ${
        onClick ? "cursor-pointer" : ""
      }`}
    >
      {/* 宝可梦级稀有度全息层 */}
      <div className="gacha-foil pointer-events-none absolute inset-0 z-20 rounded-[20px]" />
      <div className="gacha-glint pointer-events-none absolute inset-0 z-20 rounded-[20px]" />
      {/* 全息反光层 */}
      <div
        className="pointer-events-none absolute inset-0 z-20 rounded-[20px] transition-opacity duration-200"
        style={{
          opacity: tilt.active ? 0.35 : 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.9), transparent 60%)`,
        }}
      />

      {/* 卡片白色主体 */}
      <div className="relative flex h-full flex-col overflow-hidden rounded-[16px] bg-white text-stone-900">
        {/* 顶部栏：名字 + 稀有度方标 */}
        <div className={`flex items-center justify-between gap-2 ${compact ? "px-2.5 pt-2 pb-1.5" : "px-4 pt-3 pb-2"}`}>
          <h3 className={`truncate font-extrabold tracking-tight ${compact ? "text-xs" : "text-base"}`}>
            {card.name}
          </h3>
          <span
            className={`shrink-0 rounded-md font-black tracking-wide shadow-sm ${meta.badge} ${
              compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs"
            }`}
          >
            {meta.label}
          </span>
        </div>

        {/* 主视觉方形大图 + 右上角红标 NEW */}
        <div className={`relative ${compact ? "px-2.5" : "px-4"}`}>
          <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-100">
            <img
              src={card.face}
              alt={card.name}
              referrerPolicy="no-referrer"
              className="h-full w-full object-cover"
            />
            {isNew && (
              <span
                className={`absolute top-2 right-2 rounded bg-rose-600 font-black tracking-wider text-white shadow ${
                  compact ? "px-1.5 py-0.5 text-[9px]" : "px-2 py-0.5 text-[11px]"
                }`}
              >
                NEW
              </span>
            )}
            {card.isSpecial && (
              <span className="absolute bottom-2 left-2 rounded-full bg-gradient-to-r from-orange-500 to-pink-500 px-2 py-0.5 text-[10px] font-bold text-white shadow">
                🎂 8周年限定
              </span>
            )}
          </div>
        </div>

        {/* 分类与 UID + 简介 */}
        {!compact && (
          <div className="px-4 pt-2.5">
            <div className="flex items-center justify-between text-[11px] text-stone-500">
              <span className="font-semibold text-stone-600">
                {card.isSpecial ? "8th Anniversary SP" : "Bilibili · VUP"}
              </span>
              <span className="font-mono">UID:{card.uid}</span>
            </div>
            <p className="mt-1.5 line-clamp-2 min-h-[2.4em] text-xs leading-relaxed text-stone-700">
              {card.sign || (isJa ? "Bilibiliで活躍中のバーチャルUP主。" : "活跃于 Bilibili 虚拟主播区的宝藏 VUP。")}
            </p>
          </div>
        )}

        {/* 稀有度色分割线 + 大号粉丝数 */}
        <div className={`${compact ? "px-2.5 pt-2 pb-1.5" : "px-4 pt-2.5 pb-3"}`}>
          <div className={`h-[2px] w-full rounded-full ${meta.line}`} />
          <div className="mt-1.5 flex items-end justify-between">
            <span className={`leading-tight text-stone-500 ${compact ? "text-[10px]" : "text-[11px]"}`}>
              {isJa ? "フォロワー" : "B站粉丝数"}
            </span>
            <span className={`font-mono font-black tracking-tight text-stone-900 ${compact ? "text-sm" : "text-2xl"}`}>
              {fmtFans(card.fans, isJa)}
            </span>
          </div>
        </div>

        {/* 底部稀有度编号条 */}
        <div
          className={`mt-auto flex items-center justify-between font-bold ${meta.footer} ${
            compact ? "px-2.5 py-1 text-[9px]" : "px-4 py-1.5 text-[11px]"
          }`}
        >
          <span>🎴 B站VUPガチャ</span>
          <span className="font-mono">
            {card.rarity} · No.{noStr} / {totalPool}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function BvGachaClient() {
  const { locale } = useLocale();
  const isJa = locale === "ja";

  const [pool, setPool] = useState<VupCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<"milky_up" | "standard">("milky_up");
  const [tab, setTab] = useState<"draw" | "binder" | "dex" | "history" | "search">("draw");
  const [save, setSave] = useState<GachaSave>(emptySave);
  const [results, setResults] = useState<Array<{ card: VupCard; isNew: boolean }>>([]);
  const [packStage, setPackStage] = useState<"idle" | "charging" | "burst">("idle");
  const [packRarity, setPackRarity] = useState<Rarity>("SR");
  const [pendingResults, setPendingResults] = useState<Array<{ card: VupCard; isNew: boolean }>>([]);
  const [modalCard, setModalCard] = useState<{ card: VupCard; isNew?: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const [muted, setMuted] = useState(false);
  useEffect(() => { try { setMuted(localStorage.getItem("milky_gacha_muted") === "1"); } catch {} }, []);
  const toggleMute = () => setMuted((m) => { const n = !m; try { localStorage.setItem("milky_gacha_muted", n ? "1" : "0"); } catch {} if (!n) playPingSfx(); return n; });
  const [searchQ, setSearchQ] = useState("");
  const [dexFilter, setDexFilter] = useState<Rarity | "ALL" | "FAV">("ALL");
  const [transferMsg, setTransferMsg] = useState("");
  const [importCode, setImportCode] = useState("");
  const [reqInput, setReqInput] = useState("");
  const [reqLoading, setReqLoading] = useState(false);
  const [reqMsg, setReqMsg] = useState("");

  const handleRequestVup = async () => {
    const q = reqInput.trim();
    if (!q || reqLoading || !SB_GACHA_URL) return;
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
    setReqMsg("⏳ 正在向 B 站抓取数据并制作实体卡...");
    try {
      const res = await fetch(`${SB_GACHA_URL}/functions/v1/add-vup`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: q }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d?.ok || !d?.card) {
        setReqMsg("❌ " + (d?.error || "抓取失败，未扣除积分"));
      } else {
        const nc = d.card as VupCard;
        const dup = pool.find((x) => x.uid === nc.uid || x.id === nc.id);
        if (dup) {
          setReqMsg(`ℹ️ [${dup.rarity}] ${dup.name} 已在卡池中，未扣除积分！`);
          setModalCard({ card: dup });
        } else {
          setPool((prev) => [nc, ...prev]);
          const nextOwned = { ...save.owned, [nc.id]: (save.owned[nc.id] || 0) + 1 };
          persistSave({
            ...save,
            points: Math.max(0, save.points - REQUEST_VUP_COST),
            owned: nextOwned,
          });
          setReqInput("");
          setReqMsg(`🎉 花费 ${REQUEST_VUP_COST} pt 成功收录 [${nc.rarity}] ${nc.name}！已赠予你 1 张并加入全站卡池！`);
          setModalCard({ card: nc, isNew: true });
          fireCelebration();
        }
      }
    } catch {
      setReqMsg("❌ 网络异常，未扣除积分，请稍后再试");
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
        const baseCards: VupCard[] = d?.cards && Array.isArray(d.cards) ? d.cards : [];
        if (SB_GACHA_URL && SB_GACHA_KEY) {
          fetch(`${SB_GACHA_URL}/rest/v1/custom_vups?select=*`, {
            headers: { apikey: SB_GACHA_KEY, Authorization: `Bearer ${SB_GACHA_KEY}` },
          })
            .then((r) => (r.ok ? r.json() : []))
            .then((rows) => {
              if (!Array.isArray(rows) || rows.length === 0) { setPool(baseCards); return; }
              const map = new Map(baseCards.map((x) => [x.id, x]));
              for (const r of rows) {
                if (!r?.uid || !r?.name) continue;
                const id = `vup-${r.uid}`;
                map.set(id, { id, uid: String(r.uid), name: String(r.name), face: String(r.face || ""), fans: Number(r.fans || 0), room: Number(r.room || 0), sign: String(r.sign || ""), rarity: (r.rarity || "N") as Rarity });
              }
              setPool([...map.values()]);
            })
            .catch(() => setPool(baseCards));
        } else {
          setPool(baseCards);
        }
      })
      .catch(() => {})
      .finally(() => setLoading(false));

    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as GachaSave;
        if (parsed && typeof parsed.totalDraws === "number") {
          setSave({ ...emptySave(), ...parsed, favorites: parsed.favorites || {} });
        }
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
    for (const c of pool) if (map[c.rarity]) map[c.rarity].push(c);
    return map;
  }, [pool]);

  const cardById = useMemo(() => {
    const m = new Map<string, { card: VupCard; no: number }>();
    pool.forEach((c, i) => m.set(c.id, { card: c, no: i + 1 }));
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
        const milkyNormal = cardById.get("vup-410741448")?.card;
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

  const finishPackReveal = useCallback(
    (drawn: Array<{ card: VupCard; isNew: boolean }>) => {
      if (packTimerRef.current) window.clearTimeout(packTimerRef.current);
      const topR = drawn.reduce<Rarity>((b, cur) => (RARITY_ORDER.indexOf(cur.card.rarity) < RARITY_ORDER.indexOf(b) ? cur.card.rarity : b), "N");
      playPackRevealSfx(topR, muted);
      setPackStage("burst");
      window.setTimeout(() => {
        setResults(drawn);
        setPackStage("idle");
        if (drawn.some((d) => ["SP", "LR", "UR"].includes(d.card.rarity))) {
          fireCelebration();
        }
      }, 220);
    },
    [fireCelebration, muted]
  );

  const handleDraw = (count: 1 | 10) => {
    if (pool.length === 0 || packStage !== "idle") return;
    if (count === 10 && save.points < TEN_PULL_COST) return;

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

    const bestRarity = drawn.reduce<Rarity>(
      (best, cur) => (RARITY_ORDER.indexOf(cur.card.rarity) < RARITY_ORDER.indexOf(best) ? cur.card.rarity : best),
      "N"
    );

    const now = Date.now();
    persistSave({
      ...save,
      points: save.points - (count === 10 ? TEN_PULL_COST : 0) + earnedPt,
      totalDraws: save.totalDraws + drawn.length,
      owned: nextOwned,
      history: [...drawn.map((d) => ({ id: d.card.id, at: now })), ...save.history].slice(0, 120),
    });

    setPendingResults(drawn);
    setPackRarity(bestRarity);
    setPackStage("charging");
    playPackChargeSfx(bestRarity, muted);
    const durMap: Record<Rarity, number> = { N: 650, R: 700, SR: 950, SSR: 1300, UR: 1650, LR: 1900, SP: 2100 };
    packTimerRef.current = window.setTimeout(() => finishPackReveal(drawn), durMap[bestRarity] || 1000);
  };

  const toggleFavorite = (cardId: string) => {
    const nextFav = { ...(save.favorites || {}) };
    if (nextFav[cardId]) delete nextFav[cardId];
    else nextFav[cardId] = true;
    persistSave({ ...save, favorites: nextFav });
  };

  const handleNominate = (card: VupCard) => {
    if (save.points < NOMINATE_COST) return;
    const nextOwned = { ...save.owned };
    const isNew = !nextOwned[card.id];
    nextOwned[card.id] = (nextOwned[card.id] || 0) + 1;
    persistSave({
      ...save,
      points: save.points - NOMINATE_COST,
      totalDraws: save.totalDraws + 1,
      owned: nextOwned,
      history: [{ id: card.id, at: Date.now() }, ...save.history].slice(0, 120),
    });
    const drawn = [{ card, isNew }];
    setTab("draw");
    setPendingResults(drawn);
    setPackRarity(card.rarity);
    setPackStage("charging");
    playPackChargeSfx(card.rarity, muted);
    packTimerRef.current = window.setTimeout(() => finishPackReveal(drawn), 900);
  };

  const handleCopyShare = () => {
    if (results.length === 0) return;
    const best = [...results].sort(
      (a, b) => RARITY_ORDER.indexOf(a.card.rarity) - RARITY_ORDER.indexOf(b.card.rarity)
    );
    const lines = best
      .slice(0, 5)
      .map((r) => `[${r.card.rarity}] ${r.card.name} (${fmtFans(r.card.fans, false)}粉)`)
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
        persistSave({ ...emptySave(), ...parsed, favorites: parsed.favorites || {} });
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
      .filter((c) => {
        if (!save.owned[c.id]) return false;
        if (dexFilter === "FAV") return Boolean(save.favorites?.[c.id]);
        return dexFilter === "ALL" || c.rarity === dexFilter;
      })
      .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity));
  }, [pool, save.owned, save.favorites, dexFilter]);

  const packMeta = RARITY_META[packRarity];

  return (
    <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">
      <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 z-50" />
      <TopNav />

      {/* 全屏实体卡包过场动画（7 档稀有度阶梯演出） */}

      {packStage !== "idle" && (

        <div

          onClick={() => finishPackReveal(pendingResults)}

          className={`gacha-stage-${packRarity} fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden bg-gradient-to-br ${packMeta.packBg} transition-opacity duration-200 ${

            packStage === "burst" ? "opacity-0" : "opacity-100"

          }`}

        >

          {/* SSR 以上：全屏旋转圣光射线 */}

          {["SSR", "UR", "LR", "SP"].includes(packRarity) && (

            <div className="gacha-sunburst pointer-events-none absolute h-[140vmax] w-[140vmax] opacity-80" />

          )}

          {/* LR / SP 顶配：双层反向圣光射线 */}

          {["LR", "SP"].includes(packRarity) && (

            <div className="gacha-sunburst-rev pointer-events-none absolute h-[120vmax] w-[120vmax] opacity-90" />

          )}

          {/* 扩散光环（越高稀有度越多层） */}

          <div className="gacha-ring pointer-events-none absolute h-[380px] w-[380px] rounded-full border-2 border-white/30" />

          {["SR", "SSR", "UR", "LR", "SP"].includes(packRarity) && (

            <div className="gacha-ring pointer-events-none absolute h-[580px] w-[580px] rounded-full border-2 border-white/20" style={{ animationDelay: "0.22s" }} />

          )}

          {["UR", "LR", "SP"].includes(packRarity) && (

            <div className="gacha-ring pointer-events-none absolute h-[780px] w-[780px] rounded-full border-2 border-amber-200/40" style={{ animationDelay: "0.42s" }} />

          )}

          {/* 高稀有度预告大字 */}

          {["SSR", "UR", "LR", "SP"].includes(packRarity) && (

            <div className="gacha-banner-pop relative z-20 mb-6 rounded-full border border-white/40 bg-black/30 px-5 py-1.5 text-sm font-black tracking-widest text-white shadow-lg backdrop-blur-md">

              {packRarity === "SP"

                ? "🎂 SP · 8周年限定橘猫降临！"

                : packRarity === "LR"

                  ? "⚡ LR · 传说级 VUP 降临！"

                  : packRarity === "UR"

                    ? "🌈 UR · 彩光升格爆发！"

                    : "✨ SSR · 耀金闪耀！"}

            </div>

          )}

          {/* 实体银白卡包 */}

          <div

            className="gacha-pack-box relative z-10 flex h-[320px] w-[196px] flex-col items-center justify-center rounded-sm bg-gradient-to-br from-white via-slate-100 to-slate-200 shadow-2xl"

            style={{

              boxShadow: `0 0 ${["LR", "SP"].includes(packRarity) ? "90px" : "48px"} ${packMeta.packGlow}, inset 0 0 24px rgba(255,255,255,0.9)`,

              clipPath:

                "polygon(0% 2%, 5% 0%, 10% 2%, 15% 0%, 20% 2%, 25% 0%, 30% 2%, 35% 0%, 40% 2%, 45% 0%, 50% 2%, 55% 0%, 60% 2%, 65% 0%, 70% 2%, 75% 0%, 80% 2%, 85% 0%, 90% 2%, 95% 0%, 100% 2%, 100% 98%, 95% 100%, 90% 98%, 85% 100%, 80% 98%, 75% 100%, 70% 98%, 65% 100%, 60% 98%, 55% 100%, 50% 98%, 45% 100%, 40% 98%, 35% 100%, 30% 98%, 25% 100%, 20% 98%, 15% 100%, 10% 98%, 5% 100%, 0% 98%)",

            }}

          >

            <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-transparent via-white/75 to-transparent opacity-85" />

            <div className="relative z-10 flex flex-col items-center px-3 text-center">
              <div className={`mb-3 flex h-20 w-24 items-center justify-center rounded-2xl shadow-lg ${packRarity === "SP" ? "bg-gradient-to-br from-orange-400 via-pink-500 to-amber-400" : "bg-gradient-to-br from-pink-500 to-sky-400"}`}>
                <svg viewBox="0 0 64 56" className="h-14 w-16 text-white drop-shadow" fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 6 L26 14 M46 6 L38 14" />
                  <rect x="6" y="14" width="52" height="34" rx="9" fill="currentColor" fillOpacity="0.16" />
                  <path d="M20 27 L25 30 L20 33 M44 27 L39 30 L44 33" />
                  <path d="M27 37 Q32 41 37 37" />
                </svg>
              </div>
              <div className="text-sm font-black tracking-tight text-stone-900">BILIBILI VUP</div>
              <div className="mt-0.5 text-[11px] font-bold text-pink-500">{packRarity === "SP" ? "🎂 8周年限定橘猫包" : "小电视 VUP 盲盒"}</div>
              <div className="mt-2 rounded-full bg-stone-900/10 px-2.5 py-0.5 font-mono text-[9px] font-bold tracking-widest text-stone-500">MILKY · 2233 EDITION</div>
            </div>
          </div>

          {/* 撕开瞬间全屏白金闪爆 */}

          {packStage === "burst" && (

            <div className="pointer-events-none fixed inset-0 z-30 bg-white/90" />

          )}

          <p className="relative z-20 mt-8 animate-pulse text-xs font-bold tracking-widest text-white/85">

            {isJa ? "タップして今すぐ開封..." : "点击屏幕立刻撕开卡包..."}

          </p>

        </div>

      )}

      {/* 顶部栏 */}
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

          <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold">
            {(
              [
                { id: "draw", icon: Sparkles, label: isJa ? "ガチャ" : "抽卡" },
                { id: "binder", icon: BookOpen, label: isJa ? "バインダー" : "卡册" },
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
        <section className="space-y-6">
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
                disabled={packStage !== "idle" || pool.length === 0}
                className="cursor-pointer rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 px-7 py-3.5 text-sm font-extrabold text-white shadow-lg shadow-orange-500/25 transition hover:-translate-y-0.5 active:scale-95 disabled:opacity-50"
              >
                {isJa ? "🎴 無料で1回引く (+pt)" : "🎴 免费单抽 (+积分)"}
              </button>
              <button
                type="button"
                onClick={() => handleDraw(10)}
                disabled={packStage !== "idle" || save.points < TEN_PULL_COST}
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

          {/* 单抽：大图实体 TCG 卡片 + 下方胶囊按钮与收藏爱心 */}
          {results.length === 1 && (
            <div className="mx-auto flex max-w-[320px] flex-col items-center">
              <div className="w-full">
                <TcgCard
                  card={results[0].card}
                  indexNo={cardById.get(results[0].card.id)?.no || 1}
                  totalPool={pool.length}
                  isNew={results[0].isNew}
                  isJa={isJa}
                />
              </div>
              <div className="mt-4 flex w-full items-center justify-center gap-2.5">
                <a
                  href={`https://space.bilibili.com/${results[0].card.uid}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-stone-100 px-5 py-2.5 text-xs font-bold text-stone-800 shadow-sm transition hover:bg-stone-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700"
                >
                  <span className="inline-block h-2.5 w-2.5 rounded-full bg-pink-500" />
                  {isJa ? "チャンネルを見る" : "去 B 站主页"}
                </a>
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

          {/* 十连：紧凑 TCG 卡面网格，点击任意一张放大欣赏 3D 实体卡 */}
          {results.length > 1 && (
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
          )}
        </section>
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
                  onClick={() => setDexFilter(r)}
                  className={`cursor-pointer rounded-lg px-2.5 py-1 ${
                    dexFilter === r
                      ? "bg-orange-500 text-white"
                      : "bg-white text-stone-600 dark:bg-slate-800 dark:text-slate-300"
                  }`}
                >
                  {r === "FAV" ? "❤️ 收藏" : r}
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
              还没有解锁该分类的图鉴，快去抽几发试试手气吧！
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-5">
              {dexCards.map((card) => (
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
            <div className="mb-2 text-xs font-bold text-orange-800 dark:text-orange-300">
              ✨ 没找到你的推？输入 B 站 UID / 空间链接 / 昵称，实时抓取并做成实体卡收录进全站卡池！
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                value={reqInput}
                onChange={(e) => setReqInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleRequestVup()}
                placeholder="例如：410741448 或 https://space.bilibili.com/410741448 或 VUP昵称"
                className="min-w-[220px] flex-1 rounded-xl border border-orange-200 bg-white px-3 py-2 text-xs outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800"
              />
              <button
                type="button"
                disabled={reqLoading || !reqInput.trim() || save.points < REQUEST_VUP_COST}
                onClick={handleRequestVup}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-4 py-2 text-xs font-bold text-white shadow-sm transition hover:opacity-95 disabled:opacity-45"
              >
                {reqLoading ? "抓取制卡中..." : `➕ 收录成卡 (${REQUEST_VUP_COST}pt)`}
              </button>
            </div>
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
                        UID {card.uid} · {fmtFans(card.fans, false)}粉 {own > 0 ? `· 已拥有×${own}` : ""}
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
                const entry = cardById.get(h.id);
                if (!entry) return null;
                const c = entry.card;
                const meta = RARITY_META[c.rarity];
                return (
                  <div
                    key={`${h.id}-${i}`}
                    onClick={() => setModalCard({ card: c })}
                    className="flex cursor-pointer items-center justify-between py-2.5 text-xs hover:bg-stone-50/60 dark:hover:bg-slate-800/40"
                  >
                    <div className="flex items-center gap-2.5">
                      <span className={`rounded px-2 py-0.5 text-[10px] font-bold ${meta.badge}`}>
                        {c.rarity}
                      </span>
                      <span className="font-bold text-stone-800 dark:text-slate-100">{c.name}</span>
                      <span className="text-stone-400">{fmtFans(c.fans, false)}粉</span>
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

      {/* 点击十连/图鉴卡片时的大图 3D 实体卡详情弹窗 */}
      {modalCard && (
        <div
          onClick={() => setModalCard(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div onClick={(e) => e.stopPropagation()} className="relative w-full max-w-[320px]">
            <button
              type="button"
              onClick={() => setModalCard(null)}
              className="absolute -top-10 right-0 cursor-pointer rounded-full bg-white/15 p-1.5 text-white hover:bg-white/25"
            >
              <X className="h-5 w-5" />
            </button>
            <TcgCard
              card={modalCard.card}
              indexNo={cardById.get(modalCard.card.id)?.no || 1}
              totalPool={pool.length}
              isNew={modalCard.isNew}
              isJa={isJa}
            />
            <div className="mt-4 flex items-center justify-center gap-2.5">
              <a
                href={`https://space.bilibili.com/${modalCard.card.uid}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-white px-5 py-2.5 text-xs font-bold text-stone-900 shadow"
              >
                <ExternalLink className="h-3.5 w-3.5 text-pink-500" />
                {isJa ? "チャンネルを見る" : "去 B 站主页"}
              </a>
              <button
                type="button"
                onClick={() => toggleFavorite(modalCard.card.id)}
                className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white text-stone-700 shadow"
              >
                <Heart
                  className={`h-4 w-4 ${
                    save.favorites?.[modalCard.card.id] ? "fill-rose-500 text-rose-500" : ""
                  }`}
                />
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

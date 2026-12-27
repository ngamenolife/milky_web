"use client";

import { useMemo, useState } from "react";
import { Lock, Plus, Search, Sparkles, Trash2, Wand2, X } from "lucide-react";
import { playPingSfx } from "@/lib/gachaSfx";
import { FACE_FALLBACK_URL, sanitizeDisplayText, sanitizeFaceUrl } from "@/lib/gachaSafety";

export type BinderRarity = "SP" | "LR" | "UR" | "SSR" | "SR" | "R" | "N";

export interface BinderCard {
  id: string;
  uid: string;
  name: string;
  face: string;
  fans: number;
  rarity: BinderRarity;
  isSpecial?: boolean;
}

interface BinderTier {
  id: "3x3" | "4x4" | "6x6" | "9x9";
  cols: number;
  slots: number;
  cost: number;
  nameZh: string;
  nameJa: string;
  descZh: string;
  gridCls: string;
}

const BINDER_TIERS: BinderTier[] = [
  { id: "3x3", cols: 3, slots: 9, cost: 0, nameZh: "3×3 经典卡册", nameJa: "3×3 クラシック", descZh: "9 格 · 免费赠送", gridCls: "grid-cols-3 gap-2.5 sm:gap-3.5" },
  { id: "4x4", cols: 4, slots: 16, cost: 300, nameZh: "4×4 豪华卡册", nameJa: "4×4 デラックス", descZh: "16 格 · 300 pt", gridCls: "grid-cols-4 gap-2 sm:gap-3" },
  { id: "6x6", cols: 6, slots: 36, cost: 800, nameZh: "6×6 收藏家巨册", nameJa: "6×6 コレクター", descZh: "36 格 · 800 pt", gridCls: "grid-cols-4 sm:grid-cols-6 gap-1.5 sm:gap-2" },
  { id: "9x9", cols: 9, slots: 81, cost: 2000, nameZh: "9×9 殿堂巨幕墙", nameJa: "9×9 殿堂ウォール", descZh: "81 格 · 2000 pt", gridCls: "grid-cols-5 sm:grid-cols-9 gap-1 sm:gap-1.5" },
];

const RARITY_ORDER: BinderRarity[] = ["SP", "LR", "UR", "SSR", "SR", "R", "N"];

const FRAME_CLS: Record<BinderRarity, string> = {
  SP: "from-orange-400 via-pink-500 to-amber-400",
  LR: "from-rose-500 via-fuchsia-500 to-indigo-500",
  UR: "from-amber-400 via-orange-500 to-rose-500",
  SSR: "from-yellow-300 via-amber-400 to-yellow-500",
  SR: "from-violet-400 via-purple-500 to-fuchsia-400",
  R: "from-sky-300 via-blue-400 to-cyan-400",
  N: "from-stone-300 via-slate-300 to-stone-400",
};

const BADGE_CLS: Record<BinderRarity, string> = {
  SP: "bg-gradient-to-r from-orange-500 to-pink-500 text-white",
  LR: "bg-gradient-to-r from-rose-500 to-indigo-500 text-white",
  UR: "bg-gradient-to-r from-amber-500 to-rose-500 text-white",
  SSR: "bg-amber-500 text-white",
  SR: "bg-purple-500 text-white",
  R: "bg-sky-500 text-white",
  N: "bg-stone-500 text-white",
};

export default function GachaBinder({
  pool,
  owned,
  points,
  unlocked,
  slotsMap,
  isJa,
  muted,
  onUnlock,
  onUpdateSlots,
  onInspectCard,
}: {
  pool: BinderCard[];
  owned: Record<string, number>;
  points: number;
  unlocked: string[];
  slotsMap: Record<string, Record<number, string>>;
  isJa: boolean;
  muted: boolean;
  onUnlock: (tierId: string, cost: number) => void;
  onUpdateSlots: (tierId: string, nextSlots: Record<number, string>) => void;
  onInspectCard: (card: BinderCard) => void;
}) {
  const [activeTierId, setActiveTierId] = useState<BinderTier["id"]>("3x3");
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [pickerQ, setPickerQ] = useState("");
  const [pickerR, setPickerR] = useState<BinderRarity | "ALL">("ALL");
  const [pickerPage, setPickerPage] = useState(1);
  const PICKER_PAGE_SIZE = 45;

  const tier = BINDER_TIERS.find((t) => t.id === activeTierId) || BINDER_TIERS[0];
  const isUnlocked = tier.cost === 0 || unlocked.includes(tier.id);
  const currentSlots = slotsMap[tier.id] || {};

  const cardMap = useMemo(() => {
    const m = new Map<string, BinderCard>();
    for (const c of pool) m.set(c.id, c);
    return m;
  }, [pool]);

  // 仅允许选择“自己已经抽到”的卡
  const ownedCards = useMemo(() => {
    return pool
      .filter((c) => (owned[c.id] || 0) > 0)
      .sort((a, b) => RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity) || b.fans - a.fans);
  }, [pool, owned]);

  const pickerCards = useMemo(() => {
    const q = pickerQ.trim().toLowerCase();
    return ownedCards.filter((c) => {
      if (pickerR !== "ALL" && c.rarity !== pickerR) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.uid.includes(q)) return false;
      return true;
    });
  }, [ownedCards, pickerQ, pickerR]);

  const pickerTotalPages = Math.max(1, Math.ceil(pickerCards.length / PICKER_PAGE_SIZE));
  const safePickerPage = Math.min(pickerPage, pickerTotalPages);
  const pagedPickerCards = pickerCards.slice(
    (safePickerPage - 1) * PICKER_PAGE_SIZE,
    safePickerPage * PICKER_PAGE_SIZE
  );

  const filledCount = Object.values(currentSlots).filter((id) => id && cardMap.has(id)).length;

  const handleAutoFill = () => {
    if (!isUnlocked || ownedCards.length === 0) return;
    const next: Record<number, string> = {};
    for (let i = 0; i < Math.min(tier.slots, ownedCards.length); i++) {
      next[i] = ownedCards[i].id;
    }
    onUpdateSlots(tier.id, next);
    if (!muted) playPingSfx();
  };

  const handleClearAll = () => {
    if (!isUnlocked) return;
    onUpdateSlots(tier.id, {});
  };

  const handlePlaceCard = (cardId: string) => {
    if (pickingSlot === null) return;
    const next = { ...currentSlots, [pickingSlot]: cardId };
    onUpdateSlots(tier.id, next);
    setPickingSlot(null);
    if (!muted) playPingSfx();
  };

  const handleRemoveSlot = (slotIdx: number) => {
    const next = { ...currentSlots };
    delete next[slotIdx];
    onUpdateSlots(tier.id, next);
    setPickingSlot(null);
  };

  const isDense = tier.cols >= 6;

  return (
    <section className="space-y-4">
      {/* 顶部规格切换 + 积分购买栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/85 p-4 shadow-sm backdrop-blur-md dark:border-slate-700 dark:bg-slate-900/75">
        <div className="flex flex-wrap gap-2">
          {BINDER_TIERS.map((t) => {
            const ownTier = t.cost === 0 || unlocked.includes(t.id);
            const active = activeTierId === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveTierId(t.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                  active
                    ? "border-orange-400 bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow-sm"
                    : "border-stone-200 bg-stone-50 text-stone-700 hover:border-orange-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {!ownTier && <Lock className="h-3.5 w-3.5 opacity-80" />}
                <span>{isJa ? t.nameJa : t.nameZh}</span>
                {!ownTier && (
                  <span className={`rounded px-1.5 py-0.5 text-[10px] ${active ? "bg-black/20" : "bg-orange-100 text-orange-700 dark:bg-orange-500/20 dark:text-orange-300"}`}>
                    {t.cost}pt
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {isUnlocked && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-mono text-stone-500 dark:text-slate-400">
              {filledCount} / {tier.slots}
            </span>
            <button
              type="button"
              disabled={ownedCards.length === 0}
              onClick={handleAutoFill}
              className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-amber-500/15 px-3 py-1.5 font-bold text-amber-700 transition hover:bg-amber-500/25 disabled:opacity-40 dark:text-amber-300"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {isJa ? "高レア自動配置" : "一键高稀有度摆满"}
            </button>
            {filledCount > 0 && (
              <button
                type="button"
                onClick={handleClearAll}
                className="inline-flex cursor-pointer items-center gap-1 rounded-xl bg-stone-100 px-2.5 py-1.5 font-semibold text-stone-600 transition hover:bg-rose-50 hover:text-rose-600 dark:bg-slate-800 dark:text-slate-300"
              >
                <Trash2 className="h-3.5 w-3.5" /> 清空
              </button>
            )}
          </div>
        )}
      </div>

      {/* 未解锁时显示积分购买解锁卡片 */}
      {!isUnlocked ? (
        <div className="flex flex-col items-center justify-center rounded-3xl border-2 border-dashed border-amber-300/70 bg-gradient-to-br from-stone-900 via-slate-900 to-stone-800 p-10 text-center text-white shadow-xl">
          <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow-lg">
            <Lock className="h-7 w-7" />
          </div>
          <h3 className="text-lg font-black">{isJa ? tier.nameJa : tier.nameZh}</h3>
          <p className="mt-1 text-xs text-slate-300">
            可自由陈列 <b>{tier.slots} 张</b> 你已抽到的 VUP 实体闪卡（当前拥有 {points} pt）
          </p>
          <button
            type="button"
            disabled={points < tier.cost}
            onClick={() => {
              onUnlock(tier.id, tier.cost);
              if (!muted) playPingSfx();
            }}
            className="mt-5 inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-400 via-orange-500 to-pink-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:-translate-y-0.5 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Sparkles className="h-4 w-4" />
            {points >= tier.cost
              ? `花费 ${tier.cost} pt 永久解锁`
              : `积分不足（还差 ${tier.cost - points} pt，多抽几发吧！）`}
          </button>
        </div>
      ) : (
        /* 实体皮质收藏卡册内页 */
        <div className="rounded-3xl border-4 border-stone-800 bg-gradient-to-br from-stone-900 via-slate-900 to-stone-950 p-3 shadow-2xl sm:p-5">
          <div className="mb-3 flex items-center justify-between text-[11px] text-stone-400">
            <span className="font-bold tracking-wider text-amber-300/90">
              📒 {isJa ? tier.nameJa : tier.nameZh} · MILKY COLLECTOR BINDER
            </span>
            <span>点击空槽放入已抽到的卡 · 点击已有卡可更换或看大图</span>
          </div>

          <div className={`grid ${tier.gridCls}`}>
            {Array.from({ length: tier.slots }, (_, idx) => {
              const cid = currentSlots[idx];
              const card = cid ? cardMap.get(cid) : undefined;

              if (!card) {
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setPickingSlot(idx)}
                    className={`group flex aspect-[3/4] cursor-pointer flex-col items-center justify-center rounded-xl border border-dashed border-white/15 bg-white/[0.03] text-stone-500 transition hover:border-orange-400/70 hover:bg-orange-500/10 hover:text-orange-300`}
                  >
                    <Plus className={isDense ? "h-4 w-4" : "h-6 w-6"} />
                    {!isDense && (
                      <span className="mt-1 font-mono text-[10px] opacity-60">#{idx + 1}</span>
                    )}
                  </button>
                );
              }

              return (
                <div
                  key={idx}
                  onClick={() => setPickingSlot(idx)}
                  className={`gacha-holo-card gacha-r-${card.rarity} group relative aspect-[3/4] cursor-pointer overflow-hidden rounded-xl bg-gradient-to-br p-[3px] shadow-md transition hover:-translate-y-0.5 hover:shadow-xl ${FRAME_CLS[card.rarity]}`}
                >
                  <div className="gacha-foil pointer-events-none absolute inset-0 z-20 rounded-xl" />
                  <div className="gacha-glint pointer-events-none absolute inset-0 z-20 rounded-xl" />
                  <div className="relative flex h-full w-full flex-col overflow-hidden rounded-[9px] bg-white text-stone-900">
                    {!isDense && (
                      <div className="flex items-center justify-between gap-1 px-2 pt-1.5 pb-1">
                        <span className="truncate text-[11px] font-extrabold text-stone-900">
                          {sanitizeDisplayText(card.name, 30)}
                        </span>
                        <span className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-black ${BADGE_CLS[card.rarity]}`}>
                          {card.rarity}
                        </span>
                      </div>
                    )}
                    <div className={`relative flex-1 overflow-hidden ${isDense ? "" : "px-2"}`}>
                      <div className={`relative h-full w-full overflow-hidden bg-stone-100 ${isDense ? "" : "rounded border border-stone-200"}`}>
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
                          className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                        />
                        {isDense && (
                          <span className={`absolute top-0.5 left-0.5 rounded px-1 text-[8px] font-black shadow ${BADGE_CLS[card.rarity]}`}>
                            {card.rarity}
                          </span>
                        )}
                      </div>
                    </div>
                    {!isDense && (
                      <div className="px-2 pt-1 pb-1.5">
                        <div className={`h-[1.5px] w-full rounded-full bg-gradient-to-r ${FRAME_CLS[card.rarity]}`} />
                        <div className="mt-0.5 flex items-center justify-between text-[9px]">
                          <span className="text-stone-400">粉丝</span>
                          <span className="font-mono font-black text-stone-800">
                            {card.fans >= 10000 ? `${(card.fans / 10000).toFixed(1)}万` : card.fans}
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 选卡弹窗（仅展示自己已抽到的卡片） */}
      {pickingSlot !== null && (
        <div
          onClick={() => setPickingSlot(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-stone-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
          >
            <div className="flex items-center justify-between border-b border-stone-100 px-5 py-3.5 dark:border-slate-800">
              <div>
                <h3 className="text-sm font-extrabold text-stone-900 dark:text-slate-100">
                  为卡槽 #{pickingSlot + 1} 选择卡片（仅限已抽到）
                </h3>
                <p className="text-[11px] text-stone-400">你当前共解锁 {ownedCards.length} 张不同 VUP 卡片</p>
              </div>
              <div className="flex items-center gap-2">
                {currentSlots[pickingSlot] && cardMap.get(currentSlots[pickingSlot]) && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        const c = cardMap.get(currentSlots[pickingSlot]);
                        setPickingSlot(null);
                        if (c) onInspectCard(c);
                      }}
                      className="cursor-pointer rounded-lg bg-orange-50 px-2.5 py-1 text-xs font-bold text-orange-600 hover:bg-orange-100 dark:bg-orange-500/20 dark:text-orange-300"
                    >
                      看 3D 大图
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRemoveSlot(pickingSlot)}
                      className="cursor-pointer rounded-lg bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-600 hover:bg-rose-100 dark:bg-rose-500/20 dark:text-rose-300"
                    >
                      移出卡槽
                    </button>
                  </>
                )}
                <button
                  type="button"
                  onClick={() => setPickingSlot(null)}
                  className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-100 dark:hover:bg-slate-800"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 border-b border-stone-100 px-5 py-2.5 dark:border-slate-800">
              <div className="relative min-w-[160px] flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-stone-400" />
                <input
                  value={pickerQ}
                  onChange={(e) => {
                    setPickerQ(e.target.value);
                    setPickerPage(1);
                  }}
                  placeholder="搜索已抽到的 VUP..."
                  className="w-full rounded-lg border border-stone-200 bg-stone-50 py-1.5 pr-2 pl-8 text-xs outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800"
                />
              </div>
              <div className="flex flex-wrap gap-1 text-[11px] font-bold">
                {(["ALL", ...RARITY_ORDER] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setPickerR(r);
                      setPickerPage(1);
                    }}
                    className={`cursor-pointer rounded-md px-2 py-1 ${
                      pickerR === r ? "bg-orange-500 text-white" : "bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-4">
              {ownedCards.length === 0 ? (
                <div className="py-12 text-center text-sm text-stone-400">
                  你还没有抽到任何卡片，快去「抽卡」抽几发再回来摆卡册吧！
                </div>
              ) : pickerCards.length === 0 ? (
                <div className="py-10 text-center text-xs text-stone-400">没有符合筛选条件的已拥有卡片</div>
              ) : (
                <>
                  <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-5">
                    {pagedPickerCards.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => handlePlaceCard(c.id)}
                        className={`group flex cursor-pointer flex-col overflow-hidden rounded-xl bg-gradient-to-br p-[2px] text-left transition hover:-translate-y-0.5 ${FRAME_CLS[c.rarity]}`}
                      >
                        <div className="flex h-full flex-col overflow-hidden rounded-[10px] bg-white dark:bg-slate-900">
                          <div className="relative aspect-square w-full overflow-hidden bg-stone-100">
                            <img
                              src={sanitizeFaceUrl(c.face)}
                              alt={sanitizeDisplayText(c.name, 30)}
                              referrerPolicy="no-referrer"
                              loading="lazy"
                              onError={(e) => {
                                if (e.currentTarget.src !== FACE_FALLBACK_URL) {
                                  e.currentTarget.src = FACE_FALLBACK_URL;
                                }
                              }}
                              className="h-full w-full object-cover"
                            />
                            <span className={`absolute top-1 left-1 rounded px-1.5 py-0.5 text-[9px] font-black ${BADGE_CLS[c.rarity]}`}>
                              {c.rarity}
                            </span>
                          </div>
                          <div className="truncate px-1.5 py-1 text-center text-[11px] font-bold text-stone-800 dark:text-slate-100">
                            {sanitizeDisplayText(c.name, 30)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                  {pickerTotalPages > 1 && (
                    <div className="mt-4 flex items-center justify-center gap-2 text-xs">
                      <button
                        type="button"
                        disabled={safePickerPage <= 1}
                        onClick={() => setPickerPage((p) => Math.max(1, p - 1))}
                        className="cursor-pointer rounded-lg border border-stone-200 px-2.5 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
                      >
                        上一页
                      </button>
                      <span className="font-mono text-stone-500">
                        {safePickerPage} / {pickerTotalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePickerPage >= pickerTotalPages}
                        onClick={() => setPickerPage((p) => Math.min(pickerTotalPages, p + 1))}
                        className="cursor-pointer rounded-lg border border-stone-200 px-2.5 py-1 font-semibold disabled:opacity-40 dark:border-slate-700"
                      >
                        下一页
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

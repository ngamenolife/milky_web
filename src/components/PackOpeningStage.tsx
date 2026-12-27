"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Check, ChevronRight, FastForward, Share2, Sparkles } from "lucide-react";
import type { Rarity } from "@/lib/gachaConfig";
import { getTierVisualSpec, type RitualPhase } from "@/lib/gachaRitual";
import { playPackRevealSfx, playPingSfx } from "@/lib/gachaSfx";

export interface RitualRevealItem<TCard> {
  card: TCard;
  isNew: boolean;
  ptGained: number;
  expGained: number;
  ownedAfter: number;
}

interface Props<TCard extends { id: string; name: string; rarity: Rarity }> {
  phase: RitualPhase;
  packRarity: Rarity;
  items: Array<RitualRevealItem<TCard>>;
  revealIndex: number;
  muted: boolean;
  isJa: boolean;
  trophyToast?: string | null;
  onSkipToSummary: () => void;
  onNextCard: () => void;
  onShareCard: (card: TCard) => void;
  renderCard: (item: RitualRevealItem<TCard>) => React.ReactNode;
}

const PAW_SPOTS = [
  { top: "12%", left: "14%", delay: "0ms", rot: "-18deg" },
  { top: "20%", left: "78%", delay: "90ms", rot: "22deg" },
  { top: "42%", left: "8%", delay: "160ms", rot: "-12deg" },
  { top: "48%", left: "84%", delay: "230ms", rot: "16deg" },
  { top: "70%", left: "16%", delay: "300ms", rot: "-24deg" },
  { top: "74%", left: "76%", delay: "360ms", rot: "18deg" },
];

export default function PackOpeningStage<TCard extends { id: string; name: string; rarity: Rarity }>({
  phase,
  packRarity,
  items,
  revealIndex,
  muted,
  isJa,
  trophyToast,
  onSkipToSummary,
  onNextCard,
  onShareCard,
  renderCard,
}: Props<TCard>) {
  const [cardFlipped, setCardFlipped] = useState(false);
  const [sharedId, setSharedId] = useState<string | null>(null);
  const flipTimerRef = useRef<number | null>(null);
  const voiceRef = useRef<HTMLAudioElement | null>(null);

  const reducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const currentItem = items[revealIndex];
  const currentRarity: Rarity = currentItem?.card.rarity ?? packRarity;
  const spec = getTierVisualSpec(
    phase === "tearing" ? packRarity : currentRarity,
    reducedMotion
  );

  const triggerSpVoice = useCallback(() => {
    if (muted || typeof window === "undefined") return;
    const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
    const primary = `${base}/mascot/voice/cheer.mp3`;
    const fallback = `${base}/mascot/voice/pet.mp3`;
    try {
      if (voiceRef.current) {
        voiceRef.current.pause();
        voiceRef.current.currentTime = 0;
      }
      const audio = new Audio(primary);
      audio.volume = 0.75;
      voiceRef.current = audio;
      audio.onerror = () => {
        try {
          const fb = new Audio(fallback);
          fb.volume = 0.75;
          voiceRef.current = fb;
          fb.play().catch(() => {});
        } catch {}
      };
      audio.play().catch(() => {
        audio.onerror?.(new Event("error"));
      });
    } catch {}
  }, [muted]);

  const revealCardNow = useCallback(
    (rarity: Rarity) => {
      setCardFlipped(true);
      playPackRevealSfx(rarity, muted);
      if (rarity === "SP") {
        triggerSpVoice();
      }
      if (!reducedMotion && typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        const pat = getTierVisualSpec(rarity, false).vibratePattern;
        if (pat) {
          try {
            navigator.vibrate(pat);
          } catch {}
        }
      }
    },
    [muted, reducedMotion, triggerSpVoice]
  );

  // 每次切换到新卡片 revealIndex 时重置翻面状态并按稀有度蓄力翻转
  useEffect(() => {
    if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
    if (phase !== "revealing" || !currentItem) {
      setCardFlipped(false);
      return;
    }

    const r = currentItem.card.rarity;
    const pauseMs = getTierVisualSpec(r, reducedMotion).preFlipPauseMs;
    if (pauseMs <= 0) {
      setCardFlipped(false);
      flipTimerRef.current = window.setTimeout(() => revealCardNow(r), 40);
    } else {
      setCardFlipped(false);
      flipTimerRef.current = window.setTimeout(() => revealCardNow(r), pauseMs);
    }

    return () => {
      if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
    };
  }, [phase, revealIndex, currentItem, reducedMotion, revealCardNow]);

  if (phase !== "tearing" && phase !== "revealing") return null;

  return (
    <div
      className={`fixed inset-0 z-50 flex flex-col items-center justify-between overflow-y-auto bg-gradient-to-br p-4 text-white transition-colors duration-300 ${spec.stageBgClass}`}
    >
      {/* UR / LR / SP 全屏旋转光束 */}
      {["UR", "LR", "SP"].includes(phase === "tearing" ? packRarity : currentRarity) && (
        <div className="gacha-sunburst pointer-events-none fixed inset-0 m-auto h-[140vmax] w-[140vmax] opacity-65" />
      )}
      {["LR", "SP"].includes(phase === "tearing" ? packRarity : currentRarity) && (
        <div className="gacha-sunburst-rev pointer-events-none fixed inset-0 m-auto h-[120vmax] w-[120vmax] opacity-70" />
      )}

      {/* SP 橘猫爪印铺屏彩蛋 */}
      {phase === "revealing" && currentRarity === "SP" && cardFlipped && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          {PAW_SPOTS.map((p, idx) => (
            <div
              key={idx}
              style={{ top: p.top, left: p.left, animationDelay: p.delay }}
              className="gacha-paw-pop absolute text-3xl text-orange-300/80 drop-shadow sm:text-4xl"
            >
              <span style={{ display: "inline-block", transform: `rotate(${p.rot})` }}>🐾</span>
            </div>
          ))}
        </div>
      )}

      {/* SR 紫光粒子氛围 */}
      {phase === "revealing" && currentRarity === "SR" && (
        <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
          <div className="gacha-ring absolute top-1/2 left-1/2 h-[340px] w-[340px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-purple-400/35" />
        </div>
      )}

      {/* 顶部计数与全部翻开跳过栏（无任何开包前剧透文字） */}
      <div className="relative z-20 flex w-full max-w-lg items-center justify-between pt-1">
        {phase === "revealing" && items.length > 0 ? (
          <>
            <span className="rounded-full bg-white/15 px-3 py-1 font-mono text-xs font-bold backdrop-blur">
              {revealIndex + 1} / {items.length}
            </span>
            <div className="flex items-center gap-1">
              {items.map((it, idx) => (
                <span
                  key={`${it.card.id}-${idx}`}
                  className={`h-2 rounded-full transition-all ${
                    idx === revealIndex
                      ? "w-5 bg-white"
                      : idx < revealIndex
                        ? "w-2 bg-white/70"
                        : "w-2 bg-white/25"
                  }`}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                if (!muted) playPingSfx();
                onSkipToSummary();
              }}
              className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-white/15 px-3 py-1 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
            >
              <FastForward className="h-3.5 w-3.5" />
              {isJa ? "すべて開く" : "全部翻开"}
            </button>
          </>
        ) : (
          <div className="mx-auto text-xs font-bold tracking-widest text-white/70">
            {isJa ? "パック開封中..." : "正在撕开卡包..."}
          </div>
        )}
      </div>

      {/* 中央主体区域 */}
      <div className="relative z-20 my-auto flex w-full max-w-sm flex-col items-center py-3">
        {phase === "tearing" ? (
          /* 撕开阶段：卡包光效暗示本包最高稀有度，无文字剧透 */
          <div className="relative flex flex-col items-center">
            <div
              className="gacha-tear-top-anim mb-0.5 flex h-9 w-[196px] items-center justify-center rounded-t-md bg-gradient-to-r from-white via-slate-100 to-white text-[10px] font-black tracking-widest text-stone-600 shadow"
              style={{ boxShadow: `0 0 28px ${spec.glowRgba}` }}
            >
              ✂ - - - - - - - - - -
            </div>
            <div
              className="gacha-pack-drop-anim flex h-[270px] w-[196px] flex-col items-center justify-center rounded-b-md bg-gradient-to-br from-white via-slate-100 to-slate-200 p-4 text-center text-stone-900 shadow-2xl"
              style={{ boxShadow: `0 0 64px ${spec.glowRgba}, inset 0 0 22px rgba(255,255,255,0.9)` }}
            >
              <div className="mb-3 flex h-16 w-20 items-center justify-center rounded-2xl bg-gradient-to-br from-orange-400 via-pink-500 to-amber-400 text-3xl text-white shadow-md">
                🐱
              </div>
              <div className="text-sm font-black tracking-tight">BILIBILI VUP</div>
              <div className="mt-1 text-[10px] font-bold text-pink-500">MILKY · 8TH EDITION</div>
            </div>
          </div>
        ) : currentItem ? (
          <>
            {/* 奖杯滑入横幅（如触发） */}
            {trophyToast && cardFlipped && (
              <div className="gacha-banner-pop mb-2 rounded-full border border-amber-300/60 bg-amber-500/25 px-3.5 py-1 text-xs font-extrabold text-amber-200 shadow backdrop-blur">
                🏆 {trophyToast}
              </div>
            )}

            {!cardFlipped ? (
              /* 卡背蓄力状态（SSR 闪金停顿 0.5s / UR/LR 全息蓄力），点击可提前翻开 */
              <button
                type="button"
                onClick={() => {
                  if (flipTimerRef.current) window.clearTimeout(flipTimerRef.current);
                  revealCardNow(currentRarity);
                }}
                style={{ boxShadow: `0 0 54px ${spec.glowRgba}` }}
                className={`flex aspect-[3/4] w-[260px] cursor-pointer flex-col items-center justify-center rounded-[22px] border-2 bg-gradient-to-br p-5 text-center shadow-2xl transition hover:scale-[1.02] ${spec.ringClass} ${spec.cardBackBgClass}`}
              >
                <div className="flex h-full w-full flex-col items-center justify-center rounded-2xl border border-white/30 bg-black/25 backdrop-blur-sm">
                  <Sparkles className="mb-3 h-10 w-10 animate-pulse text-white" />
                  <div className="text-sm font-black tracking-widest text-white">
                    MILKY VUP CARD
                  </div>
                  <div className="mt-2 text-[11px] font-semibold text-white/80">
                    {isJa ? "タップしてめくる" : "点击立刻翻开"}
                  </div>
                </div>
              </button>
            ) : (
              /* 已翻开卡面 + 飘出经验/分解积分 + NEW/已拥有标记 */
              <div
                className={`relative w-full max-w-[300px] ${
                  ["SSR", "UR", "LR", "SP"].includes(currentRarity) ? "gacha-card-tremble" : ""
                }`}
              >
                {/* 飘出经验与分解积分 */}
                <div className="pointer-events-none absolute -top-7 right-2 left-2 z-30 flex items-center justify-center gap-2">
                  <span className="gacha-float-up rounded-full bg-emerald-500 px-2.5 py-0.5 text-xs font-black text-white shadow">
                    exp+{currentItem.expGained}
                  </span>
                  {currentItem.ptGained > 0 && (
                    <span className="gacha-float-up rounded-full bg-amber-500 px-2.5 py-0.5 text-xs font-black text-white shadow">
                      +{currentItem.ptGained} pt
                    </span>
                  )}
                </div>

                {/* NEW / 已拥有×N 标记 */}
                <div className="mb-2 flex items-center justify-center gap-2 text-xs font-bold">
                  {currentItem.isNew ? (
                    <span className="rounded-full bg-rose-500 px-3 py-0.5 font-black text-white shadow">
                      ✨ NEW 首次获得
                    </span>
                  ) : (
                    <span className="rounded-full bg-white/15 px-3 py-0.5 text-white/90 backdrop-blur">
                      已拥有 ×{currentItem.ownedAfter} · 已分解 +{currentItem.ptGained}pt
                    </span>
                  )}
                </div>

                <div className="gacha-card-flip-in">{renderCard(currentItem)}</div>
              </div>
            )}
          </>
        ) : null}
      </div>

      {/* 底部操作栏：当场分享这张 + 下一张/查看汇总（永不阻塞） */}
      <div className="relative z-20 flex w-full max-w-sm flex-wrap items-center justify-center gap-2.5 pb-2">
        {phase === "revealing" && currentItem && cardFlipped && (
          <>
            <button
              type="button"
              onClick={() => {
                onShareCard(currentItem.card);
                setSharedId(currentItem.card.id);
                window.setTimeout(() => setSharedId(null), 1800);
              }}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl border border-white/25 bg-white/15 px-4 py-2.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
            >
              {sharedId === currentItem.card.id ? (
                <Check className="h-3.5 w-3.5 text-emerald-300" />
              ) : (
                <Share2 className="h-3.5 w-3.5" />
              )}
              {sharedId === currentItem.card.id ? "已复制分享" : "分享这张"}
            </button>
            <button
              type="button"
              onClick={() => {
                if (!muted) playPingSfx();
                if (revealIndex + 1 >= items.length) {
                  onSkipToSummary();
                } else {
                  onNextCard();
                }
              }}
              className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 px-5 py-2.5 text-sm font-extrabold text-white shadow-lg transition hover:opacity-95 active:scale-95"
            >
              <span>
                {revealIndex + 1 >= items.length
                  ? isJa
                    ? "まとめを見る"
                    : "查看汇总"
                  : isJa
                    ? `次のカード (${revealIndex + 2}/${items.length})`
                    : `下一张 (${revealIndex + 2}/${items.length})`}
              </span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </>
        )}
      </div>
    </div>
  );
}

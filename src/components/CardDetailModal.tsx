"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Download, ExternalLink, Gift, Heart, Radio, Sparkles, X } from "lucide-react";
import TcgCard from "@/components/TcgCard";
import VupRadarChart from "@/components/VupRadarChart";
import { renderSingleCardPng, triggerCanvasDownload } from "@/lib/gachaCanvas";
import { fetchBiliLiveStatus, type LiveStatusResult } from "@/lib/gachaGift";
import { formatTime24h, sanitizeDisplayText } from "@/lib/gachaSafety";
import { type CardAnalytics } from "@/lib/gachaStats";
import { fmtFans, RARITY_META, type VupCard } from "@/lib/gachaTypes";

interface Props {
  card: VupCard;
  indexNo: number;
  totalPool: number;
  isNew?: boolean;
  ownedCount: number;
  firstObtainedAt?: number;
  isFavorite: boolean;
  isGiftedCard: boolean;
  canGift: boolean;
  analytics: CardAnalytics;
  isJa: boolean;
  onClose: () => void;
  onToggleFavorite: (cardId: string) => void;
  onOpenGiftForCard?: (card: VupCard) => void;
  onCardPngSaved?: () => void;
}

export default function CardDetailModal({
  card,
  indexNo,
  totalPool,
  isNew,
  ownedCount,
  firstObtainedAt,
  isFavorite,
  isGiftedCard,
  canGift,
  analytics,
  isJa,
  onClose,
  onToggleFavorite,
  onOpenGiftForCard,
  onCardPngSaved,
}: Props) {
  const [liveInfo, setLiveInfo] = useState<LiveStatusResult | null>(null);
  const [savingPng, setSavingPng] = useState(false);

  useEffect(() => {
    let active = true;
    if (card.room > 0) {
      fetchBiliLiveStatus(card.room).then((res) => {
        if (active) setLiveInfo(res);
      });
    } else {
      setLiveInfo(null);
    }
    return () => {
      active = false;
    };
  }, [card.room]);

  const handleSavePng = async () => {
    if (savingPng) return;
    setSavingPng(true);
    try {
      const canvas = await renderSingleCardPng({
        card,
        indexNo,
        totalPool,
        talents: analytics.talents.map((t) => t.label),
      });
      triggerCanvasDownload(canvas, `milky-vup-${card.uid}-${card.rarity}.png`);
      onCardPngSaved?.();
    } finally {
      setSavingPng(false);
    }
  };

  const noStr = String(indexNo).padStart(4, "0");
  const meta = RARITY_META[card.rarity];

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/75 p-3 backdrop-blur-sm sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative my-auto w-full max-w-3xl overflow-hidden rounded-3xl border border-stone-200/80 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900"
      >
        {/* 顶部编号与首次抽到时间条 */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-stone-100 bg-stone-50/80 px-5 py-3 text-xs dark:border-slate-800 dark:bg-slate-900/90">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-md px-2 py-0.5 font-black ${meta.badge}`}>{card.rarity}</span>
            <span className="font-mono font-bold text-stone-700 dark:text-slate-200">
              No.{noStr} / {totalPool}
            </span>
            {ownedCount > 0 ? (
              <span className="rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-bold text-emerald-700 dark:text-emerald-300">
                已拥有 ×{ownedCount}
              </span>
            ) : (
              <span className="rounded-full bg-stone-200 px-2.5 py-0.5 font-semibold text-stone-600 dark:bg-slate-800 dark:text-slate-400">
                未拥有
              </span>
            )}
            {isGiftedCard && (
              <span className="rounded-full bg-pink-500/15 px-2.5 py-0.5 font-bold text-pink-600 dark:text-pink-300">
                🎁 好友受赠卡
              </span>
            )}
            {liveInfo?.live && card.room > 0 && (
              <a
                href={`https://live.bilibili.com/${card.room}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-2.5 py-0.5 font-extrabold text-white shadow-sm transition hover:bg-rose-600"
              >
                <Radio className="h-3 w-3 animate-pulse" />
                直播中 · 去围观
              </a>
            )}
          </div>
          <div className="flex items-center gap-2">
            {ownedCount > 0 && (
              <span className="font-mono text-[11px] text-stone-400">
                首次获得：{firstObtainedAt ? formatTime24h(firstObtainedAt, true) : "早期收藏"}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-full p-1 text-stone-400 hover:bg-stone-200/70 hover:text-stone-700 dark:hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* 主体两栏：左 3D 实体卡面 / 右卡面故事、百分位、雷达图与操作 */}
        <div className="grid max-h-[82vh] grid-cols-1 gap-5 overflow-y-auto p-5 md:grid-cols-[290px_1fr]">
          <div className="mx-auto w-full max-w-[290px]">
            <TcgCard
              card={card}
              indexNo={indexNo}
              totalPool={totalPool}
              isNew={isNew}
              isJa={isJa}
            />
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={savingPng}
                onClick={handleSavePng}
                className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-stone-900 px-3 py-2 text-xs font-bold text-white transition hover:bg-stone-700 disabled:opacity-50 dark:bg-orange-500 dark:hover:bg-orange-600"
              >
                <Download className="h-3.5 w-3.5" />
                {savingPng ? "生成中..." : "保存卡片 PNG"}
              </button>
              <button
                type="button"
                onClick={() => onToggleFavorite(card.id)}
                className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-600 hover:border-rose-300 hover:text-rose-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                title="收藏"
              >
                <Heart className={`h-4 w-4 ${isFavorite ? "fill-rose-500 text-rose-500" : ""}`} />
              </button>
            </div>
          </div>

          <div className="space-y-3.5">
            {/* 天赋标签 */}
            <div className="flex flex-wrap items-center gap-1.5">
              {analytics.talents.map((t) => (
                <span
                  key={t.label}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-extrabold shadow-sm ${RARITY_META[t.tone].badge}`}
                >
                  <Sparkles className="h-3 w-3" />
                  {t.label}
                </span>
              ))}
            </div>

            {/* 此刻的愿望（签名引言） */}
            <div className="rounded-2xl border border-orange-200/60 bg-orange-50/50 p-3.5 dark:border-orange-500/20 dark:bg-orange-950/20">
              <div className="text-[11px] font-extrabold tracking-wide text-orange-600 dark:text-orange-300">
                💬 {isJa ? "いまの願い" : "此刻的愿望"}
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-700 dark:text-slate-200">
                「{sanitizeDisplayText(card.sign, 120) || "在虚拟世界的星海里闪闪发光，等待与你相遇。"}」
              </p>
              {liveInfo?.live && liveInfo.title && (
                <div className="mt-2 rounded-lg bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-600 dark:text-rose-300">
                  🔴 当前直播标题：{liveInfo.title}
                </div>
              )}
            </div>

            {/* 粉丝数 & 舰长数全池百分位 */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-stone-200/80 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="text-[11px] text-stone-400">B 站粉丝数</div>
                <div className="mt-0.5 font-mono text-lg font-black text-stone-900 dark:text-white">
                  {fmtFans(card.fans, isJa)}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  超过了 {analytics.fansPercentile}% 的 VUP
                </div>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white p-3 dark:border-slate-700 dark:bg-slate-800/60">
                <div className="text-[11px] text-stone-400">大航海舰长</div>
                <div className="mt-0.5 font-mono text-lg font-black text-stone-900 dark:text-white">
                  {card.guard && card.guard > 0 ? `${card.guard.toLocaleString()} 舰` : "--"}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-purple-600 dark:text-purple-400">
                  {card.guard && card.guard > 0
                    ? `超过了 ${analytics.guardPercentile}% 的 VUP`
                    : "暂未收录舰长数据"}
                </div>
              </div>
            </div>

            {/* SVG 六维雷达图 */}
            <VupRadarChart
              radar={analytics.radar}
              axisRanks={analytics.axisRanks}
              accentHex={meta.hex}
              isJa={isJa}
            />

            {/* 底部外链与送礼入口（受赠卡直接隐藏送礼按钮） */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={`https://space.bilibili.com/${card.uid}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-pink-300 hover:text-pink-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5 text-pink-500" />
                B 站主页
              </a>
              <Link
                href={`/gacha/vup/${card.uid}/`}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                🪪 VUP 专属主页
              </Link>
              {card.room > 0 && (
                <a
                  href={`https://live.bilibili.com/${card.room}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 hover:border-sky-300 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  📺 直播间
                </a>
              )}
              {ownedCount > 0 && !isGiftedCard && canGift && onOpenGiftForCard && (
                <button
                  type="button"
                  onClick={() => onOpenGiftForCard(card)}
                  className="ml-auto inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-3.5 py-2 text-xs font-extrabold text-white shadow-sm transition hover:opacity-95"
                >
                  <Gift className="h-3.5 w-3.5" />
                  生成送卡码
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

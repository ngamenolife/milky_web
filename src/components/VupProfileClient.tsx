"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Download, ExternalLink, Radio, Sparkles } from "lucide-react";
import TopNav from "@/components/TopNav";
import TcgCard from "@/components/TcgCard";
import VupRadarChart from "@/components/VupRadarChart";
import { useLocale } from "@/components/LocaleProvider";
import { renderSingleCardPng, triggerCanvasDownload } from "@/lib/gachaCanvas";
import {
  fetchBiliLiveStatus,
  fetchGlobalCardDrawCount,
  type LiveStatusResult,
} from "@/lib/gachaGift";
import { sanitizeDisplayText } from "@/lib/gachaSafety";
import type { CardAnalytics } from "@/lib/gachaStats";
import { fmtFans, RARITY_META, type VupCard } from "@/lib/gachaTypes";

interface Props {
  card: VupCard;
  indexNo: number;
  totalPool: number;
  analytics: CardAnalytics;
}

export default function VupProfileClient({
  card,
  indexNo,
  totalPool,
  analytics,
}: Props) {
  const { locale } = useLocale();
  const isJa = locale === "ja";

  const [globalDraws, setGlobalDraws] = useState<number | null>(null);
  const [liveInfo, setLiveInfo] = useState<LiveStatusResult | null>(null);
  const [savingPng, setSavingPng] = useState(false);

  useEffect(() => {
    let active = true;
    fetchGlobalCardDrawCount(card.uid).then((cnt) => {
      if (active) setGlobalDraws(cnt);
    });
    if (card.room > 0) {
      fetchBiliLiveStatus(card.room).then((res) => {
        if (active) setLiveInfo(res);
      });
    }
    return () => {
      active = false;
    };
  }, [card.uid, card.room]);

  const handleSaveShareCard = async () => {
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
    } finally {
      setSavingPng(false);
    }
  };

  const meta = RARITY_META[card.rarity];
  const noStr = String(indexNo).padStart(4, "0");

  return (
    <main className="mx-auto max-w-4xl px-3 py-5 sm:px-6 sm:py-6">
      <TopNav />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <Link
          href="/gacha/"
          className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 shadow-sm transition hover:border-orange-300 hover:text-orange-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          返回 B 站 VUP 抽卡机
        </Link>
        <span className="font-mono text-xs font-bold text-stone-400">
          No.{noStr} / {totalPool} · UID {card.uid}
        </span>
      </div>

      <section className="rounded-3xl border border-orange-200/70 bg-white/90 p-5 shadow-md backdrop-blur-md sm:p-7 dark:border-slate-700 dark:bg-slate-900/85">
        <div className="grid grid-cols-1 gap-6 md:grid-cols-[300px_1fr]">
          {/* 左侧 3D 实体卡面 */}
          <div className="mx-auto flex w-full max-w-[300px] flex-col items-center">
            <div className="w-full">
              <TcgCard
                card={card}
                indexNo={indexNo}
                totalPool={totalPool}
                isJa={isJa}
              />
            </div>

            <Link
              href="/gacha/"
              className="mt-4 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-orange-500 via-pink-500 to-amber-500 px-6 py-3.5 text-sm font-black text-white shadow-lg shadow-orange-500/25 transition hover:-translate-y-0.5 hover:opacity-95"
            >
              🎴 来抽我 · 立即开包
            </Link>

            <button
              type="button"
              disabled={savingPng}
              onClick={handleSaveShareCard}
              className="mt-2.5 inline-flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs font-bold text-stone-700 transition hover:border-orange-300 hover:text-orange-600 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <Download className="h-3.5 w-3.5" />
              {savingPng ? "生成高清分享卡中..." : "保存高清实体卡分享图"}
            </button>
          </div>

          {/* 右侧档案与全站数据 */}
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-lg px-2.5 py-1 text-xs font-black shadow-sm ${meta.badge}`}>
                {card.rarity}
              </span>
              <h1 className="text-2xl font-black tracking-tight text-stone-900 dark:text-white">
                {sanitizeDisplayText(card.name, 30)}
              </h1>
              {liveInfo?.live && card.room > 0 && (
                <a
                  href={`https://live.bilibili.com/${card.room}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-full bg-rose-500 px-3 py-1 text-xs font-extrabold text-white shadow transition hover:bg-rose-600"
                >
                  <Radio className="h-3.5 w-3.5 animate-pulse" />
                  直播中
                </a>
              )}
            </div>

            {/* 全站已被抽到次数 */}
            <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-orange-200/70 bg-gradient-to-r from-orange-50 to-pink-50 px-4 py-3 text-xs dark:border-orange-500/30 dark:from-orange-950/30 dark:to-pink-950/20">
              <span className="font-bold text-orange-800 dark:text-orange-200">
                🔥 全站已被抽到：
              </span>
              <span className="font-mono text-base font-black text-orange-600 dark:text-orange-300">
                {globalDraws === null ? "统计同步中..." : `${globalDraws.toLocaleString()} 次`}
              </span>
            </div>

            {/* 天赋标签 */}
            <div className="flex flex-wrap items-center gap-1.5">
              {analytics.talents.map((t) => (
                <span
                  key={t.label}
                  className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-extrabold shadow-sm ${RARITY_META[t.tone].badge}`}
                >
                  <Sparkles className="h-3 w-3" />
                  {t.label}
                </span>
              ))}
            </div>

            {/* 此刻的愿望 */}
            <div className="rounded-2xl border border-stone-200/80 bg-stone-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/50">
              <div className="text-[11px] font-extrabold text-orange-600 dark:text-orange-300">
                💬 此刻的愿望
              </div>
              <p className="mt-1 text-xs leading-relaxed text-stone-700 dark:text-slate-200">
                「{sanitizeDisplayText(card.sign, 120) || "活跃于 Bilibili 虚拟主播区的宝藏 VUP。"}」
              </p>
              {liveInfo?.live && liveInfo.title && (
                <div className="mt-2 text-[11px] font-bold text-rose-600 dark:text-rose-300">
                  🔴 正在直播：{liveInfo.title}
                </div>
              )}
            </div>

            {/* 粉丝数 / 舰长数百分位 */}
            <div className="grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="text-[11px] text-stone-400">B 站粉丝数</div>
                <div className="mt-0.5 font-mono text-xl font-black text-stone-900 dark:text-white">
                  {fmtFans(card.fans, isJa)}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-emerald-600 dark:text-emerald-400">
                  超过了 {analytics.fansPercentile}% 的 VUP
                </div>
              </div>
              <div className="rounded-2xl border border-stone-200/80 bg-white p-3.5 dark:border-slate-700 dark:bg-slate-800/70">
                <div className="text-[11px] text-stone-400">大航海舰长</div>
                <div className="mt-0.5 font-mono text-xl font-black text-stone-900 dark:text-white">
                  {card.guard && card.guard > 0 ? `${card.guard.toLocaleString()} 舰` : "--"}
                </div>
                <div className="mt-0.5 text-[11px] font-bold text-purple-600 dark:text-purple-400">
                  {card.guard && card.guard > 0
                    ? `超过了 ${analytics.guardPercentile}% 的 VUP`
                    : "暂未收录舰长数据"}
                </div>
              </div>
            </div>

            {/* 六维雷达图 */}
            <VupRadarChart
              radar={analytics.radar}
              axisRanks={analytics.axisRanks}
              accentHex={meta.hex}
              isJa={isJa}
            />

            {/* 外链 */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <a
                href={`https://space.bilibili.com/${card.uid}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:border-pink-300 hover:text-pink-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <ExternalLink className="h-3.5 w-3.5 text-pink-500" />
                去 B 站主页
              </a>
              {card.room > 0 && (
                <a
                  href={`https://live.bilibili.com/${card.room}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:border-sky-300 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  📺 B 站直播间
                </a>
              )}
              <a
                href={`https://danmakus.com/channel/${card.uid}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-4 py-2 text-xs font-bold text-stone-700 hover:border-indigo-300 hover:text-indigo-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                弹幕站 ↗
              </a>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}

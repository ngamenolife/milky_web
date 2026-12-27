"use client";

import { Crown, Gift, Package, Sparkles, Timer } from "lucide-react";
import { GACHA_CONFIG } from "@/lib/gachaConfig";
import {
  formatMmSs,
  type ShelfPackOffer,
  type TrayPack,
} from "@/lib/gachaEconomy";

interface Props {
  level: number;
  basicPacks: number;
  chests: number;
  loginStreak: number;
  nextMilestoneLevel: number;
  shelfOffers: ShelfPackOffer[];
  shelfClaimedSlots: number[];
  shelfResetSec: number;
  basicBundleCooldownSec: number;
  packTrayCount: number;
  isJa: boolean;
  onClaimMilestone: () => void;
  onClaimBasicBundle: () => void;
  onClaimShelfOffer: (offer: ShelfPackOffer) => void;
  onOpenChest: () => void;
  lastChestLoot: { title: string; packs: TrayPack[]; bonusBasic: number } | null;
}

export default function GachaShopPanel({
  level,
  basicPacks,
  chests,
  loginStreak,
  nextMilestoneLevel,
  shelfOffers,
  shelfClaimedSlots,
  shelfResetSec,
  basicBundleCooldownSec,
  packTrayCount,
  isJa,
  onClaimMilestone,
  onClaimBasicBundle,
  onClaimShelfOffer,
  onOpenChest,
  lastChestLoot,
}: Props) {
  const canClaimMilestone = level >= nextMilestoneLevel;
  const bundleReady = basicBundleCooldownSec <= 0;
  const daysToSeventh = loginStreak >= 7 ? 0 : Math.max(1, 7 - (loginStreak % 7));

  return (
    <section className="space-y-4">
      {/* 1. 置顶里程碑：Lv.10 / 20 / 30 黄金包（必出 SSR+） */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border-2 border-amber-300/80 bg-gradient-to-r from-amber-50 via-orange-50 to-yellow-50 p-4 shadow-sm dark:border-amber-500/40 dark:from-amber-950/30 dark:via-slate-900 dark:to-yellow-950/20">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow">
            <Crown className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm font-black text-amber-900 dark:text-amber-200">
                🏆 Lv.{nextMilestoneLevel} 里程碑 · 黄金卡包（必出 SSR+）
              </span>
              {canClaimMilestone && (
                <span className="rounded-full bg-rose-500 px-2 py-0.5 text-[10px] font-bold text-white">
                  可领取
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-300/80">
              每升 {GACHA_CONFIG.MILESTONE_STEP} 级免费赠送 1 包 3 连黄金包，领取后自动晋升下一档里程碑。
            </p>
          </div>
        </div>
        <button
          type="button"
          disabled={!canClaimMilestone}
          onClick={onClaimMilestone}
          className={`cursor-pointer rounded-2xl px-4 py-2.5 text-xs font-extrabold transition ${
            canClaimMilestone
              ? "bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-md hover:-translate-y-0.5"
              : "cursor-not-allowed bg-stone-200 text-stone-500 dark:bg-slate-800 dark:text-slate-400"
          }`}
        >
          {canClaimMilestone
            ? "✨ 免费领取黄金包"
            : `${nextMilestoneLevel} 级可免费领取`}
        </button>
      </div>

      {/* 2. 宝箱与连续登录 */}
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/85 p-4 dark:border-slate-700 dark:bg-slate-900/75">
          <div className="flex items-center gap-3">
            <div className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-violet-500 to-pink-500 text-white shadow">
              <Gift className="h-5 w-5" />
              {chests > 0 && (
                <span className="absolute -top-1.5 -right-1.5 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-rose-500 px-1 text-[10px] font-black text-white shadow">
                  {chests}
                </span>
              )}
            </div>
            <div>
              <div className="text-sm font-extrabold text-stone-900 dark:text-slate-100">
                等级与每日宝箱
              </div>
              <div className="text-[11px] text-stone-500 dark:text-slate-400">
                开启必得随机主题卡包 + 基础包 · 托盘现有 {packTrayCount} 包
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={chests <= 0}
            onClick={onOpenChest}
            className="cursor-pointer rounded-xl bg-violet-600 px-3.5 py-2 text-xs font-bold text-white shadow-sm transition hover:bg-violet-700 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {chests > 0 ? `开 1 个 (${chests})` : "暂无宝箱"}
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 rounded-2xl border border-stone-200/80 bg-white/85 p-4 dark:border-slate-700 dark:bg-slate-900/75">
          <div>
            <div className="text-sm font-extrabold text-stone-900 dark:text-slate-100">
              📅 连续登录：第 <span className="font-mono text-orange-600">{Math.max(1, loginStreak)}</span> 天
            </div>
            <div className="mt-0.5 text-[11px] text-stone-500 dark:text-slate-400">
              {daysToSeventh === 0
                ? "🎉 今日已触发 7 日连登保底 SR+ 奖励！断签将清零重计。"
                : `再连登 ${daysToSeventh} 天可领第 7 天保底 SR+ 卡包（断签清零）。`}
            </div>
          </div>
          <span className="shrink-0 rounded-xl bg-orange-50 px-2.5 py-1 font-mono text-[11px] font-bold text-orange-700 dark:bg-orange-500/20 dark:text-orange-300">
            库存 {basicPacks} 基础包
          </span>
        </div>
      </div>

      {lastChestLoot && (
        <div className="rounded-2xl border border-violet-300 bg-violet-50/90 px-4 py-3 text-xs text-violet-900 dark:border-violet-500/40 dark:bg-violet-950/30 dark:text-violet-200">
          🎁 <b>{lastChestLoot.title}</b>：获得{" "}
          {lastChestLoot.packs.map((p) => `「${p.title}」`).join("、")}
          {lastChestLoot.bonusBasic > 0 ? ` + ${lastChestLoot.bonusBasic} 个基础包` : ""}
          ，已放入首页「我的卡包」托盘！
        </div>
      )}

      {/* 3. 全服同步限时货架 */}
      <div className="rounded-3xl border border-stone-200/80 bg-white/85 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/75">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="flex items-center gap-1.5 text-base font-extrabold text-stone-900 dark:text-slate-100">
              <Sparkles className="h-4 w-4 text-orange-500" />
              {isJa ? "期間限定ショップ棚" : "限时免费货架（全服同步刷新）"}
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-slate-400">
              每 {GACHA_CONFIG.SHELF_REFRESH_MINUTES} 分钟刷新 4~6 格主题包，每格限领 1 次，领取后放入首页「我的卡包」托盘。
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-xl bg-stone-100 px-3 py-1.5 font-mono text-xs font-bold text-stone-700 dark:bg-slate-800 dark:text-slate-200">
            <Timer className="h-3.5 w-3.5 text-orange-500" />
            货架重置 {formatMmSs(shelfResetSec)}
          </span>
        </div>

        {/* 独立计时补给：基础包 ×5 */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-sky-200/80 bg-sky-50/70 p-3 dark:border-sky-500/30 dark:bg-sky-950/20">
          <div className="flex items-center gap-2.5">
            <Package className="h-5 w-5 text-sky-600 dark:text-sky-400" />
            <div>
              <div className="text-xs font-extrabold text-sky-900 dark:text-sky-200">
                日常补给 · 基础包 ×{GACHA_CONFIG.BASIC_BUNDLE_COUNT}
              </div>
              <div className="text-[11px] text-sky-700/80 dark:text-sky-300/80">
                独立冷却 {GACHA_CONFIG.BASIC_BUNDLE_COOLDOWN_MINUTES} 分钟，直接补入基础包库存
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={!bundleReady}
            onClick={onClaimBasicBundle}
            className="cursor-pointer rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-sky-700 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-600 dark:disabled:bg-slate-800 dark:disabled:text-slate-400"
          >
            {bundleReady
              ? `免费领 ×${GACHA_CONFIG.BASIC_BUNDLE_COUNT}`
              : `冷却中 ${formatMmSs(basicBundleCooldownSec)}`}
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {shelfOffers.map((offer) => {
            const claimed = shelfClaimedSlots.includes(offer.slotIndex);
            return (
              <div
                key={`${offer.slotIndex}-${offer.themeId}`}
                className="flex flex-col justify-between rounded-2xl border border-stone-200/80 bg-stone-50/70 p-3.5 dark:border-slate-700 dark:bg-slate-800/70"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`rounded-md bg-gradient-to-r px-2 py-0.5 text-[10px] font-black text-white ${offer.accent}`}
                    >
                      {offer.badge}
                    </span>
                    <span className="text-[10px] font-mono text-stone-400">
                      #{offer.slotIndex + 1}
                    </span>
                  </div>
                  <div className="mt-2 text-sm font-extrabold text-stone-900 dark:text-slate-100">
                    {offer.title}
                  </div>
                  <div className="mt-0.5 text-[11px] text-stone-500 dark:text-slate-400">
                    {offer.subtitle}
                  </div>
                </div>
                <button
                  type="button"
                  disabled={claimed}
                  onClick={() => onClaimShelfOffer(offer)}
                  className={`mt-3 w-full cursor-pointer rounded-xl py-2 text-xs font-bold transition ${
                    claimed
                      ? "cursor-not-allowed bg-stone-200 text-stone-500 dark:bg-slate-700 dark:text-slate-400"
                      : "bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow-sm hover:opacity-95"
                  }`}
                >
                  {claimed ? "本轮已领取" : "免费领取放入托盘"}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}

"use client";

import { useState } from "react";
import { Award, CheckCircle2 } from "lucide-react";
import { formatTime24h } from "@/lib/gachaSafety";
import {
  TROPHY_CATEGORY_META,
  type TrophyCategory,
  type TrophyStatus,
} from "@/lib/gachaTrophies";

interface Props {
  statuses: TrophyStatus[];
  isJa: boolean;
}

const CATEGORIES: Array<TrophyCategory | "all"> = [
  "all",
  "collection",
  "streak",
  "time",
  "stats",
  "shop",
  "social",
];

export default function TrophyPanel({ statuses, isJa }: Props) {
  const [cat, setCat] = useState<TrophyCategory | "all">("all");
  const unlockedCount = statuses.filter((s) => s.unlocked).length;
  const filtered =
    cat === "all" ? statuses : statuses.filter((s) => s.def.category === cat);

  const sorted = [...filtered].sort((a, b) => {
    if (a.unlocked !== b.unlocked) return a.unlocked ? -1 : 1;
    return b.ratio - a.ratio;
  });

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-amber-200/70 bg-gradient-to-r from-amber-50/80 via-white to-orange-50/70 p-4 shadow-sm dark:border-amber-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-amber-950/20">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-amber-400 to-orange-500 text-white shadow">
            <Award className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-black text-stone-900 dark:text-white">
              🏆 {isJa ? "トロフィー実績" : "奖杯成就馆"}（{unlockedCount} / {statuses.length}）
            </h3>
            <p className="text-[11px] text-stone-500 dark:text-slate-400">
              达成任意奖杯将自动发放经验值奖励并计入等级升级进度
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 text-xs font-semibold">
          {CATEGORIES.map((c) => {
            const label =
              c === "all"
                ? `全部 (${statuses.length})`
                : `${TROPHY_CATEGORY_META[c].emoji} ${TROPHY_CATEGORY_META[c].label}`;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className={`cursor-pointer rounded-xl px-2.5 py-1 transition ${
                  cat === c
                    ? "bg-amber-500 text-white shadow-sm"
                    : "bg-white text-stone-600 hover:bg-amber-50 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
        {sorted.map((item) => {
          const pct = Math.round(item.ratio * 100);
          return (
            <div
              key={item.def.id}
              className={`rounded-2xl border p-3.5 transition ${
                item.unlocked
                  ? "border-amber-300/90 bg-gradient-to-br from-amber-50/80 to-white shadow-sm dark:border-amber-500/40 dark:from-amber-950/25 dark:to-slate-900"
                  : "border-stone-200/80 bg-white/85 dark:border-slate-700 dark:bg-slate-900/70"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-stone-100 text-lg dark:bg-slate-800">
                    {item.def.icon}
                  </span>
                  <div>
                    <div className="flex items-center gap-1 text-xs font-extrabold text-stone-900 dark:text-slate-100">
                      <span>{item.def.title}</span>
                      {item.unlocked && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />}
                    </div>
                    <div className="mt-0.5 text-[11px] text-stone-500 dark:text-slate-400">
                      {item.def.description}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                  +{item.def.expReward} EXP
                </span>
              </div>

              <div className="mt-3">
                <div className="mb-1 flex items-center justify-between font-mono text-[10px] text-stone-500 dark:text-slate-400">
                  <span>
                    {item.current.toLocaleString()} / {item.def.target.toLocaleString()}
                  </span>
                  <span>
                    {item.unlocked && item.unlockedAt
                      ? `达成于 ${formatTime24h(item.unlockedAt, true)}`
                      : `${pct}%`}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-stone-200/80 dark:bg-slate-800">
                  <div
                    style={{ width: `${pct}%` }}
                    className={`h-full rounded-full transition-all ${
                      item.unlocked
                        ? "bg-gradient-to-r from-amber-400 to-orange-500"
                        : "bg-gradient-to-r from-sky-400 to-indigo-500"
                    }`}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

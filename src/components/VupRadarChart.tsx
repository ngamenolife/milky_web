"use client";

import { useState } from "react";
import {
  type AxisRankInfo,
  RADAR_AXES,
  type RadarAxisKey,
  type RadarStats,
} from "@/lib/gachaStats";

interface Props {
  radar: RadarStats;
  axisRanks: Record<RadarAxisKey, AxisRankInfo>;
  accentHex?: string;
  isJa?: boolean;
}

/** 零外部依赖 SVG 六维雷达图：支持点击任意维度查看全池精确排名 */
export default function VupRadarChart({
  radar,
  axisRanks,
  accentHex = "#f97316",
  isJa = false,
}: Props) {
  const [selectedAxis, setSelectedAxis] = useState<RadarAxisKey>("popularity");

  const size = 220;
  const cx = size / 2;
  const cy = size / 2;
  const radius = 72;

  const getPoint = (idx: number, ratio: number) => {
    const angle = (-Math.PI / 2) + (idx * 2 * Math.PI) / 6;
    return {
      x: cx + Math.cos(angle) * radius * ratio,
      y: cy + Math.sin(angle) * radius * ratio,
    };
  };

  const ringLevels = [0.25, 0.5, 0.75, 1];
  const dataPoints = RADAR_AXES.map((ax, i) => getPoint(i, Math.max(0.12, radar[ax.key] / 100)));
  const dataPolygon = dataPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");

  const activeMeta = RADAR_AXES.find((a) => a.key === selectedAxis) || RADAR_AXES[0];
  const activeRank = axisRanks[selectedAxis];

  return (
    <div className="rounded-2xl border border-stone-200/80 bg-stone-50/80 p-3.5 dark:border-slate-700 dark:bg-slate-800/60">
      <div className="mb-1 flex items-center justify-between">
        <span className="text-xs font-extrabold text-stone-800 dark:text-slate-100">
          📐 {isJa ? "6次元レーダー" : "六维能力雷达"}
        </span>
        <span className="text-[10px] text-stone-400">
          {isJa ? "※エンタメ数値 · 項目タップで順位表示" : "娱乐数值 · 点击各维度查看全池排名"}
        </span>
      </div>

      <div className="flex flex-col items-center">
        <svg viewBox={`0 0 ${size} ${size}`} className="h-[196px] w-[196px] overflow-visible">
          {/* 同心六边形网格 */}
          {ringLevels.map((lvl) => {
            const pts = RADAR_AXES.map((_, i) => getPoint(i, lvl))
              .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
              .join(" ");
            return (
              <polygon
                key={lvl}
                points={pts}
                fill="none"
                stroke="currentColor"
                className="text-stone-300/70 dark:text-slate-600/70"
                strokeWidth="1"
              />
            );
          })}

          {/* 轴线 */}
          {RADAR_AXES.map((ax, i) => {
            const p = getPoint(i, 1);
            return (
              <line
                key={ax.key}
                x1={cx}
                y1={cy}
                x2={p.x}
                y2={p.y}
                stroke="currentColor"
                className="text-stone-300/60 dark:text-slate-600/60"
                strokeWidth="1"
              />
            );
          })}

          {/* 数值多边形 */}
          <polygon
            points={dataPolygon}
            fill={accentHex}
            fillOpacity={0.26}
            stroke={accentHex}
            strokeWidth="2.2"
          />

          {/* 可点击顶点与标签 */}
          {RADAR_AXES.map((ax, i) => {
            const pt = dataPoints[i];
            const lblPt = getPoint(i, 1.26);
            const isSelected = selectedAxis === ax.key;
            return (
              <g
                key={ax.key}
                onClick={() => setSelectedAxis(ax.key)}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={isSelected ? 5.5 : 3.8}
                  fill={isSelected ? accentHex : "#ffffff"}
                  stroke={accentHex}
                  strokeWidth="2"
                />
                <text
                  x={lblPt.x}
                  y={lblPt.y}
                  textAnchor="middle"
                  dominantBaseline="middle"
                  className={`select-none text-[11px] font-bold transition ${
                    isSelected
                      ? "fill-orange-600 dark:fill-orange-300"
                      : "fill-stone-600 dark:fill-slate-300"
                  }`}
                >
                  {isJa ? ax.labelJa : ax.label} {radar[ax.key]}
                </text>
              </g>
            );
          })}
        </svg>

        {/* 点击维度后展示全池精确排名 */}
        {activeRank && (
          <div className="mt-1 w-full rounded-xl bg-white/90 px-3 py-2 text-xs shadow-sm dark:bg-slate-900/80">
            <div className="flex items-center justify-between">
              <span className="font-extrabold text-stone-800 dark:text-slate-100">
                {isJa ? activeMeta.labelJa : activeMeta.label}：{activeRank.value} / 99
              </span>
              <span className="font-mono font-bold text-orange-600 dark:text-orange-300">
                全池第 {activeRank.rank} / {activeRank.total} 名（超过 {activeRank.percentile}%）
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-stone-400">{activeMeta.description}</div>
          </div>
        )}
      </div>
    </div>
  );
}

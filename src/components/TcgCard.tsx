"use client";

import { useState } from "react";
import { FACE_FALLBACK_URL, sanitizeDisplayText, sanitizeFaceUrl } from "@/lib/gachaSafety";
import { fmtFans, RARITY_META, type VupCard } from "@/lib/gachaTypes";

interface Props {
  card: VupCard;
  indexNo: number;
  totalPool: number;
  isNew?: boolean;
  isJa: boolean;
  compact?: boolean;
  onClick?: () => void;
}

/** 3D TCG 实体卡面组件（保留移动端 GPU 安全全息层与鼠标 3D 视差倾斜） */
export default function TcgCard({
  card,
  indexNo,
  totalPool,
  isNew,
  isJa,
  compact = false,
  onClick,
}: Props) {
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
      style={
        {
          "--gx": `${tilt.gx}%`,
          "--gy": `${tilt.gy}%`,
          transform: `perspective(900px) rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg) scale(${tilt.active ? 1.02 : 1})`,
          transition: tilt.active
            ? "transform 80ms ease-out"
            : "transform 320ms cubic-bezier(0.22,1,0.36,1)",
        } as React.CSSProperties
      }
      className={`gacha-holo-card gacha-r-${card.rarity} relative select-none rounded-[20px] bg-gradient-to-br p-[5px] shadow-xl ${meta.frame} ${
        onClick ? "cursor-pointer" : ""
      }`}
    >
      <div className="gacha-foil pointer-events-none absolute inset-0 z-20 rounded-[20px]" />
      <div className="gacha-glint pointer-events-none absolute inset-0 z-20 rounded-[20px]" />
      <div
        className="pointer-events-none absolute inset-0 z-20 rounded-[20px] transition-opacity duration-200"
        style={{
          opacity: tilt.active ? 0.35 : 0,
          background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.9), transparent 60%)`,
        }}
      />

      <div className="relative flex h-full flex-col overflow-hidden rounded-[16px] bg-white text-stone-900">
        <div
          className={`flex items-center justify-between gap-2 ${compact ? "px-2.5 pt-2 pb-1.5" : "px-4 pt-3 pb-2"}`}
        >
          <h3 className={`truncate font-extrabold tracking-tight ${compact ? "text-xs" : "text-base"}`}>
            {sanitizeDisplayText(card.name, 30)}
          </h3>
          <span
            className={`shrink-0 rounded-md font-black tracking-wide shadow-sm ${meta.badge} ${
              compact ? "px-1.5 py-0.5 text-[10px]" : "px-2 py-0.5 text-xs"
            }`}
          >
            {meta.label}
          </span>
        </div>

        <div className={`relative ${compact ? "px-2.5" : "px-4"}`}>
          <div className="relative aspect-square w-full overflow-hidden rounded-lg border border-stone-200 bg-stone-100">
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

        {!compact && (
          <div className="px-4 pt-2.5">
            <div className="flex items-center justify-between text-[11px] text-stone-500">
              <span className="font-semibold text-stone-600">
                {card.isSpecial ? "8th Anniversary SP" : "Bilibili · VUP"}
              </span>
              <span className="font-mono">UID:{card.uid}</span>
            </div>
            <p className="mt-1.5 line-clamp-2 min-h-[2.4em] text-xs leading-relaxed text-stone-700">
              {sanitizeDisplayText(card.sign, 80) ||
                (isJa ? "Bilibiliで活躍中のバーチャルUP主。" : "活跃于 Bilibili 虚拟主播区的宝藏 VUP。")}
            </p>
          </div>
        )}

        <div className={`${compact ? "px-2.5 pt-2 pb-1.5" : "px-4 pt-2.5 pb-3"}`}>
          <div className={`h-[2px] w-full rounded-full ${meta.line}`} />
          <div className="mt-1.5 flex items-end justify-between">
            <span className={`leading-tight text-stone-500 ${compact ? "text-[10px]" : "text-[11px]"}`}>
              {isJa ? "フォロワー" : "B站粉丝数"}
            </span>
            <span
              className={`font-mono font-black tracking-tight text-stone-900 ${compact ? "text-sm" : "text-2xl"}`}
            >
              {fmtFans(card.fans, isJa)}
            </span>
          </div>
        </div>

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

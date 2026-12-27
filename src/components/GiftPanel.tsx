"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Gift,
  ImageUp,
  Link2,
  Search,
  Sparkles,
} from "lucide-react";
import TcgCard from "@/components/TcgCard";
import {
  decodeQrFromImageFile,
  renderGiftPosterPng,
  triggerCanvasDownload,
} from "@/lib/gachaCanvas";
import {
  claimGiftCodeApi,
  countRecentClaims24h,
  createGiftCodeApi,
  extractGiftCodeFromText,
  GIFT_DAILY_CLAIM_LIMIT,
  normalizeGiftCode,
  previewGiftCodeApi,
  type PreviewGiftResponse,
} from "@/lib/gachaGift";
import { sanitizeDisplayText } from "@/lib/gachaSafety";
import { RARITY_META, type VupCard } from "@/lib/gachaTypes";

interface Props {
  pool: VupCard[];
  cardById: Map<string, { card: VupCard; no: number }>;
  owned: Record<string, number>;
  giftedCards: Record<string, boolean>;
  giftClaimLog: number[];
  anonId: string;
  sbOnline: boolean;
  isJa: boolean;
  preselectedCardId?: string | null;
  initialClaimCode?: string | null;
  onGiftCreated: () => void;
  onGiftClaimed: (card: VupCard, serverTodayClaimed?: number) => void;
}

export default function GiftPanel({
  pool,
  cardById,
  owned,
  giftedCards,
  giftClaimLog,
  anonId,
  sbOnline,
  isJa,
  preselectedCardId,
  initialClaimCode,
  onGiftCreated,
  onGiftClaimed,
}: Props) {
  const [subTab, setSubTab] = useState<"claim" | "create">(
    initialClaimCode ? "claim" : preselectedCardId ? "create" : "claim"
  );

  // === 送出卡片状态 ===
  const [searchQ, setSearchQ] = useState("");
  const [selectedCardId, setSelectedCardId] = useState<string>(preselectedCardId || "");
  const [maxClaims, setMaxClaims] = useState<number>(5);
  const [creating, setCreating] = useState(false);
  const [createErr, setCreateErr] = useState("");
  const [createdGift, setCreatedGift] = useState<{
    code: string;
    card: VupCard;
    maxClaims: number;
    posterUrl: string;
  } | null>(null);
  const [copiedMode, setCopiedMode] = useState<"code" | "link" | null>(null);

  // === 领取卡片状态 ===
  const [claimInput, setClaimInput] = useState(initialClaimCode || "");
  const [previewing, setPreviewing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimErr, setClaimErr] = useState("");
  const [previewRes, setPreviewRes] = useState<PreviewGiftResponse | null>(null);
  const [scanningQr, setScanningQr] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (preselectedCardId) {
      setSelectedCardId(preselectedCardId);
      setSubTab("create");
    }
  }, [preselectedCardId]);

  useEffect(() => {
    if (initialClaimCode) {
      setClaimInput(initialClaimCode);
      setSubTab("claim");
      handlePreview(initialClaimCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialClaimCode]);

  // 仅列出“已拥有且非受赠”的卡片（受赠卡直接隐藏，禁止二次送礼）
  const giftableCards = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return pool
      .filter((c) => {
        if (!owned[c.id] || giftedCards[c.id]) return false;
        if (!q) return true;
        return c.name.toLowerCase().includes(q) || c.uid.includes(q);
      })
      .slice(0, 48);
  }, [pool, owned, giftedCards, searchQ]);

  const localTodayClaimed = countRecentClaims24h(giftClaimLog);
  const displayTodayClaimed =
    typeof previewRes?.todayClaimed === "number"
      ? Math.max(localTodayClaimed, previewRes.todayClaimed)
      : localTodayClaimed;

  const handleCreateGift = async () => {
    if (!selectedCardId || creating) return;
    const entry = cardById.get(selectedCardId);
    if (!entry) return;
    if (giftedCards[selectedCardId]) {
      setCreateErr("受赠卡片不可二次赠送哦");
      return;
    }
    setCreating(true);
    setCreateErr("");
    try {
      const res = await createGiftCodeApi(anonId, selectedCardId, maxClaims);
      if (!res.ok || !res.code) {
        setCreateErr(res.error || "生成送卡码失败");
        return;
      }
      const shareUrl = `https://milkyvtuber.space/gacha/?gift=${encodeURIComponent(res.code)}`;
      const posterCanvas = await renderGiftPosterPng({
        card: entry.card,
        code: res.code,
        shareUrl,
        indexNo: entry.no,
        totalPool: pool.length,
      });
      setCreatedGift({
        code: res.code,
        card: entry.card,
        maxClaims: res.maxClaims || maxClaims,
        posterUrl: posterCanvas.toDataURL("image/png"),
      });
      onGiftCreated();
    } finally {
      setCreating(false);
    }
  };

  const handleDownloadPoster = async () => {
    if (!createdGift) return;
    const entry = cardById.get(createdGift.card.id);
    const shareUrl = `https://milkyvtuber.space/gacha/?gift=${encodeURIComponent(createdGift.code)}`;
    const canvas = await renderGiftPosterPng({
      card: createdGift.card,
      code: createdGift.code,
      shareUrl,
      indexNo: entry?.no || 1,
      totalPool: pool.length,
    });
    triggerCanvasDownload(canvas, `milky-gift-${createdGift.card.uid}.png`);
  };

  const handleCopy = (mode: "code" | "link") => {
    if (!createdGift) return;
    const text =
      mode === "code"
        ? createdGift.code
        : `🎁 送你一张 Milky 站 B站VUP实体卡 [${createdGift.card.rarity}] ${createdGift.card.name}！\n点击链接直接拆封领取：https://milkyvtuber.space/gacha/?gift=${createdGift.code}`;
    navigator.clipboard
      ?.writeText(text)
      .then(() => {
        setCopiedMode(mode);
        window.setTimeout(() => setCopiedMode(null), 2000);
      })
      .catch(() => {});
  };

  const handlePreview = async (rawOverride?: string) => {
    const raw = rawOverride ?? claimInput;
    const extracted = extractGiftCodeFromText(raw) || normalizeGiftCode(raw);
    if (!extracted) {
      setClaimErr("请先输入或粘贴 25 位送卡码");
      return;
    }
    setClaimInput(extracted);
    setPreviewing(true);
    setClaimErr("");
    setPreviewRes(null);
    try {
      const res = await previewGiftCodeApi(extracted, anonId);
      if (!res.ok) {
        setClaimErr(res.error || "送卡码无效或已失效");
        return;
      }
      setPreviewRes(res);
    } finally {
      setPreviewing(false);
    }
  };

  const handleClaim = async () => {
    if (!previewRes?.ok || !previewRes.code || !previewRes.cardId || claiming) return;
    const entry = cardById.get(previewRes.cardId);
    if (!entry) {
      setClaimErr("当前卡池暂未找到该卡片，请刷新页面后重试");
      return;
    }
    setClaiming(true);
    setClaimErr("");
    try {
      const res = await claimGiftCodeApi(previewRes.code, anonId);
      if (!res.ok) {
        setClaimErr(res.error || "领取失败");
        return;
      }
      setPreviewRes(null);
      setClaimInput("");
      onGiftClaimed(entry.card, res.todayClaimed);
    } finally {
      setClaiming(false);
    }
  };

  const handleUploadQr = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setScanningQr(true);
    setClaimErr("");
    try {
      const decoded = await decodeQrFromImageFile(file);
      if (!decoded) {
        setClaimErr("未能从图片中识别到有效二维码，请尝试更清晰的送卡海报");
        return;
      }
      const code = extractGiftCodeFromText(decoded);
      if (!code) {
        setClaimErr("识别到了二维码，但未包含有效的 25 位送卡码");
        return;
      }
      setClaimInput(code);
      await handlePreview(code);
    } finally {
      setScanningQr(false);
    }
  };

  const previewEntry = previewRes?.cardId ? cardById.get(previewRes.cardId) : undefined;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-orange-200/70 bg-white/85 p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900/75">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab("claim")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              subTab === "claim"
                ? "bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow"
                : "bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            🎁 {isJa ? "ギフトを受け取る" : "领取好友卡片"}
          </button>
          <button
            type="button"
            onClick={() => setSubTab("create")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-extrabold transition ${
              subTab === "create"
                ? "bg-gradient-to-r from-orange-500 to-pink-500 text-white shadow"
                : "bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300"
            }`}
          >
            🎀 {isJa ? "カードを贈る" : "生成送卡码（自己保留卡片）"}
          </button>
        </div>
        <div className="text-xs font-bold text-stone-500 dark:text-slate-400">
          今日已领 <b className="text-orange-600">{Math.min(GIFT_DAILY_CLAIM_LIMIT, displayTodayClaimed)}</b> /{" "}
          {GIFT_DAILY_CLAIM_LIMIT} 张
        </div>
      </div>

      {!sbOnline && (
        <div className="rounded-2xl border border-amber-300/70 bg-amber-50 p-3 text-xs font-semibold text-amber-800 dark:border-amber-500/40 dark:bg-amber-950/30 dark:text-amber-200">
          ⚠️ 当前为离线静态模式，送卡码生成与领取需要云端服务在线。
        </div>
      )}

      {subTab === "claim" ? (
        <div className="rounded-3xl border border-stone-200/80 bg-white/85 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900/75">
          <h3 className="text-sm font-extrabold text-stone-900 dark:text-slate-100">
            输入 25 位送卡码，或上传好友送卡海报自动扫码
          </h3>
          <p className="mt-1 text-xs text-stone-500 dark:text-slate-400">
            先预览卡片再拆封领取；受赠卡片将自动加入图鉴（不可二次转赠），每人 24 小时限领 3 张。
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <input
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handlePreview()}
              placeholder="XXXXX-XXXXX-XXXXX-XXXXX-XXXXX 或粘贴领卡链接"
              className="min-w-[240px] flex-1 rounded-xl border border-stone-200 bg-white px-3.5 py-2.5 font-mono text-xs outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800"
            />
            <button
              type="button"
              disabled={!sbOnline || previewing || !claimInput.trim()}
              onClick={() => handlePreview()}
              className="cursor-pointer rounded-xl bg-stone-900 px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-stone-700 disabled:opacity-45 dark:bg-orange-500 dark:hover:bg-orange-600"
            >
              {previewing ? "查询中..." : "预览卡片"}
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleUploadQr}
              className="hidden"
            />
            <button
              type="button"
              disabled={scanningQr}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-orange-300 bg-orange-50 px-3.5 py-2.5 text-xs font-bold text-orange-700 transition hover:bg-orange-100 disabled:opacity-45 dark:border-orange-500/40 dark:bg-orange-950/30 dark:text-orange-300"
            >
              <ImageUp className="h-4 w-4" />
              {scanningQr ? "识别中..." : "上传图片扫二维码"}
            </button>
          </div>

          {claimErr && <div className="mt-3 text-xs font-bold text-rose-600">❌ {claimErr}</div>}

          {previewRes?.ok && previewEntry && (
            <div className="mt-5 flex flex-col items-center gap-4 rounded-2xl border border-orange-200/80 bg-orange-50/50 p-5 sm:flex-row sm:items-start dark:border-orange-500/30 dark:bg-orange-950/20">
              <div className="w-[220px] shrink-0">
                <TcgCard
                  card={previewEntry.card}
                  indexNo={previewEntry.no}
                  totalPool={pool.length}
                  isNew={!owned[previewEntry.card.id]}
                  isJa={isJa}
                />
              </div>
              <div className="flex-1 space-y-2.5 text-center sm:text-left">
                <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-500/15 px-3 py-1 text-xs font-extrabold text-orange-700 dark:text-orange-300">
                  <Sparkles className="h-3.5 w-3.5" />
                  可领取的 VUP 赠卡
                </div>
                <h4 className="text-lg font-black text-stone-900 dark:text-white">
                  [{previewEntry.card.rarity}] {sanitizeDisplayText(previewEntry.card.name, 30)}
                </h4>
                <div className="text-xs text-stone-600 dark:text-slate-300">
                  剩余可领次数：<b>{previewRes.remaining ?? 0}</b> / {previewRes.maxClaims ?? 1}
                </div>
                {previewRes.isOwnCode && (
                  <div className="text-xs font-bold text-amber-600">
                    ℹ️ 这是你自己生成的送卡码，请分享给好友领取哦
                  </div>
                )}
                {previewRes.alreadyClaimed && (
                  <div className="text-xs font-bold text-amber-600">ℹ️ 你已经领取过这个送卡码了</div>
                )}
                {(previewRes.remaining ?? 0) <= 0 && (
                  <div className="text-xs font-bold text-rose-600">该送卡码已被领完</div>
                )}
                {displayTodayClaimed >= GIFT_DAILY_CLAIM_LIMIT && (
                  <div className="text-xs font-bold text-rose-600">
                    今日领卡已达 3/3 上限，明天再来领取吧
                  </div>
                )}

                <button
                  type="button"
                  disabled={
                    claiming ||
                    previewRes.isOwnCode ||
                    previewRes.alreadyClaimed ||
                    (previewRes.remaining ?? 0) <= 0 ||
                    displayTodayClaimed >= GIFT_DAILY_CLAIM_LIMIT
                  }
                  onClick={handleClaim}
                  className="mt-2 inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-gradient-to-r from-orange-500 to-pink-500 px-6 py-3 text-sm font-extrabold text-white shadow-lg transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Gift className="h-4 w-4" />
                  {claiming ? "正在拆封领取..." : "立即拆封领取这张卡"}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1.2fr_1fr]">
          {/* 左侧选卡 */}
          <div className="rounded-3xl border border-stone-200/80 bg-white/85 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900/75">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-stone-900 dark:text-slate-100">
                选择要赠予好友的已拥有卡片
              </h3>
              <span className="text-[11px] text-stone-400">分享后自己保留卡片 · 受赠卡已隐藏</span>
            </div>

            <div className="relative mt-3">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-stone-400" />
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="筛选已拥有的 VUP 名称或 UID..."
                className="w-full rounded-xl border border-stone-200 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-orange-400 dark:border-slate-700 dark:bg-slate-800"
              />
            </div>

            {giftableCards.length === 0 ? (
              <div className="py-10 text-center text-xs text-stone-400">
                暂无可赠送的卡片（抽到非受赠卡片后即可在此生成送卡码）
              </div>
            ) : (
              <div className="mt-3 grid max-h-[360px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                {giftableCards.map((c) => {
                  const selected = selectedCardId === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setSelectedCardId(c.id);
                        setCreateErr("");
                      }}
                      className={`flex cursor-pointer items-center gap-2 rounded-xl border p-2 text-left text-xs transition ${
                        selected
                          ? "border-orange-500 bg-orange-50 ring-2 ring-orange-400/40 dark:bg-orange-950/30"
                          : "border-stone-200 bg-white hover:border-orange-300 dark:border-slate-700 dark:bg-slate-800"
                      }`}
                    >
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-black ${RARITY_META[c.rarity].badge}`}>
                        {c.rarity}
                      </span>
                      <span className="truncate font-bold text-stone-800 dark:text-slate-100">
                        {sanitizeDisplayText(c.name, 14)}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-4 dark:border-slate-800">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-semibold text-stone-600 dark:text-slate-300">可领人数：</span>
                {[1, 3, 5, 10].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setMaxClaims(n)}
                    className={`cursor-pointer rounded-lg px-2.5 py-1 font-bold ${
                      maxClaims === n
                        ? "bg-orange-500 text-white"
                        : "bg-stone-100 text-stone-600 dark:bg-slate-800 dark:text-slate-300"
                    }`}
                  >
                    {n}人
                  </button>
                ))}
              </div>

              <button
                type="button"
                disabled={!sbOnline || !selectedCardId || creating}
                onClick={handleCreateGift}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-orange-500 to-pink-500 px-5 py-2.5 text-xs font-extrabold text-white shadow transition hover:opacity-95 disabled:opacity-45"
              >
                {creating ? "生成海报与送卡码中..." : "✨ 生成送卡码与分享海报"}
              </button>
            </div>
            {createErr && <div className="mt-2 text-xs font-bold text-rose-600">❌ {createErr}</div>}
          </div>

          {/* 右侧生成结果：海报预览 + 复制按钮 */}
          <div className="rounded-3xl border border-stone-200/80 bg-white/85 p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900/75">
            {createdGift ? (
              <div className="space-y-3 text-center">
                <div className="text-xs font-extrabold text-emerald-600 dark:text-emerald-400">
                  ✅ 送卡码生成成功（可供 {createdGift.maxClaims} 位好友领取）
                </div>
                <img
                  src={createdGift.posterUrl}
                  alt="送卡分享海报"
                  className="mx-auto max-h-[360px] rounded-2xl border border-stone-200 shadow-md dark:border-slate-700"
                />
                <div className="rounded-xl bg-orange-50 px-3 py-2 font-mono text-xs font-extrabold text-orange-700 dark:bg-orange-950/40 dark:text-orange-300">
                  {createdGift.code}
                </div>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadPoster}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-bold text-white dark:bg-orange-500"
                  >
                    <Download className="h-3.5 w-3.5" />
                    保存海报图
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy("code")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedMode === "code" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    {copiedMode === "code" ? "已复制码" : "复制兑换码"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopy("link")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-2 text-xs font-bold text-stone-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    {copiedMode === "link" ? (
                      <Check className="h-3.5 w-3.5 text-emerald-500" />
                    ) : (
                      <Link2 className="h-3.5 w-3.5" />
                    )}
                    {copiedMode === "link" ? "已复制链接" : "复制领卡链接"}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-xs text-stone-400">
                <Gift className="mb-2 h-8 w-8 text-orange-400/60" />
                <p>在左侧选择一张卡片后，将在此生成专属二维码分享海报</p>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
}

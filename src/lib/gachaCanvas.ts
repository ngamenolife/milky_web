"use client";

import QRCode from "qrcode";
import { buildCorsSafeFaceUrl } from "@/lib/gachaGift";
import type { LuckReport } from "@/lib/gachaLuck";
import { sanitizeDisplayText, sanitizeFaceUrl } from "@/lib/gachaSafety";
import { fmtFans, RARITY_META, type VupCard } from "@/lib/gachaTypes";

/** 加载可供 Canvas 绘制的 CORS 安全头像（优先 Edge Function 代理，失败时返回 null 走优雅兜底绘制） */
async function loadCorsSafeImage(rawUrl: string): Promise<HTMLImageElement | null> {
  const cleanUrl = sanitizeFaceUrl(rawUrl);
  const candidates: string[] = [];
  const proxied = buildCorsSafeFaceUrl(cleanUrl);
  if (proxied) candidates.push(proxied);
  candidates.push(cleanUrl);

  for (const url of candidates) {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.referrerPolicy = "no-referrer";
      const timer = window.setTimeout(() => resolve(null), 4500);
      el.onload = () => {
        window.clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      el.src = url;
    });
    if (img) return img;
  }
  return null;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFallbackAvatar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  card: VupCard
) {
  const meta = RARITY_META[card.rarity];
  const grad = ctx.createLinearGradient(x, y, x + size, y + size);
  grad.addColorStop(0, meta.hex);
  grad.addColorStop(1, meta.hexEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(x, y, size, size);

  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.font = `900 ${Math.round(size * 0.34)}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const initial = sanitizeDisplayText(card.name, 4).slice(0, 1) || "V";
  ctx.fillText(initial, x + size / 2, y + size / 2);
}

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text);
  const lines: string[] = [];
  let cur = "";
  for (const ch of chars) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) lines.push(cur);
  if (lines.length === maxLines && chars.join("").length > lines.join("").length) {
    lines[maxLines - 1] = lines[maxLines - 1].slice(0, -1) + "…";
  }
  return lines;
}

export function triggerCanvasDownload(canvas: HTMLCanvasElement, filename: string): void {
  const link = document.createElement("a");
  link.download = filename;
  link.href = canvas.toDataURL("image/png");
  link.click();
}

/** 1. 生成单张高清 TCG 卡片 PNG（720 × 1040） */
export async function renderSingleCardPng(opts: {
  card: VupCard;
  indexNo: number;
  totalPool: number;
  talents?: string[];
}): Promise<HTMLCanvasElement> {
  const { card, indexNo, totalPool, talents = [] } = opts;
  const meta = RARITY_META[card.rarity];
  const W = 720;
  const H = 1040;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // 外框渐变
  const frameGrad = ctx.createLinearGradient(0, 0, W, H);
  frameGrad.addColorStop(0, meta.hex);
  frameGrad.addColorStop(1, meta.hexEnd);
  drawRoundedRect(ctx, 0, 0, W, H, 42);
  ctx.fillStyle = frameGrad;
  ctx.fill();

  // 白色内卡
  drawRoundedRect(ctx, 18, 18, W - 36, H - 36, 32);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // 顶部标题与稀有度徽章
  ctx.fillStyle = "#1c1917";
  ctx.font = "900 38px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(sanitizeDisplayText(card.name, 16), 48, 78);

  const badgeGrad = ctx.createLinearGradient(W - 150, 48, W - 48, 108);
  badgeGrad.addColorStop(0, meta.hex);
  badgeGrad.addColorStop(1, meta.hexEnd);
  drawRoundedRect(ctx, W - 152, 50, 104, 54, 14);
  ctx.fillStyle = badgeGrad;
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 28px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(card.rarity, W - 100, 78);

  // 方形头像主视觉
  const imgX = 48;
  const imgY = 128;
  const imgSize = W - 96;
  ctx.save();
  drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 22);
  ctx.clip();
  const faceImg = await loadCorsSafeImage(card.face);
  if (faceImg) {
    ctx.drawImage(faceImg, imgX, imgY, imgSize, imgSize);
  } else {
    drawFallbackAvatar(ctx, imgX, imgY, imgSize, card);
  }
  ctx.restore();

  ctx.strokeStyle = "#e7e5e4";
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, imgX, imgY, imgSize, imgSize, 22);
  ctx.stroke();

  // UID & 天赋标签
  let curY = imgY + imgSize + 36;
  ctx.fillStyle = "#78716c";
  ctx.font = "600 22px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "left";
  ctx.fillText(`UID: ${card.uid}`, 48, curY);
  if (talents.length > 0) {
    ctx.textAlign = "right";
    ctx.fillStyle = meta.hex;
    ctx.font = "700 21px system-ui, -apple-system, sans-serif";
    ctx.fillText(talents.slice(0, 2).join(" · "), W - 48, curY);
  }

  // 简介愿望
  curY += 40;
  ctx.textAlign = "left";
  ctx.fillStyle = "#44403c";
  ctx.font = "500 23px system-ui, -apple-system, sans-serif";
  const signText =
    sanitizeDisplayText(card.sign, 80) || "活跃于 Bilibili 虚拟主播区的宝藏 VUP。";
  const lines = wrapTextLines(ctx, `“${signText}”`, W - 96, 2);
  lines.forEach((line, idx) => {
    ctx.fillText(line, 48, curY + idx * 32);
  });

  // 分割线 + 粉丝数
  const lineY = H - 182;
  ctx.fillStyle = frameGrad;
  ctx.fillRect(48, lineY, W - 96, 4);

  ctx.fillStyle = "#78716c";
  ctx.font = "600 24px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("B站粉丝数", 48, lineY + 46);

  ctx.fillStyle = "#1c1917";
  ctx.font = "900 48px ui-monospace, SFMono-Regular, monospace";
  ctx.textAlign = "right";
  ctx.fillText(fmtFans(card.fans, false), W - 48, lineY + 46);

  // 底部编号条
  ctx.save();
  drawRoundedRect(ctx, 18, H - 94, W - 36, 76, 0);
  ctx.fillStyle = frameGrad;
  ctx.fill();
  ctx.restore();

  ctx.fillStyle = "#ffffff";
  ctx.font = "800 24px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("🎴 Milky · B站VUP抽卡机", 48, H - 56);
  ctx.textAlign = "right";
  ctx.font = "800 24px ui-monospace, SFMono-Regular, monospace";
  const noStr = String(indexNo).padStart(4, "0");
  ctx.fillText(`${card.rarity} · No.${noStr} / ${totalPool}`, W - 48, H - 56);

  return canvas;
}

/** 2. 生成好友送卡海报 PNG（含卡面 + 二维码 + 25 位兑换码） */
export async function renderGiftPosterPng(opts: {
  card: VupCard;
  code: string;
  shareUrl: string;
  indexNo: number;
  totalPool: number;
}): Promise<HTMLCanvasElement> {
  const { card, code, shareUrl, indexNo, totalPool } = opts;
  const meta = RARITY_META[card.rarity];
  const W = 760;
  const H = 1120;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  // 背景
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1e1b4b");
  bg.addColorStop(0.5, "#312e81");
  bg.addColorStop(1, "#0f172a");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部标题
  ctx.fillStyle = "#fde68a";
  ctx.font = "900 34px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("🎁 好友向你赠送了一张 VUP 实体卡", W / 2, 64);

  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.font = "600 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("扫码或复制下方 25 位送卡码即可免费拆封领取", W / 2, 102);

  // 嵌入缩小版卡面
  const cardCanvas = await renderSingleCardPng({ card, indexNo, totalPool });
  const cardW = 430;
  const cardH = Math.round((cardW * 1040) / 720);
  ctx.drawImage(cardCanvas, (W - cardW) / 2, 132, cardW, cardH);

  // 底部二维码与兑换码白卡
  const boxY = 132 + cardH + 28;
  const boxH = H - boxY - 34;
  drawRoundedRect(ctx, 40, boxY, W - 80, boxH, 26);
  ctx.fillStyle = "#ffffff";
  ctx.fill();

  // 生成二维码到临时 Canvas
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, shareUrl, {
    width: 210,
    margin: 1,
    color: { dark: "#1c1917", light: "#ffffff" },
  });
  ctx.drawImage(qrCanvas, 66, boxY + (boxH - 210) / 2, 210, 210);

  // 右侧兑换码信息
  const textX = 300;
  ctx.textAlign = "left";
  ctx.fillStyle = meta.hex;
  ctx.font = "900 24px system-ui, -apple-system, sans-serif";
  ctx.fillText(`[${card.rarity}] ${sanitizeDisplayText(card.name, 14)}`, textX, boxY + 62);

  ctx.fillStyle = "#78716c";
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  ctx.fillText("25 位专属送卡码：", textX, boxY + 104);

  drawRoundedRect(ctx, textX, boxY + 122, W - 40 - textX - 24, 52, 12);
  ctx.fillStyle = "#fff7ed";
  ctx.fill();
  ctx.fillStyle = "#c2410c";
  ctx.font = "800 18px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(code, textX + 14, boxY + 154);

  ctx.fillStyle = "#57534e";
  ctx.font = "600 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("微信/手机扫码或访问 milkyvtuber.space/gacha", textX, boxY + 206);
  ctx.fillText("支持在「礼物」页上传此图自动识别领取", textX, boxY + 234);

  return canvas;
}

/** 3. 生成本次抽卡战绩分享长图 PNG（含欧非指数与卡面缩略图） */
export async function renderDrawSummaryPng(opts: {
  items: Array<{ card: VupCard; isNew: boolean }>;
  luck: LuckReport;
  level: number;
  totalDraws: number;
  ownedCount: number;
  totalPool: number;
}): Promise<HTMLCanvasElement> {
  const { items, luck, level, totalDraws, ownedCount, totalPool } = opts;
  const shown = items.slice(0, 10);
  const cols = shown.length <= 3 ? shown.length : 5;
  const rows = Math.ceil(shown.length / Math.max(1, cols));

  const W = 900;
  const cardW = cols <= 3 ? 230 : 156;
  const cardH = cols <= 3 ? 280 : 206;
  const gap = 16;
  const headerH = 210;
  const footerH = 110;
  const H = headerH + rows * (cardH + gap) + footerH;

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#fff7ed");
  bg.addColorStop(0.5, "#ffffff");
  bg.addColorStop(1, "#fdf2f8");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // 顶部横幅
  const bannerGrad = ctx.createLinearGradient(36, 28, W - 36, 176);
  bannerGrad.addColorStop(0, "#f97316");
  bannerGrad.addColorStop(1, "#ec4899");
  drawRoundedRect(ctx, 36, 28, W - 72, 152, 24);
  ctx.fillStyle = bannerGrad;
  ctx.fill();

  ctx.fillStyle = "#ffffff";
  ctx.textAlign = "left";
  ctx.font = "900 34px system-ui, -apple-system, sans-serif";
  ctx.fillText(`🎴 Milky · B站VUP抽卡战绩 (${items.length}连)`, 66, 78);

  ctx.font = "700 20px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "rgba(255,255,255,0.92)";
  ctx.fillText(
    `Lv.${level} · 累计 ${totalDraws} 抽 · 图鉴 ${ownedCount} / ${totalPool}`,
    66,
    120
  );
  ctx.font = "600 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(luck.comment, 66, 154);

  // 右上角欧非指数徽章
  drawRoundedRect(ctx, W - 266, 48, 204, 112, 18);
  ctx.fillStyle = "rgba(255,255,255,0.18)";
  ctx.fill();
  ctx.textAlign = "center";
  ctx.fillStyle = "#fef08a";
  ctx.font = "800 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${luck.tierEmoji} ${luck.tierTitle}`, W - 164, 82);
  ctx.fillStyle = "#ffffff";
  ctx.font = "900 40px ui-monospace, SFMono-Regular, monospace";
  ctx.fillText(`${luck.index}`, W - 164, 128);

  // 网格绘制卡面缩略图
  const totalGridW = cols * cardW + (cols - 1) * gap;
  const startX = (W - totalGridW) / 2;

  for (let i = 0; i < shown.length; i++) {
    const { card, isNew } = shown[i];
    const meta = RARITY_META[card.rarity];
    const r = Math.floor(i / cols);
    const c = i % cols;
    const x = startX + c * (cardW + gap);
    const y = headerH + r * (cardH + gap);

    const fGrad = ctx.createLinearGradient(x, y, x + cardW, y + cardH);
    fGrad.addColorStop(0, meta.hex);
    fGrad.addColorStop(1, meta.hexEnd);
    drawRoundedRect(ctx, x, y, cardW, cardH, 16);
    ctx.fillStyle = fGrad;
    ctx.fill();

    drawRoundedRect(ctx, x + 4, y + 4, cardW - 8, cardH - 8, 13);
    ctx.fillStyle = "#ffffff";
    ctx.fill();

    const avatarSize = cardW - 24;
    const ax = x + 12;
    const ay = y + 12;
    ctx.save();
    drawRoundedRect(ctx, ax, ay, avatarSize, avatarSize, 10);
    ctx.clip();
    const img = await loadCorsSafeImage(card.face);
    if (img) ctx.drawImage(img, ax, ay, avatarSize, avatarSize);
    else drawFallbackAvatar(ctx, ax, ay, avatarSize, card);
    ctx.restore();

    // 稀有度角标
    drawRoundedRect(ctx, ax + 6, ay + 6, 46, 22, 6);
    ctx.fillStyle = meta.hex;
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.font = "900 13px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(card.rarity, ax + 29, ay + 21);

    if (isNew) {
      drawRoundedRect(ctx, ax + avatarSize - 46, ay + 6, 40, 22, 6);
      ctx.fillStyle = "#e11d48";
      ctx.fill();
      ctx.fillStyle = "#ffffff";
      ctx.fillText("NEW", ax + avatarSize - 26, ay + 21);
    }

    ctx.fillStyle = "#1c1917";
    ctx.font = "800 15px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(sanitizeDisplayText(card.name, 9), x + cardW / 2, ay + avatarSize + 24);
  }

  // 页脚
  ctx.fillStyle = "#78716c";
  ctx.font = "700 19px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("来试试能不能抽到你的推 👉 https://milkyvtuber.space/gacha", W / 2, H - 46);

  return canvas;
}

/** 4. 上传图片识别二维码（优先原生 BarcodeDetector，自动降级动态导入 jsQR） */
export async function decodeQrFromImageFile(file: File): Promise<string | null> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return null;

  try {
    // 1. 优先尝试浏览器原生 BarcodeDetector
    const win = window as unknown as {
      BarcodeDetector?: new (opts: { formats: string[] }) => {
        detect: (src: ImageBitmap) => Promise<Array<{ rawValue?: string }>>;
      };
    };
    if (typeof win.BarcodeDetector === "function") {
      try {
        const detector = new win.BarcodeDetector({ formats: ["qr_code"] });
        const codes = await detector.detect(bitmap);
        const hit = codes.find((c) => typeof c.rawValue === "string" && c.rawValue.trim());
        if (hit?.rawValue) return hit.rawValue.trim();
      } catch {
        // 部分浏览器构造成功但检测失败，继续走 jsQR 兜底
      }
    }

    // 2. 降级使用按需加载的 jsQR 纯 JS 解码
    const maxDim = 1200;
    const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const imgData = ctx.getImageData(0, 0, w, h);

    const jsQRModule = await import("jsqr");
    const jsQR = jsQRModule.default;
    const decoded = jsQR(imgData.data, w, h, { inversionAttempts: "attemptBoth" });
    return decoded?.data?.trim() || null;
  } finally {
    bitmap.close();
  }
}

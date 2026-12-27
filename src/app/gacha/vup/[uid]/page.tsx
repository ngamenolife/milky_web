import fs from "node:fs";
import path from "node:path";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import VupProfileClient from "@/components/VupProfileClient";
import { sanitizeDisplayText, sanitizeFaceUrl } from "@/lib/gachaSafety";
import {
  buildPoolAnalyticsIndex,
  getCardAnalytics,
  type PoolAnalyticsIndex,
} from "@/lib/gachaStats";
import type { PoolPayload, VupCard } from "@/lib/gachaTypes";

interface CachedPool {
  cards: VupCard[];
  byUid: Map<string, { card: VupCard; no: number }>;
  analyticsIndex: PoolAnalyticsIndex;
}

let cachedPool: CachedPool | null = null;

function loadPoolAtBuild(): CachedPool {
  if (cachedPool) return cachedPool;
  const filePath = path.join(process.cwd(), "public", "data", "bv-gacha-pool.json");
  const raw = JSON.parse(fs.readFileSync(filePath, "utf-8")) as PoolPayload;
  const cards: VupCard[] = (raw.cards || []).map((c) => ({
    ...c,
    name: sanitizeDisplayText(c.name, 30) || `VUP-${c.uid}`,
    face: sanitizeFaceUrl(c.face),
    sign: sanitizeDisplayText(c.sign, 80),
  }));

  const byUid = new Map<string, { card: VupCard; no: number }>();
  cards.forEach((c, idx) => {
    // 同一 UID 若存在普通卡与 SP 卡，优先展示普通卡作为基础档案（若仅 SP 卡则保留）
    if (!byUid.has(c.uid) || (!c.isSpecial && byUid.get(c.uid)?.card.isSpecial)) {
      byUid.set(c.uid, { card: c, no: idx + 1 });
    }
  });

  cachedPool = {
    cards,
    byUid,
    analyticsIndex: buildPoolAnalyticsIndex(cards),
  };
  return cachedPool;
}

export async function generateStaticParams(): Promise<Array<{ uid: string }>> {
  const { byUid } = loadPoolAtBuild();
  return Array.from(byUid.keys()).map((uid) => ({ uid }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ uid: string }>;
}): Promise<Metadata> {
  const { uid } = await params;
  const { byUid } = loadPoolAtBuild();
  const entry = byUid.get(uid);
  if (!entry) {
    return { title: "VUP 档案未找到 | Milky B站VUP抽卡机" };
  }
  return {
    title: `[${entry.card.rarity}] ${entry.card.name} · VUP 实体卡档案 | MilkyTube`,
    description: `${entry.card.name}（UID:${entry.card.uid}）的 3D 实体卡面、六维雷达数据与全站抽卡统计，来 Milky 站试试能不能抽到你的推！`,
  };
}

export default async function VupProfilePage({
  params,
}: {
  params: Promise<{ uid: string }>;
}) {
  const { uid } = await params;
  const { cards, byUid, analyticsIndex } = loadPoolAtBuild();
  const entry = byUid.get(uid);
  if (!entry) notFound();

  const analytics = getCardAnalytics(entry.card, analyticsIndex);

  return (
    <VupProfileClient
      card={entry.card}
      indexNo={entry.no}
      totalPool={cards.length}
      analytics={analytics}
    />
  );
}

"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  FastForward,
  Pause,
  Play,
  RefreshCw,
  Swords,
  Trophy,
  Upload,
} from "lucide-react";
import type { VupCard } from "@/lib/gachaTypes";
import type { ValidatedGachaSave } from "@/lib/gachaSafety";
import { sanitizeFaceUrl } from "@/lib/gachaSafety";
import { HAS_SUPABASE_CONFIG, SUPABASE_ANON_KEY, SUPABASE_URL } from "@/lib/supabaseEnv";
import PvpBuildStudio from "@/components/PvpBuildStudio";
import {
  createInitialCodexState,
  loadTalentCodex,
  saveTalentCodex,
  type TalentCodexState,
} from "@/lib/gachaTalents";
import {
  AI_TENDENCY_META,
  CORE_BOX_SLOTS,
  DEFAULT_MIND_CARDS,
  MECHANIC_META,
  MIND_CARDS,
  PVP_MAX_PROTOCOLS,
  PVP_MAX_TEAM_COST,
  PVP_PROTOCOLS,
  PVP_TEAM_SIZE,
  RARITY_PVP_COST,
  ROUND_GOAL_META,
  STRATEGY_META,
  STRATEGY_ORDER,
  TACTICAL_STYLE_META,
  buildPvpUnit,
  buildTeamSnapshot,
  computePvpRewards,
  generateAiOpponent,
  getCardStars,
  getPvpTier,
  recommendStarterTeam,
  simulateFullAutoBattle,
  validateTeamCost,
  type AiTendency,
  type BattleEvent,
  type BattleState,
  type MindCardId,
  type ProtocolId,
  type PvpTeamSnapshot,
  type TacticalStyle,
} from "@/lib/gachaPvp";

interface PvpArenaPanelProps {
  pool: VupCard[];
  save: ValidatedGachaSave;
  onUpdateDeck: (deckIds: string[], protocols: ProtocolId[]) => void;
  onBattleComplete: (result: {
    winner: "player" | "enemy" | "draw";
    ratingDelta: number;
    expGain: number;
    pointsGain: number;
  }) => void;
}

const RARITY_BADGE: Record<string, string> = {
  SP: "bg-gradient-to-r from-amber-500 via-orange-500 to-pink-500 text-white",
  LR: "bg-gradient-to-r from-rose-500 to-amber-500 text-white",
  UR: "bg-gradient-to-r from-purple-600 to-indigo-500 text-white",
  SSR: "bg-amber-500 text-white",
  SR: "bg-sky-500 text-white",
  R: "bg-emerald-500 text-white",
  N: "bg-stone-400 text-white",
};

const STYLE_CYCLE: TacticalStyle[] = ["pojun", "zhongjian", "tanlang"];

export function PvpArenaPanel({
  pool,
  save,
  onUpdateDeck,
  onBattleComplete,
}: PvpArenaPanelProps) {
  const poolById = useMemo(() => new Map(pool.map((c) => [c.id, c])), [pool]);
  const ownedCards = useMemo(
    () =>
      pool
        .filter((c) => (save.owned[c.id] || 0) > 0)
        .sort((a, b) => {
          const ca = RARITY_PVP_COST[a.rarity] || 1;
          const cb = RARITY_PVP_COST[b.rarity] || 1;
          if (cb !== ca) return cb - ca;
          return (save.owned[b.id] || 1) - (save.owned[a.id] || 1);
        }),
    [pool, save.owned]
  );

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const validSaved = save.pvpDeckIds.filter((id) => (save.owned[id] || 0) > 0 && poolById.has(id));
    if (validSaved.length === PVP_TEAM_SIZE) return validSaved;
    return recommendStarterTeam(pool, save.owned).map((c) => c.id);
  });

  const [unitStyles, setUnitStyles] = useState<TacticalStyle[]>(["pojun", "zhongjian", "tanlang"]);
  const [mindCards, setMindCards] = useState<Record<string, MindCardId>>({ ...DEFAULT_MIND_CARDS });
  const [codex, setCodex] = useState<TalentCodexState>(() => createInitialCodexState());

  useEffect(() => {
    setCodex(loadTalentCodex());
  }, []);

  const handleUpdateCodex = (next: TalentCodexState) => {
    setCodex(next);
    saveTalentCodex(next);
  };
  const [selectedProtocols, setSelectedProtocols] = useState<ProtocolId[]>(() => {
    const validSet = new Set(PVP_PROTOCOLS.map((p) => p.id));
    const saved = save.pvpProtocols.filter((p): p is ProtocolId => validSet.has(p as ProtocolId));
    return saved.length > 0 ? saved.slice(0, PVP_MAX_PROTOCOLS) : ["first_strike", "star_barrier"];
  });

  const [pickerSearch, setPickerSearch] = useState("");
  const [displayName, setDisplayName] = useState("宇宙猫耳应援队");
  const [matching, setMatching] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // 实时自动演武回放状态
  const [replay, setReplay] = useState<{
    finalState: BattleState;
    events: BattleEvent[];
  } | null>(null);
  const [playIdx, setPlayIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speed, setSpeed] = useState<1 | 2 | 4>(1);
  const [rewarded, setRewarded] = useState(false);
  const [lastReward, setLastReward] = useState<{
    ratingDelta: number;
    expGain: number;
    pointsGain: number;
  } | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const selectedCards = useMemo(
    () => selectedIds.map((id) => poolById.get(id)).filter((c): c is VupCard => Boolean(c)),
    [selectedIds, poolById]
  );
  const costCheck = useMemo(() => validateTeamCost(selectedCards), [selectedCards]);

  const playerSnapshot = useMemo(() => {
    if (!costCheck.ok) return null;
    return buildTeamSnapshot(
      displayName,
      save.pvpRating,
      selectedCards,
      save.owned,
      selectedProtocols,
      undefined,
      unitStyles,
      mindCards,
      codex.profiles
    );
  }, [costCheck.ok, displayName, save.pvpRating, selectedCards, save.owned, selectedProtocols, unitStyles, mindCards, codex.profiles]);

  const tier = getPvpTier(save.pvpRating);

  const filteredOwned = useMemo(() => {
    const q = pickerSearch.trim().toLowerCase();
    const list = q
      ? ownedCards.filter((c) => c.name.toLowerCase().includes(q) || c.uid.includes(q) || c.rarity.toLowerCase() === q)
      : ownedCards;
    return list.slice(0, 60);
  }, [ownedCards, pickerSearch]);

  // 驱动实时舞台事件流回放
  useEffect(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (!replay || paused) return;
    if (playIdx >= replay.events.length - 1) return;

    const intervalMs = speed === 4 ? 220 : speed === 2 ? 460 : 850;
    timerRef.current = setInterval(() => {
      setPlayIdx((prev) => {
        if (prev >= replay.events.length - 1) return prev;
        return prev + 1;
      });
    }, intervalMs);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [replay, paused, speed, playIdx]);

  // 播放完毕触发结算奖励（仅一次）
  useEffect(() => {
    if (!replay || rewarded) return;
    if (playIdx >= replay.events.length - 1 && replay.finalState.winner) {
      setRewarded(true);
      const reward = computePvpRewards(
        save.pvpRating,
        replay.finalState.enemyTeam.rating,
        replay.finalState.winner
      );
      setLastReward(reward);
      onBattleComplete({
        winner: replay.finalState.winner,
        ...reward,
      });
    }
  }, [replay, playIdx, rewarded, save.pvpRating, onBattleComplete]);

  const toggleCard = (cardId: string) => {
    let next: string[];
    if (selectedIds.includes(cardId)) {
      next = selectedIds.filter((id) => id !== cardId);
    } else if (selectedIds.length < PVP_TEAM_SIZE) {
      next = [...selectedIds, cardId];
    } else {
      next = [...selectedIds.slice(1), cardId];
    }
    setSelectedIds(next);
    if (next.length === PVP_TEAM_SIZE) onUpdateDeck(next, selectedProtocols);
  };

  const cycleUnitStyle = (slotIdx: number) => {
    setUnitStyles((prev) => {
      const next = [...prev];
      const cur = next[slotIdx] || "zhongjian";
      next[slotIdx] = STYLE_CYCLE[(STYLE_CYCLE.indexOf(cur) + 1) % STYLE_CYCLE.length];
      return next;
    });
  };

  const cycleMindCard = (slotId: string) => {
    setMindCards((prev) => {
      const cur = prev[slotId] || "angel_step";
      const idx = MIND_CARDS.findIndex((m) => m.id === cur);
      const nextCard = MIND_CARDS[(idx + 1) % MIND_CARDS.length].id;
      return { ...prev, [slotId]: nextCard };
    });
  };

  const toggleProtocol = (id: ProtocolId) => {
    let next: ProtocolId[];
    if (selectedProtocols.includes(id)) {
      next = selectedProtocols.filter((p) => p !== id);
    } else if (selectedProtocols.length < PVP_MAX_PROTOCOLS) {
      next = [...selectedProtocols, id];
    } else {
      next = [selectedProtocols[1], id];
    }
    setSelectedProtocols(next);
    if (selectedIds.length === PVP_TEAM_SIZE) onUpdateDeck(selectedIds, next);
  };

  const handleAutoRecommend = () => {
    const rec = recommendStarterTeam(pool, save.owned);
    const ids = rec.map((c) => c.id);
    setSelectedIds(ids);
    if (ids.length === PVP_TEAM_SIZE) onUpdateDeck(ids, selectedProtocols);
    setStatusNotice("已为你挑选总 Cost ≤ 12 的高战力均衡小队！");
  };

  const handleUploadDefenseDeck = async () => {
    if (!playerSnapshot || !costCheck.ok) return;
    if (!HAS_SUPABASE_CONFIG) {
      setStatusNotice("当前为离线本地模式，配置 Supabase 环境变量后可上传全站防守阵容参与天梯。");
      return;
    }
    setUploading(true);
    setStatusNotice(null);
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/pvp-arena`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SUPABASE_ANON_KEY,
          Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          action: "upsert_deck",
          anonId: save.anonId || "anon",
          displayName,
          rating: save.pvpRating,
          wins: save.pvpWins,
          losses: save.pvpLosses,
          deckCardIds: selectedIds,
          deckCopies: selectedIds.map((id) => save.owned[id] || 1),
          protocols: selectedProtocols,
          totalCost: costCheck.totalCost,
          tendency: "balanced",
        }),
      });
      if (!res.ok) throw new Error("上传失败");
      setStatusNotice("✅ 防守阵容已同步至全站天梯！");
    } catch {
      setStatusNotice("防守阵容暂未同步（后端函数未部署或网络超时），离线实时演武不受影响。");
    } finally {
      setUploading(false);
    }
  };

  const handleStartLiveBattle = async () => {
    if (!playerSnapshot) return;
    setMatching(true);
    setStatusNotice(null);
    setLastReward(null);
    setRewarded(false);

    let enemyTeam: PvpTeamSnapshot | null = null;
    if (HAS_SUPABASE_CONFIG) {
      try {
        const res = await fetch(`${SUPABASE_URL}/functions/v1/pvp-arena`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            apikey: SUPABASE_ANON_KEY,
            Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({
            action: "match",
            anonId: save.anonId || "anon",
            rating: save.pvpRating,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const opp = data?.opponent;
          if (opp && Array.isArray(opp.deck_card_ids) && opp.deck_card_ids.length === 3) {
            const oppCards = opp.deck_card_ids
              .map((id: string) => poolById.get(id))
              .filter((c: VupCard | undefined): c is VupCard => Boolean(c));
            if (oppCards.length === 3) {
              const fakeOwned: Record<string, number> = {};
              oppCards.forEach((c: VupCard, idx: number) => {
                fakeOwned[c.id] = Number(opp.deck_copies?.[idx] || 1);
              });
              enemyTeam = buildTeamSnapshot(
                String(opp.display_name || "全站挑战者"),
                Number(opp.rating || save.pvpRating),
                oppCards,
                fakeOwned,
                (opp.protocols || []) as ProtocolId[],
                (opp.tendency || "balanced") as AiTendency
              );
            }
          }
        }
      } catch {
        // 降级本地段位阵容
      }
    }

    if (!enemyTeam) {
      enemyTeam = generateAiOpponent(pool, save.pvpRating, Date.now());
    }

    const sim = simulateFullAutoBattle(playerSnapshot, enemyTeam, Date.now());
    setReplay({ finalState: sim.finalState, events: sim.allEvents });
    setPlayIdx(0);
    setPaused(false);
    setMatching(false);
  };

  if (ownedCards.length < PVP_TEAM_SIZE) {
    return (
      <section className="rounded-3xl border border-orange-200/80 bg-white/90 p-8 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900">
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-orange-100 text-2xl">⚔️</div>
        <h2 className="mt-3 text-lg font-extrabold text-stone-900 dark:text-white">虚环实机风 · 3v3 自动演武舞台</h2>
        <p className="mt-1.5 text-sm text-stone-500 dark:text-slate-400">
          你目前拥有 {ownedCards.length} 张不同 VUP 卡，至少收集 3 张不同卡片即可进入芯盒编队与舞台演武！
        </p>
      </section>
    );
  }

  // 当前播放帧数据
  const currentEv = replay ? replay.events[Math.min(playIdx, replay.events.length - 1)] : null;
  const replayFinished = Boolean(replay && playIdx >= replay.events.length - 1);
  const activePlayerIdx =
    currentEv?.side === "player" && currentEv.actorIndex !== undefined
      ? currentEv.actorIndex
      : ((currentEv?.round || 1) - 1) % PVP_TEAM_SIZE;
  const activeEnemyIdx =
    currentEv?.side === "enemy" && currentEv.actorIndex !== undefined
      ? currentEv.actorIndex
      : ((currentEv?.round || 1) - 1) % PVP_TEAM_SIZE;

  return (
    <section className="space-y-5">
      {/* 顶部赛事段位条 */}
      <div className="rounded-3xl border border-purple-200/80 bg-gradient-to-r from-slate-900 via-indigo-950 to-purple-950 p-4 text-white shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-pink-500 to-amber-400 text-xl shadow">
              <Swords className="h-5 w-5 text-white" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-extrabold tracking-tight sm:text-lg">
                  虚环模式 · 芯盒构筑 & 实时演武舞台
                </h2>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${tier.badgeClass}`}>
                  {tier.emoji} {tier.name} · {save.pvpRating} 分
                </span>
              </div>
              <p className="mt-0.5 text-xs text-purple-200/85">
                战前芯盒拼图 + 中坚/破军/贪狼风格 · 战中 3 回合自动实时动作演武 · Cost ≤ {PVP_MAX_TEAM_COST} 平衡 · {save.pvpWins} 胜 {save.pvpLosses} 负
              </p>
            </div>
          </div>

          {replay && (
            <button
              type="button"
              onClick={() => {
                setReplay(null);
                setLastReward(null);
              }}
              className="cursor-pointer rounded-xl border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
            >
              ← 返回芯盒编队
            </button>
          )}
        </div>
      </div>

      {statusNotice && (
        <div className="rounded-2xl border border-amber-200 bg-amber-50/90 px-4 py-2.5 text-xs font-semibold text-amber-900">
          {statusNotice}
        </div>
      )}

      {/* ========= 阶段 A：战前「芯盒」网格构筑 ========= */}
      {!replay ? (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="space-y-4 lg:col-span-6">
            {/* 芯盒站位（01/02/03） + 战术风格切换 */}
            <div className="rounded-3xl border border-purple-200/80 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-stone-900 dark:text-white">
                  🧩 芯盒站位与战术风格 ({selectedCards.length}/{PVP_TEAM_SIZE})
                </h3>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${
                    costCheck.totalCost <= PVP_MAX_TEAM_COST
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-rose-100 text-rose-700"
                  }`}
                >
                  Cost {costCheck.totalCost} / {PVP_MAX_TEAM_COST}
                </span>
              </div>

              <div className="mt-3 grid grid-cols-3 gap-2.5">
                {[0, 1, 2].map((slot) => {
                  const c = selectedCards[slot];
                  const style = unitStyles[slot] || "zhongjian";
                  const styleMeta = TACTICAL_STYLE_META[style];
                  if (!c) {
                    return (
                      <div
                        key={slot}
                        className="flex h-44 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-stone-200 text-xs text-stone-400"
                      >
                        0{slot + 1} 号位空缺
                      </div>
                    );
                  }
                  const u = buildPvpUnit(c, save.owned[c.id] || 1, style);
                  return (
                    <div
                      key={c.id}
                      className="flex flex-col rounded-2xl border-2 border-purple-200/90 bg-gradient-to-b from-purple-50/50 to-white p-2 dark:border-slate-700 dark:from-slate-800 dark:to-slate-900"
                    >
                      <div className="flex items-center justify-between text-[10px]">
                        <span className="rounded bg-slate-900 px-1.5 py-0.5 font-mono font-extrabold text-white">
                          0{slot + 1}
                        </span>
                        <span className={`rounded px-1.5 py-0.5 font-extrabold ${RARITY_BADGE[c.rarity]}`}>
                          {c.rarity} · C{u.cost}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => toggleCard(c.id)}
                        title="点击移出该站位"
                        className="mt-1.5 cursor-pointer"
                      >
                        <img
                          src={sanitizeFaceUrl(c.face)}
                          alt={c.name}
                          referrerPolicy="no-referrer"
                          className="mx-auto h-14 w-14 rounded-xl object-cover shadow"
                        />
                        <div className="mt-1 truncate text-center text-xs font-extrabold text-stone-900 dark:text-white">
                          {c.name}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => cycleUnitStyle(slot)}
                        className={`mt-1.5 cursor-pointer rounded-xl px-2 py-1 text-[10px] font-extrabold transition hover:brightness-95 ${styleMeta.badgeClass}`}
                        title="点击切换战术风格（中坚/破军/贪狼）"
                      >
                        {styleMeta.emoji} {styleMeta.label} ↻
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* 芯盒相邻心得卡插槽（贴着谁就给谁加 Buff） */}
              <div className="mt-4">
                <div className="flex items-center justify-between text-xs font-extrabold text-stone-800 dark:text-slate-200">
                  <span>✨ 芯盒心得卡插槽（点击切换，相邻站位生效）</span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {CORE_BOX_SLOTS.map((slot) => {
                    const cardDef = MIND_CARDS.find((m) => m.id === mindCards[slot.slotId]) || MIND_CARDS[0];
                    return (
                      <button
                        key={slot.slotId}
                        type="button"
                        onClick={() => cycleMindCard(slot.slotId)}
                        className={`cursor-pointer rounded-2xl border p-2.5 text-left transition hover:brightness-95 ${cardDef.colorClass}`}
                      >
                        <div className="flex items-center justify-between text-[10px] font-bold opacity-80">
                          <span>{slot.label}</span>
                          <span>点击更换 ↻</span>
                        </div>
                        <div className="mt-0.5 text-xs font-extrabold">
                          {cardDef.emoji} {cardDef.name}
                        </div>
                        <div className="mt-0.5 line-clamp-1 text-[10px] opacity-85">{cardDef.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {!costCheck.ok && costCheck.error && (
                <p className="mt-2 text-xs font-bold text-rose-600">{costCheck.error}</p>
              )}

              {playerSnapshot && (
                <div className="mt-3 rounded-2xl bg-stone-50 p-3 dark:bg-slate-800/80">
                  <div className="flex items-center justify-between text-xs font-bold text-stone-700 dark:text-slate-200">
                    <span>❤️ 全队同接（共享 HP）</span>
                    <span className="text-rose-600">{playerSnapshot.maxHp}</span>
                  </div>
                  <div className="mt-2 grid grid-cols-4 gap-1.5 text-center text-[11px]">
                    {STRATEGY_ORDER.map((st) => (
                      <div key={st} className="rounded-xl bg-white py-1 shadow-sm dark:bg-slate-900">
                        <div className="text-stone-400">
                          {STRATEGY_META[st].emoji} {STRATEGY_META[st].label}
                        </div>
                        <div className="font-extrabold text-stone-900 dark:text-white">
                          {playerSnapshot.teamStats[st]}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="mt-3 flex items-center gap-2">
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value.slice(0, 20))}
                  placeholder="输入战队名称"
                  className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs font-semibold text-stone-800 dark:border-slate-700 dark:bg-slate-800 dark:text-white"
                />
                <button
                  type="button"
                  onClick={handleAutoRecommend}
                  className="shrink-0 cursor-pointer rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  ✨ 推荐阵容
                </button>
              </div>

              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={!costCheck.ok || matching}
                  onClick={handleStartLiveBattle}
                  className="flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-500 via-orange-500 to-amber-500 py-2.5 text-sm font-extrabold text-white shadow-md hover:brightness-105 disabled:opacity-45"
                >
                  <Swords className="h-4 w-4" />
                  {matching ? "正在接入舞台..." : "登上舞台 · 自动实时演武"}
                </button>
                <button
                  type="button"
                  disabled={!costCheck.ok || uploading}
                  onClick={handleUploadDefenseDeck}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-2xl border border-indigo-200 bg-indigo-50 px-3 py-2.5 text-xs font-bold text-indigo-700 hover:bg-indigo-100 disabled:opacity-45"
                >
                  <Upload className="h-3.5 w-3.5" />
                  {uploading ? "上传中..." : "上传防守阵"}
                </button>
              </div>
            </div>

            {/* 预设阵型协议 */}
            <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-sm font-extrabold text-stone-900 dark:text-white">
                📐 预设阵型协议 ({selectedProtocols.length}/{PVP_MAX_PROTOCOLS})
              </h3>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {PVP_PROTOCOLS.map((p) => {
                  const active = selectedProtocols.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => toggleProtocol(p.id)}
                      className={`cursor-pointer rounded-2xl border p-2.5 text-left transition ${
                        active
                          ? "border-purple-400 bg-purple-50/80 shadow-sm dark:bg-purple-500/20"
                          : "border-stone-200 bg-stone-50/60 hover:bg-stone-100 dark:border-slate-700 dark:bg-slate-800/60"
                      }`}
                    >
                      <div className="flex items-center justify-between text-xs font-extrabold text-stone-900 dark:text-white">
                        <span>
                          {p.emoji} {p.name}
                        </span>
                        {active && <span className="text-[10px] text-purple-600">已激活</span>}
                      </div>
                      <p className="mt-0.5 text-[11px] text-stone-500 dark:text-slate-400">{p.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 术法自由搭配（1本命+2主动+1被动）+ 264天赋洗练升阶 + 见闻册 */}
          {selectedCards.length > 0 && (
            <div className="lg:col-span-12">
              <PvpBuildStudio
                squadCards={selectedCards}
                codex={codex}
                onUpdateCodex={handleUpdateCodex}
              />
            </div>
          )}

          {/* 右：选手池 */}
          <div className="rounded-3xl border border-stone-200 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 lg:col-span-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-stone-900 dark:text-white">
                  我的 VUP 选手库（共 {ownedCards.length} 位）
                </h3>
                <p className="text-[11px] text-stone-400">重复卡自动升星（最高 5★ +12%），高星 R/SR 配合芯盒可轻松掀翻高稀有度</p>
              </div>
              <input
                type="text"
                value={pickerSearch}
                onChange={(e) => setPickerSearch(e.target.value)}
                placeholder="搜名字 / 稀有度"
                className="w-40 rounded-xl border border-stone-200 bg-stone-50 px-3 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
            </div>

            <div className="mt-3 grid max-h-[600px] grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
              {filteredOwned.map((c) => {
                const picked = selectedIds.includes(c.id);
                const copies = save.owned[c.id] || 1;
                const stars = getCardStars(copies);
                const cost = RARITY_PVP_COST[c.rarity] || 1;
                const u = buildPvpUnit(c, copies);
                const mech = MECHANIC_META[u.mechanic];
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => toggleCard(c.id)}
                    className={`cursor-pointer rounded-2xl border p-2 text-left transition ${
                      picked
                        ? "border-purple-500 bg-purple-50/80 ring-2 ring-purple-300 dark:bg-purple-500/20"
                        : "border-stone-200 bg-white hover:border-purple-300 dark:border-slate-700 dark:bg-slate-800/70"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={`rounded px-1.5 py-0.5 font-extrabold ${RARITY_BADGE[c.rarity]}`}>
                        {c.rarity}
                      </span>
                      <span className="font-bold text-stone-500">Cost {cost}</span>
                    </div>
                    <div className="mt-1.5 flex items-center gap-2">
                      <img
                        src={sanitizeFaceUrl(c.face)}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 shrink-0 rounded-xl object-cover"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-bold text-stone-900 dark:text-white">{c.name}</div>
                        <div className="text-[10px] text-amber-600">
                          {"★".repeat(stars)} <span className="text-stone-400">×{copies}</span>
                        </div>
                      </div>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[10px]">
                      <span className={`rounded px-1.5 py-0.5 font-bold ${mech.badgeClass}`}>
                        {mech.emoji} {mech.label}
                      </span>
                      <span className="text-stone-400">HP {u.hpContribution}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        /* ========= 阶段 B：《虚环》实机风实时自动演武舞台 ========= */
        <div className="space-y-4">
          {currentEv && (
            <div className="relative overflow-hidden rounded-3xl border-2 border-purple-500/50 bg-gradient-to-b from-[#1a0b2e] via-[#271147] to-[#120720] p-4 text-white shadow-2xl">
              {/* 顶部 HUD（1:1 致敬实机 16:40：3头像 + 公共百分比血条 + 倒计时 + ROUND） */}
              <div className="grid grid-cols-12 items-center gap-2">
                {/* 我方 3 头像 + 血条 */}
                <div className="col-span-5 space-y-1.5">
                  <div className="flex items-center gap-1.5">
                    {replay.finalState.playerTeam.units.map((u, idx) => (
                      <div
                        key={u.card.id}
                        className={`relative h-9 w-9 overflow-hidden rounded-xl border-2 transition ${
                          idx === activePlayerIdx
                            ? "scale-110 border-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.8)]"
                            : "border-white/25 opacity-60"
                        }`}
                      >
                        <img
                          src={sanitizeFaceUrl(u.card.face)}
                          alt={u.card.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                    <span className="ml-auto font-mono text-sm font-black text-sky-300">
                      {Math.max(
                        0,
                        Math.round((currentEv.playerHp / Math.max(1, replay.finalState.playerTeam.maxHp)) * 100)
                      )}
                      %
                    </span>
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-300 transition-all duration-300"
                      style={{
                        width: `${Math.max(
                          0,
                          Math.round((currentEv.playerHp / Math.max(1, replay.finalState.playerTeam.maxHp)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-sky-200/80">
                    <span>同接 {currentEv.playerHp}</span>
                    <span>🛡️ 护盾 {currentEv.playerShield}</span>
                  </div>
                </div>

                {/* 中央 ROUND + 倒计时 */}
                <div className="col-span-2 flex flex-col items-center text-center">
                  <div className="rounded-lg bg-pink-500/90 px-2 py-0.5 font-mono text-xs font-black tracking-wider text-white shadow">
                    {currentEv.timeSec}s
                  </div>
                  <div className="mt-1 text-[10px] font-black tracking-widest text-amber-300">
                    ROUND {currentEv.round}
                  </div>
                  <div className="mt-0.5 text-[10px] text-purple-200/80">
                    {ROUND_GOAL_META[replay.finalState.roundGoals[currentEv.round - 1]].emoji}
                  </div>
                </div>

                {/* 敌方 3 头像 + 血条 */}
                <div className="col-span-5 space-y-1.5">
                  <div className="flex items-center justify-end gap-1.5">
                    <span className="mr-auto font-mono text-sm font-black text-rose-300">
                      {Math.max(
                        0,
                        Math.round((currentEv.enemyHp / Math.max(1, replay.finalState.enemyTeam.maxHp)) * 100)
                      )}
                      %
                    </span>
                    {replay.finalState.enemyTeam.units.map((u, idx) => (
                      <div
                        key={u.card.id}
                        className={`relative h-9 w-9 overflow-hidden rounded-xl border-2 transition ${
                          idx === activeEnemyIdx
                            ? "scale-110 border-rose-400 shadow-[0_0_12px_rgba(244,63,94,0.8)]"
                            : "border-white/25 opacity-60"
                        }`}
                      >
                        <img
                          src={sanitizeFaceUrl(u.card.face)}
                          alt={u.card.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                  <div className="h-3 w-full overflow-hidden rounded-full bg-white/15">
                    <div
                      className="ml-auto h-full rounded-full bg-gradient-to-l from-rose-500 to-pink-400 transition-all duration-300"
                      style={{
                        width: `${Math.max(
                          0,
                          Math.round((currentEv.enemyHp / Math.max(1, replay.finalState.enemyTeam.maxHp)) * 100)
                        )}%`,
                      }}
                    />
                  </div>
                  <div className="flex justify-between text-[10px] text-rose-200/80">
                    <span>🛡️ 护盾 {currentEv.enemyShield}</span>
                    <span>同接 {currentEv.enemyHp}</span>
                  </div>
                </div>
              </div>

              {/* 中央赛博霓虹演武舞台 */}
              <div className="relative mt-4 flex min-h-[230px] items-center justify-between overflow-hidden rounded-2xl border border-purple-400/30 bg-[radial-gradient(ellipse_at_center,_rgba(168,85,247,0.35)_0%,_rgba(17,7,36,0.92)_75%)] px-4 py-6 sm:px-10">
                {/* 舞台霓虹横幅（大招特写 Cut-in） */}
                {currentEv.type === "ULTIMATE" && (
                  <div className="pointer-events-none absolute inset-x-0 top-3 z-20 flex justify-center">
                    <div className="animate-pulse rounded-full border border-amber-300 bg-gradient-to-r from-amber-500 via-pink-500 to-purple-600 px-5 py-1 text-xs font-black tracking-wider text-white shadow-lg">
                      🌟 终极演武大招 CUT-IN · {currentEv.actorName}！
                    </div>
                  </div>
                )}

                {/* 我方当前出战角色（左） */}
                {(() => {
                  const pUnit = replay.finalState.playerTeam.units[activePlayerIdx];
                  const attacking =
                    currentEv.side === "player" &&
                    (currentEv.type === "SKILL" || currentEv.type === "FOLLOW_UP" || currentEv.type === "ULTIMATE");
                  const hit =
                    currentEv.side === "enemy" &&
                    (currentEv.type === "SKILL" || currentEv.type === "FOLLOW_UP" || currentEv.type === "ULTIMATE");
                  return (
                    <div
                      className={`relative z-10 flex flex-col items-center transition-transform duration-300 ${
                        attacking ? "translate-x-8 scale-110 sm:translate-x-16" : hit ? "-translate-x-3 scale-95" : ""
                      }`}
                    >
                      <div
                        className={`relative h-24 w-24 overflow-hidden rounded-2xl border-2 shadow-xl sm:h-28 sm:w-28 ${
                          currentEv.playerShield > 0
                            ? "border-cyan-300 shadow-[0_0_24px_rgba(34,211,238,0.6)]"
                            : "border-amber-300/80"
                        }`}
                      >
                        <img
                          src={sanitizeFaceUrl(pUnit.card.face)}
                          alt={pUnit.card.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        {hit && currentEv.value && (
                          <div className="absolute inset-0 flex items-center justify-center bg-rose-600/45 font-mono text-xl font-black text-white">
                            -{currentEv.value}
                          </div>
                        )}
                      </div>
                      <span className="mt-2 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-extrabold text-sky-200">
                        0{activePlayerIdx + 1} · {pUnit.card.name}
                      </span>
                    </div>
                  );
                })()}

                {/* 中央实时碰撞播报 */}
                <div className="z-10 mx-2 max-w-[240px] text-center">
                  <div className="rounded-2xl border border-white/15 bg-black/55 px-3 py-2 text-xs font-bold leading-relaxed text-amber-100 backdrop-blur">
                    {currentEv.text}
                  </div>
                  {replay.finalState.enemyTeam.tendency && (
                    <div className="mt-1.5 text-[10px] text-purple-200/75">
                      对手风格：{AI_TENDENCY_META[replay.finalState.enemyTeam.tendency].label}
                    </div>
                  )}
                </div>

                {/* 敌方当前出战角色（右） */}
                {(() => {
                  const eUnit = replay.finalState.enemyTeam.units[activeEnemyIdx];
                  const attacking =
                    currentEv.side === "enemy" &&
                    (currentEv.type === "SKILL" || currentEv.type === "FOLLOW_UP" || currentEv.type === "ULTIMATE");
                  const hit =
                    currentEv.side === "player" &&
                    (currentEv.type === "SKILL" || currentEv.type === "FOLLOW_UP" || currentEv.type === "ULTIMATE");
                  return (
                    <div
                      className={`relative z-10 flex flex-col items-center transition-transform duration-300 ${
                        attacking ? "-translate-x-8 scale-110 sm:-translate-x-16" : hit ? "translate-x-3 scale-95" : ""
                      }`}
                    >
                      <div
                        className={`relative h-24 w-24 overflow-hidden rounded-2xl border-2 shadow-xl sm:h-28 sm:w-28 ${
                          currentEv.enemyShield > 0
                            ? "border-pink-300 shadow-[0_0_24px_rgba(244,114,182,0.6)]"
                            : "border-rose-400/80"
                        }`}
                      >
                        <img
                          src={sanitizeFaceUrl(eUnit.card.face)}
                          alt={eUnit.card.name}
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                        {hit && currentEv.value && (
                          <div className="absolute inset-0 flex items-center justify-center bg-amber-500/50 font-mono text-xl font-black text-white">
                            -{currentEv.value}
                          </div>
                        )}
                      </div>
                      <span className="mt-2 rounded-full bg-black/55 px-2.5 py-0.5 text-xs font-extrabold text-rose-200">
                        {eUnit.card.name}
                      </span>
                    </div>
                  );
                })()}
              </div>

              {/* 底部左右充能槽 & 心得卡计数 + 中间 PAUSE / 调速 / 跳过 */}
              <div className="mt-4 grid grid-cols-12 items-center gap-3">
                {/* 左下：我方心得卡触发 & 大招充能 */}
                <div className="col-span-4 rounded-2xl border border-sky-400/30 bg-black/40 p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-sky-300">
                    <span>
                      {currentEv.mindCardTrigger
                        ? `🪽 ${currentEv.mindCardTrigger.name} (${currentEv.mindCardTrigger.count}/${currentEv.mindCardTrigger.max})`
                        : "⚡ 我方大招充能"}
                    </span>
                    <span className="flex items-center gap-1 font-mono">
                      {[0, 1, 2, 3, 4].map((pip) => (
                        <span
                          key={pip}
                          className={`inline-block h-2 w-2 rounded-full ${
                            currentEv.playerUlt >= (pip + 1) * 20 ? "bg-amber-300 shadow" : "bg-white/20"
                          }`}
                        />
                      ))}
                      <span className="ml-1">{Math.min(5, Math.floor(currentEv.playerUlt / 20))}/5</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all duration-300"
                      style={{ width: `${currentEv.playerUlt}%` }}
                    />
                  </div>
                </div>

                {/* 底部中央：PAUSE / 倍速 / 跳过 */}
                <div className="col-span-4 flex flex-wrap items-center justify-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setPaused((p) => !p)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-extrabold text-white hover:bg-white/20"
                  >
                    {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                    {paused ? "继续" : "PAUSE"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSpeed((s) => (s === 1 ? 2 : s === 2 ? 4 : 1))}
                    className="cursor-pointer rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 font-mono text-xs font-extrabold text-amber-300 hover:bg-white/20"
                  >
                    {speed}×
                  </button>
                  {!replayFinished && (
                    <button
                      type="button"
                      onClick={() => setPlayIdx(replay.events.length - 1)}
                      className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-white/25 bg-white/10 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                    >
                      <FastForward className="h-3.5 w-3.5" /> 跳过
                    </button>
                  )}
                </div>

                {/* 右下：敌方大招充能 */}
                <div className="col-span-4 rounded-2xl border border-rose-400/30 bg-black/40 p-2.5">
                  <div className="flex items-center justify-between text-[11px] font-bold text-rose-300">
                    <span>🔥 敌方大招充能</span>
                    <span className="flex items-center gap-1 font-mono">
                      {[0, 1, 2, 3, 4].map((pip) => (
                        <span
                          key={pip}
                          className={`inline-block h-2 w-2 rounded-full ${
                            currentEv.enemyUlt >= (pip + 1) * 20 ? "bg-rose-400 shadow" : "bg-white/20"
                          }`}
                        />
                      ))}
                      <span className="ml-1">{Math.min(5, Math.floor(currentEv.enemyUlt / 20))}/5</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-white/15">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-rose-500 to-pink-400 transition-all duration-300"
                      style={{ width: `${currentEv.enemyUlt}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* 战后 3 秒归因诊断面板 */}
          {replayFinished && (
            <div className="rounded-3xl border-2 border-amber-300 bg-gradient-to-br from-amber-50 via-white to-orange-50 p-5 shadow-md dark:border-amber-600/50 dark:from-slate-900 dark:to-slate-800">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Trophy className="h-5 w-5 text-amber-500" />
                    <h3 className="text-lg font-extrabold text-stone-900 dark:text-white">
                      {replay.finalState.diagnosisHeadline}
                    </h3>
                  </div>
                  <p className="mt-1 text-xs text-stone-600 dark:text-slate-300">
                    {replay.finalState.diagnosisDetail}
                  </p>
                </div>
                {lastReward && (
                  <div className="flex flex-wrap gap-1.5 text-xs font-extrabold">
                    <span
                      className={`rounded-xl px-2.5 py-1 ${
                        lastReward.ratingDelta >= 0
                          ? "bg-emerald-100 text-emerald-700"
                          : "bg-rose-100 text-rose-700"
                      }`}
                    >
                      天梯 {lastReward.ratingDelta >= 0 ? `+${lastReward.ratingDelta}` : lastReward.ratingDelta}
                    </span>
                    <span className="rounded-xl bg-amber-100 px-2.5 py-1 text-amber-800">
                      +{lastReward.expGain} EXP
                    </span>
                    <span className="rounded-xl bg-indigo-100 px-2.5 py-1 text-indigo-700">
                      +{lastReward.pointsGain} 积分
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-3">
                {Object.values(replay.finalState.contributions).map((c) => (
                  <div
                    key={c.cardId}
                    className="rounded-2xl border border-stone-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900"
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="truncate text-xs font-extrabold text-stone-900 dark:text-white">
                        {c.name}
                      </span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${RARITY_BADGE[c.rarity]}`}>
                        {c.rarity}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-500">
                      <span>💥 伤害 {c.damage}</span>
                      <span>🛡️ 护盾 {c.shield}</span>
                      <span>⚡ 追击 {c.followUps}</span>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={handleStartLiveBattle}
                  className="inline-flex cursor-pointer items-center gap-1.5 rounded-2xl bg-gradient-to-r from-pink-500 to-orange-500 px-5 py-2.5 text-sm font-extrabold text-white shadow hover:brightness-105"
                >
                  <RefreshCw className="h-4 w-4" /> 再打一场演武
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setReplay(null);
                    setLastReward(null);
                  }}
                  className="cursor-pointer rounded-2xl border border-stone-200 bg-white px-4 py-2.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                >
                  调整芯盒与风格
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

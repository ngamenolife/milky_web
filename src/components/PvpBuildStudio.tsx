"use client";

import React, { useMemo, useState } from "react";
import type { VupCard } from "@/lib/gachaTypes";
import {
  ACTIVE_SKILLS,
  COMBINATION_STATS,
  PASSIVE_SKILLS,
  SKILL_BY_ID,
  TALENT_MAP,
  TALENT_POOL,
  TALENT_TIER_META,
  ULTIMATE_SKILLS,
  computeTalentCombatModifiers,
  ensureCardBuildProfile,
  formatTalentDesc,
  rollCardBuildProfile,
  rollTalentReforge,
  validateSkillLoadout,
  type CardBuildProfile,
  type PendingReforge,
  type TalentCodexState,
  type UnitSkillLoadout,
} from "@/lib/gachaTalents";

interface PvpBuildStudioProps {
  squadCards: VupCard[];
  codex: TalentCodexState;
  onUpdateCodex: (next: TalentCodexState) => void;
}

type EditingSkillSlot = "ultimate" | "active0" | "active1" | "passive" | null;

export default function PvpBuildStudio({
  squadCards,
  codex,
  onUpdateCodex,
}: PvpBuildStudioProps) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [editingSlot, setEditingSlot] = useState<EditingSkillSlot>(null);
  const [pendingReforge, setPendingReforge] = useState<PendingReforge | null>(null);
  const [showCodex, setShowCodex] = useState(false);
  const [codexFilter, setCodexFilter] = useState<"all" | "discovered" | "missing">("all");
  const [lastRollNotice, setLastRollNotice] = useState<string | null>(null);

  const safeIdx = Math.min(selectedIdx, Math.max(0, squadCards.length - 1));
  const activeCard = squadCards[safeIdx];

  const activeProfile: CardBuildProfile | null = useMemo(() => {
    if (!activeCard) return null;
    const existing = codex.profiles[activeCard.id];
    if (existing) return existing;
    return ensureCardBuildProfile(codex, activeCard.id).profile;
  }, [activeCard, codex]);

  const talentMod = useMemo(
    () => computeTalentCombatModifiers(activeProfile?.talents),
    [activeProfile]
  );

  const discoveredSet = useMemo(() => new Set(codex.discoveredIds), [codex.discoveredIds]);

  if (!activeCard || !activeProfile) {
    return null;
  }

  const updateProfile = (mutator: (prev: CardBuildProfile) => CardBuildProfile, extra?: Partial<TalentCodexState>) => {
    const ensured = ensureCardBuildProfile(codex, activeCard.id);
    const updated = mutator(ensured.profile);
    onUpdateCodex({
      ...ensured.codex,
      ...extra,
      profiles: {
        ...ensured.codex.profiles,
        [activeCard.id]: updated,
      },
    });
  };

  const handleSelectSkill = (skillId: string) => {
    if (!editingSlot) return;
    updateProfile((prev) => {
      const nextSkills: UnitSkillLoadout = {
        ultimate: prev.skills.ultimate,
        actives: [prev.skills.actives[0], prev.skills.actives[1]],
        passive: prev.skills.passive,
      };
      if (editingSlot === "ultimate") nextSkills.ultimate = skillId;
      else if (editingSlot === "active0") nextSkills.actives[0] = skillId;
      else if (editingSlot === "active1") nextSkills.actives[1] = skillId;
      else if (editingSlot === "passive") nextSkills.passive = skillId;
      return { ...prev, skills: validateSkillLoadout(nextSkills) };
    });
    setEditingSlot(null);
  };

  const handleStartReforge = (slotIndex: number) => {
    const curTalent = activeProfile.talents[slotIndex];
    if (!curTalent) return;
    const cost = TALENT_TIER_META[curTalent.tier].reforgeCost;
    if (codex.dust < cost) {
      setLastRollNotice(`应援粉尘不足（需要 ${cost}，可点右侧「模拟开包」拆解重复词条获取粉尘）`);
      return;
    }
    const others = activeProfile.talents
      .filter((_, idx) => idx !== slotIndex)
      .map((t) => t.talentId);
    const seed = Date.now() ^ (codex.totalRolls * 2654435761) ^ (slotIndex * 97);
    const result = rollTalentReforge(slotIndex, curTalent, others, seed, codex.discoveredIds);

    // 立即扣除粉尘并点亮见闻册（即使选择保留原词条，新见过的词条也算收录！）
    const nextDiscovered = result.isNewDiscovery
      ? Array.from(new Set([...codex.discoveredIds, result.newTalent.talentId]))
      : codex.discoveredIds;
    onUpdateCodex({
      ...codex,
      dust: Math.max(0, codex.dust - result.dustCost + result.discoveryBonus),
      discoveredIds: nextDiscovered,
      totalRolls: codex.totalRolls + 1,
    });
    setPendingReforge(result);
    setLastRollNotice(null);
  };

  const handleApplyReforge = (acceptNew: boolean) => {
    if (!pendingReforge) return;
    if (acceptNew) {
      const { slotIndex, newTalent } = pendingReforge;
      updateProfile((prev) => {
        const nextTalents = [...prev.talents] as CardBuildProfile["talents"];
        nextTalents[slotIndex] = newTalent;
        return {
          ...prev,
          talents: nextTalents,
          reforgeUsed: prev.reforgeUsed + 1,
        };
      });
    }
    setPendingReforge(null);
  };

  const handleRollFreshPack = () => {
    const seed = Date.now() ^ ((codex.totalRolls + 1) * 1664525);
    const { profile, newTalentIds, dustReward } = rollCardBuildProfile(
      activeCard.id,
      seed,
      codex.discoveredIds
    );
    // 保留玩家当前自定义好的术法配置，只刷新3条词条+命格/灵根/出身
    const mergedProfile: CardBuildProfile = {
      ...profile,
      skills: activeProfile.skills,
      reforgeUsed: activeProfile.reforgeUsed,
    };
    const nextDiscovered = Array.from(new Set([...codex.discoveredIds, ...newTalentIds]));
    onUpdateCodex({
      ...codex,
      dust: codex.dust + dustReward,
      discoveredIds: nextDiscovered,
      totalRolls: codex.totalRolls + 1,
      profiles: {
        ...codex.profiles,
        [activeCard.id]: mergedProfile,
      },
    });
    setPendingReforge(null);
    setLastRollNotice(
      newTalentIds.length > 0
        ? `朱砂「新」收录 ${newTalentIds.length} 条新天赋！本次开包结算 +${dustReward} 应援粉尘`
        : `三条天赋均为「重复」，自动拆解回收 +${dustReward} 应援粉尘`
    );
  };

  const ultDef = SKILL_BY_ID[activeProfile.skills.ultimate] ?? ULTIMATE_SKILLS[0];
  const act1Def = SKILL_BY_ID[activeProfile.skills.actives[0]] ?? ACTIVE_SKILLS[0];
  const act2Def = SKILL_BY_ID[activeProfile.skills.actives[1]] ?? ACTIVE_SKILLS[1];
  const pasDef = SKILL_BY_ID[activeProfile.skills.passive] ?? PASSIVE_SKILLS[0];

  const skillCandidates =
    editingSlot === "ultimate"
      ? ULTIMATE_SKILLS
      : editingSlot === "passive"
        ? PASSIVE_SKILLS
        : ACTIVE_SKILLS;

  const filteredCodex = useMemo(() => {
    return TALENT_POOL.filter((t) => {
      const has = discoveredSet.has(t.id);
      if (codexFilter === "discovered") return has;
      if (codexFilter === "missing") return !has;
      return true;
    });
  }, [discoveredSet, codexFilter]);

  return (
    <div className="rounded-2xl border border-amber-200/80 bg-gradient-to-br from-amber-50/70 via-white to-rose-50/50 p-4 shadow-sm">
      {/* 顶部标题栏：粉尘余额 + 363亿组合数 + 见闻册开关 */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/70 pb-3">
        <div>
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-black text-stone-800">
              ✨ 术法构筑 &amp; 百亿天赋洗练工坊
            </h4>
            <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-bold text-rose-700">
              {COMBINATION_STATS.talentPoolSize} 天赋 · 363.5 亿种组合
            </span>
          </div>
          <p className="mt-0.5 text-xs text-stone-500">
            单卡自由搭配「1本命 + 2主动 + 1被动」· 消耗粉尘洗练词条升品阶（PVP 总词条增益封顶 +15%）
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="rounded-xl border border-amber-300 bg-amber-100/80 px-3 py-1 text-xs font-extrabold text-amber-900">
            ✨ 应援粉尘：{codex.dust}
          </div>
          <button
            type="button"
            onClick={handleRollFreshPack}
            className="rounded-xl bg-gradient-to-r from-rose-500 to-amber-500 px-3 py-1.5 text-xs font-bold text-white shadow-sm transition hover:brightness-105"
          >
            🎴 抽新词条包 (+粉尘)
          </button>
          <button
            type="button"
            onClick={() => setShowCodex((v) => !v)}
            className="rounded-xl border border-stone-300 bg-white px-3 py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
          >
            📜 见闻册 {codex.discoveredIds.length}/{COMBINATION_STATS.talentPoolSize}
          </button>
        </div>
      </div>

      {/* 01 / 02 / 03 号位切换 */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {squadCards.map((c, idx) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              setSelectedIdx(idx);
              setEditingSlot(null);
              setPendingReforge(null);
            }}
            className={`flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs font-bold transition ${
              idx === safeIdx
                ? "border-amber-500 bg-amber-500 text-white shadow-sm"
                : "border-stone-200 bg-white text-stone-700 hover:border-amber-300"
            }`}
          >
            <span className="opacity-80">0{idx + 1}</span>
            <span className="max-w-[96px] truncate">{c.name}</span>
          </button>
        ))}

        <div className="ml-auto flex flex-wrap items-center gap-1.5 text-[11px] text-stone-600">
          <span className="rounded-lg bg-stone-100 px-2 py-0.5 font-semibold">
            {activeProfile.destiny}
          </span>
          <span className="rounded-lg bg-sky-50 px-2 py-0.5 font-semibold text-sky-700">
            {activeProfile.voiceRoot}
          </span>
          <span className="rounded-lg bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
            {activeProfile.origin}
          </span>
        </div>
      </div>

      {lastRollNotice && (
        <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          {lastRollNotice}
        </div>
      )}

      {/* 见闻册展开视图 */}
      {showCodex ? (
        <div className="mt-3 rounded-xl border border-stone-200 bg-white p-3">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-stone-800">
              📜 见闻册 · 264 天赋词条收录（{codex.discoveredIds.length} / 264）
            </div>
            <div className="flex gap-1">
              {(["all", "discovered", "missing"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => setCodexFilter(f)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-bold ${
                    codexFilter === f
                      ? "bg-stone-800 text-white"
                      : "bg-stone-100 text-stone-600 hover:bg-stone-200"
                  }`}
                >
                  {f === "all" ? "全部" : f === "discovered" ? "已收录" : "未收录"}
                </button>
              ))}
            </div>
          </div>
          <div className="grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-4 md:grid-cols-6">
            {filteredCodex.map((t) => {
              const has = discoveredSet.has(t.id);
              return (
                <div
                  key={t.id}
                  className={`rounded-lg border px-2 py-1.5 text-[11px] ${
                    has
                      ? "border-rose-200 bg-rose-50/60 text-stone-800"
                      : "border-stone-200 bg-stone-50 text-stone-400"
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate font-bold">{t.name}</span>
                    {has && (
                      <span className="shrink-0 rounded bg-rose-600 px-1 text-[9px] font-black text-white">
                        录
                      </span>
                    )}
                  </div>
                  <div className="truncate text-[10px] opacity-80">{t.family}</div>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-2">
          {/* 左列：术法自由搭配（1本命 + 2主动 + 1被动） */}
          <div className="rounded-xl border border-stone-200 bg-white/90 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-800">
                ⚡ 术法配置（1 本命 · 2 主动 · 1 被动）
              </span>
              <span className="text-[11px] text-stone-400">点槽位即换即生效</span>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: "ultimate" as const, role: "本命技 (5/5气机)", def: ultDef, accent: "border-rose-300 bg-rose-50/70" },
                  { key: "passive" as const, role: "被动技 (常驻)", def: pasDef, accent: "border-emerald-300 bg-emerald-50/70" },
                  { key: "active0" as const, role: "主动技 1", def: act1Def, accent: "border-sky-300 bg-sky-50/70" },
                  { key: "active1" as const, role: "主动技 2", def: act2Def, accent: "border-amber-300 bg-amber-50/70" },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setEditingSlot(editingSlot === item.key ? null : item.key)}
                  className={`rounded-xl border p-2 text-left transition ${item.accent} ${
                    editingSlot === item.key ? "ring-2 ring-amber-500" : "hover:brightness-95"
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold text-stone-500">
                    <span>{item.role}</span>
                    <span className="rounded bg-white/80 px-1.5 py-0.5 text-stone-700">
                      {item.def.tag}
                    </span>
                  </div>
                  <div className="mt-1 truncate text-xs font-black text-stone-900">
                    {item.def.emoji} {item.def.name}
                  </div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-snug text-stone-600">
                    {item.def.desc}
                  </div>
                </button>
              ))}
            </div>

            {/* 技能替换选择器 */}
            {editingSlot && (
              <div className="mt-2.5 rounded-xl border border-amber-300 bg-amber-50/70 p-2">
                <div className="mb-1.5 flex items-center justify-between text-[11px] font-bold text-amber-900">
                  <span>
                    选择要替换的
                    {editingSlot === "ultimate"
                      ? "本命技"
                      : editingSlot === "passive"
                        ? "被动技"
                        : "主动技"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setEditingSlot(null)}
                    className="text-stone-500 hover:text-stone-800"
                  >
                    收起
                  </button>
                </div>
                <div className="grid max-h-40 grid-cols-1 gap-1.5 overflow-y-auto sm:grid-cols-2">
                  {skillCandidates.map((s) => {
                    const isEquipped =
                      (editingSlot === "ultimate" && s.id === activeProfile.skills.ultimate) ||
                      (editingSlot === "passive" && s.id === activeProfile.skills.passive) ||
                      (editingSlot === "active0" && s.id === activeProfile.skills.actives[0]) ||
                      (editingSlot === "active1" && s.id === activeProfile.skills.actives[1]);
                    const isOtherActive =
                      (editingSlot === "active0" && s.id === activeProfile.skills.actives[1]) ||
                      (editingSlot === "active1" && s.id === activeProfile.skills.actives[0]);
                    return (
                      <button
                        key={s.id}
                        type="button"
                        disabled={isOtherActive}
                        onClick={() => handleSelectSkill(s.id)}
                        className={`rounded-lg border px-2 py-1.5 text-left text-[11px] transition ${
                          isEquipped
                            ? "border-amber-500 bg-amber-100 font-bold text-amber-950"
                            : isOtherActive
                              ? "cursor-not-allowed border-stone-200 bg-stone-100 opacity-50"
                              : "border-stone-200 bg-white hover:border-amber-400"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold">
                            {s.emoji} {s.name}
                          </span>
                          <span className="text-[10px] text-stone-500">{s.tag}</span>
                        </div>
                        <div className="mt-0.5 text-[10px] text-stone-600">{s.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* 右列：3 条随机天赋 + 洗练升阶（带保留/替换保护） */}
          <div className="rounded-xl border border-stone-200 bg-white/90 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold text-stone-800">
                🔥 天赋词条 · 洗练升阶（凡45% / 灵36% / 玄28% / 地18%）
              </span>
              <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                总加成 +{talentMod.totalEffectivePct}% / 15%
              </span>
            </div>

            <div className="space-y-2">
              {activeProfile.talents.map((t, slotIdx) => {
                const def = TALENT_MAP[t.talentId];
                const tierMeta = TALENT_TIER_META[t.tier];
                if (!def) return null;
                return (
                  <div
                    key={`${slotIdx}-${t.talentId}`}
                    className="flex items-center justify-between gap-2 rounded-xl border border-stone-200 bg-stone-50/70 px-2.5 py-2"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-black ${tierMeta.badgeClass}`}
                        >
                          {tierMeta.label}
                        </span>
                        <span className="text-xs font-black text-stone-900">{def.name}</span>
                        <span
                          className={`rounded px-1 py-0.5 text-[10px] font-black ${
                            t.isNew
                              ? "bg-rose-600 text-white"
                              : "bg-stone-200 text-stone-600"
                          }`}
                        >
                          {t.isNew ? "新" : "重复"}
                        </span>
                      </div>
                      <div className="mt-0.5 text-[11px] text-stone-600">
                        {formatTalentDesc(t)} · {def.family}系
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(pendingReforge)}
                      onClick={() => handleStartReforge(slotIdx)}
                      className="shrink-0 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1.5 text-[11px] font-extrabold text-amber-900 transition hover:bg-amber-100 disabled:opacity-40"
                    >
                      洗练 ({tierMeta.reforgeCost})
                    </button>
                  </div>
                );
              })}
            </div>

            {/* 洗练结果二选一保护框 */}
            {pendingReforge && (
              <div className="mt-2.5 rounded-xl border-2 border-rose-400 bg-gradient-to-r from-rose-50 to-amber-50 p-2.5">
                <div className="flex items-center justify-between text-xs font-black">
                  <span className="text-rose-700">
                    {pendingReforge.tierDelta > 0
                      ? "🎉 品阶跃升！洗出更高品阶词条"
                      : pendingReforge.tierDelta < 0
                        ? "⚠️ 本次品阶下滑，可免费保留原词条"
                        : "✨ 洗出同阶新词条，请选择保留或替换"}
                  </span>
                  {pendingReforge.isNewDiscovery && (
                    <span className="rounded bg-rose-600 px-1.5 py-0.5 text-[10px] text-white">
                      朱砂·新 (+150粉尘)
                    </span>
                  )}
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-2 text-[11px]">
                  <div className="rounded-lg border border-stone-200 bg-white p-2">
                    <div className="text-[10px] font-bold text-stone-400">原词条</div>
                    <div className="mt-0.5 font-black text-stone-800">
                      [{TALENT_TIER_META[pendingReforge.oldTalent.tier].label}]{" "}
                      {TALENT_MAP[pendingReforge.oldTalent.talentId]?.name}
                    </div>
                    <div className="text-[10px] text-stone-500">
                      {formatTalentDesc(pendingReforge.oldTalent)}
                    </div>
                  </div>
                  <div className="rounded-lg border border-amber-300 bg-amber-50/70 p-2">
                    <div className="text-[10px] font-bold text-amber-700">新词条</div>
                    <div className="mt-0.5 font-black text-stone-900">
                      [{TALENT_TIER_META[pendingReforge.newTalent.tier].label}]{" "}
                      {TALENT_MAP[pendingReforge.newTalent.talentId]?.name}
                    </div>
                    <div className="text-[10px] text-amber-900">
                      {formatTalentDesc(pendingReforge.newTalent)}
                    </div>
                  </div>
                </div>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    onClick={() => handleApplyReforge(false)}
                    className="flex-1 rounded-lg border border-stone-300 bg-white py-1.5 text-xs font-bold text-stone-700 hover:bg-stone-50"
                  >
                    保留原词条
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyReforge(true)}
                    className="flex-1 rounded-lg bg-gradient-to-r from-rose-500 to-amber-500 py-1.5 text-xs font-black text-white hover:brightness-105"
                  >
                    替换新词条
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

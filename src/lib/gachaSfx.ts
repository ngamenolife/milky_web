type Rarity = "SP" | "LR" | "UR" | "SSR" | "SR" | "R" | "N";

let ctx: AudioContext | null = null;
function getCtx(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) ctx = new AC();
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return ctx;
}

function tone(c: AudioContext, freq: number, start: number, dur: number, vol: number, type: OscillatorType = "triangle", endFreq?: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(c.destination);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

function noiseBurst(c: AudioContext, start: number, dur: number, vol: number, fStart: number, fEnd: number, q = 1.6) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 0.7);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(fStart, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(80, fEnd), start + dur);
  filter.Q.value = q;
  const gain = c.createGain();
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(c.destination);
  src.start(start);
}

// 1. 拆包蓄力音效（越高稀有度越震撼，UR 自带升格变彩脆响）
export function playPackChargeSfx(rarity: Rarity, muted: boolean) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;
  const high = ["SSR", "UR", "LR", "SP"].includes(rarity);
  const dur = rarity === "SP" ? 1.85 : rarity === "LR" ? 1.65 : rarity === "UR" ? 1.45 : rarity === "SSR" ? 1.15 : 0.6;

  // 卡包蓄力上升嗡鸣
  tone(c, high ? 130 : 180, t, dur, high ? 0.12 : 0.07, "sawtooth", high ? 520 : 340);
  if (["LR", "SP"].includes(rarity)) {
    // 影之诗虹卡级低频震动
    tone(c, 55, t, dur, 0.22, "sine", 92);
    tone(c, 880, t + 0.35, 0.45, 0.06, "sine", 1320);
  }
  if (rarity === "UR") {
    // 假金升格变彩“咔嚓叮！”
    noiseBurst(c, t + 0.7, 0.08, 0.28, 3200, 1200, 2.2);
    tone(c, 1174.66, t + 0.72, 0.45, 0.14, "triangle", 1567.98);
  }
}

// 2. 撕开卡包“咔嚓嘶啦” + Master Duel/Shadowverse 风格阶梯出货和弦
export function playPackRevealSfx(rarity: Rarity, muted: boolean) {
  if (muted) return;
  const c = getCtx();
  if (!c) return;
  const t = c.currentTime;

  // 咔嚓脆响 + 撕开银箔嘶啦声
  noiseBurst(c, t, 0.045, 0.38, 4200, 1400, 2.5);
  noiseBurst(c, t + 0.03, 0.22, 0.28, 2800, 750, 1.4);

  // 按稀有度阶梯爆发和弦
  const chords: Record<Rarity, number[]> = {
    N: [523.25, 659.25],
    R: [587.33, 739.99, 880],
    SR: [523.25, 659.25, 783.99, 1046.5],
    SSR: [523.25, 659.25, 783.99, 987.77, 1046.5, 1318.5],
    UR: [587.33, 739.99, 880, 1108.73, 1174.66, 1479.98, 1760],
    LR: [261.63, 523.25, 659.25, 783.99, 987.77, 1174.66, 1318.5, 1567.98, 2093],
    SP: [261.63, 392, 523.25, 659.25, 783.99, 987.77, 1174.66, 1567.98, 2093, 2637],
  };

  if (["SSR", "UR", "LR", "SP"].includes(rarity)) {
    // 重低音落地冲击波
    tone(c, 110, t + 0.04, 0.42, rarity === "SP" || rarity === "LR" ? 0.3 : 0.18, "sine", 42);
  }

  const notes = chords[rarity];
  const gap = ["LR", "SP"].includes(rarity) ? 0.042 : 0.055;
  notes.forEach((f, idx) => {
    const start = t + 0.05 + idx * gap;
    const isTop = idx >= notes.length - 2;
    tone(c, f, start, isTop ? 0.85 : 0.48, isTop ? 0.11 : 0.085, isTop ? "sine" : "triangle");
  });
}

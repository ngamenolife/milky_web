type Rarity = "SP" | "LR" | "UR" | "SSR" | "SR" | "R" | "N";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

function ensureAudio(): { c: AudioContext; out: AudioNode } | null {
  if (typeof window === "undefined") return null;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  if (!ctx) {
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    master = ctx.createGain();
    master.gain.value = 0.85;
    master.connect(comp);
    comp.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume().catch(() => {});
  return { c: ctx, out: master! };
}

function runAudio(fn: (c: AudioContext, out: AudioNode, t: number) => void) {
  const a = ensureAudio();
  if (!a) return;
  if (a.c.state === "suspended") {
    a.c.resume().then(() => fn(a.c, a.out, a.c.currentTime)).catch(() => {});
  } else {
    fn(a.c, a.out, a.c.currentTime);
  }
}

function tone(c: AudioContext, out: AudioNode, freq: number, start: number, dur: number, vol: number, type: OscillatorType = "triangle", endFreq?: number) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, start + dur);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(vol, start + 0.012);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(gain);
  gain.connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.03);
}

function noiseBurst(c: AudioContext, out: AudioNode, start: number, dur: number, vol: number, fStart: number, fEnd: number, q = 1.4) {
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 0.65);
  const src = c.createBufferSource();
  src.buffer = buf;
  const filter = c.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(fStart, start);
  filter.frequency.exponentialRampToValueAtTime(Math.max(90, fEnd), start + dur);
  filter.Q.value = q;
  const gain = c.createGain();
  gain.gain.setValueAtTime(vol, start);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  src.start(start);
}

export function playPingSfx() {
  runAudio((c, out, t) => {
    tone(c, out, 880, t, 0.14, 0.25, "sine", 1318.5);
  });
}

export function playPackChargeSfx(rarity: Rarity, muted: boolean) {
  if (muted) return;
  runAudio((c, out, t) => {
    const high = ["SSR", "UR", "LR", "SP"].includes(rarity);
    const dur = rarity === "SP" ? 1.8 : rarity === "LR" ? 1.6 : rarity === "UR" ? 1.4 : rarity === "SSR" ? 1.1 : 0.55;
    tone(c, out, high ? 140 : 200, t, dur, high ? 0.26 : 0.16, "sawtooth", high ? 560 : 380);
    if (["LR", "SP"].includes(rarity)) {
      tone(c, out, 58, t, dur, 0.45, "sine", 98);
      tone(c, out, 987.77, t + 0.35, 0.5, 0.15, "sine", 1479.98);
    }
    if (rarity === "UR") {
      noiseBurst(c, out, t + 0.68, 0.09, 0.55, 3600, 1100, 2.0);
      tone(c, out, 1174.66, t + 0.7, 0.45, 0.28, "triangle", 1760);
    }
  });
}

export function playPackRevealSfx(rarity: Rarity, muted: boolean) {
  if (muted) return;
  runAudio((c, out, t) => {
    // 咔嚓脆响 + 撕开银箔嘶啦声
    noiseBurst(c, out, t, 0.055, 0.75, 4400, 1400, 2.2);
    noiseBurst(c, out, t + 0.035, 0.24, 0.58, 3000, 700, 1.3);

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
      tone(c, out, 115, t + 0.04, 0.45, rarity === "SP" || rarity === "LR" ? 0.55 : 0.35, "sine", 42);
    }

    const notes = chords[rarity];
    const gap = ["LR", "SP"].includes(rarity) ? 0.042 : 0.055;
    notes.forEach((f, idx) => {
      const start = t + 0.05 + idx * gap;
      const isTop = idx >= notes.length - 2;
      tone(c, out, f, start, isTop ? 0.9 : 0.5, isTop ? 0.26 : 0.2, isTop ? "sine" : "triangle");
    });
  });
}

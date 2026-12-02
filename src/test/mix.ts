import { createAnalysis, KICK_HZ, type Cue } from "@/lib/audioInput";

/** Números repetibles: con Math.random el test fallaría cada tanto. */
export function random(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

export const RATE = 48000;

interface Plan {
  window: Float64Array;
  reversed: Uint32Array;
  cos: Float64Array;
  sin: Float64Array;
  re: Float64Array;
  im: Float64Array;
}
const plans = new Map<number, Plan>();

function planOf(n: number): Plan {
  let plan = plans.get(n);
  if (!plan) {
    const bits = Math.log2(n);
    plan = {
      window: Float64Array.from({ length: n }, (_, i) => 0.42 - 0.5 * Math.cos((2 * Math.PI * i) / n) + 0.08 * Math.cos((4 * Math.PI * i) / n)),
      reversed: Uint32Array.from({ length: n }, (_, i) => {
        let r = 0;
        for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
        return r;
      }),
      cos: Float64Array.from({ length: n / 2 }, (_, k) => Math.cos((-2 * Math.PI * k) / n)),
      sin: Float64Array.from({ length: n / 2 }, (_, k) => Math.sin((-2 * Math.PI * k) / n)),
      re: new Float64Array(n),
      im: new Float64Array(n),
    };
    plans.set(n, plan);
  }
  return plan;
}

/** Potencia de cada frecuencia de los últimos `n` hasta `end`, como la saca
 *  el AnalyserNode (ventana Blackman, |X|/N). */
export function spectrum(samples: Float64Array, end: number, n: number): Float64Array {
  const { window, reversed, cos, sin, re, im } = planOf(n);
  for (let i = 0; i < n; i++) {
    const j = reversed[i];
    re[j] = (samples[end - n + i] ?? 0) * window[i];
    im[j] = 0;
  }
  for (let len = 2; len <= n; len <<= 1) {
    const half = len >> 1;
    const stride = n / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < half; k++) {
        const c = cos[k * stride];
        const s = sin[k * stride];
        const p = i + k;
        const q = p + half;
        const tr = re[q] * c - im[q] * s;
        const ti = re[q] * s + im[q] * c;
        re[q] = re[p] - tr;
        im[q] = im[p] - ti;
        re[p] += tr;
        im[p] += ti;
      }
    }
  }
  const out = new Float64Array(n / 2);
  for (let k = 0; k < n / 2; k++) out[k] = (re[k] * re[k] + im[k] * im[k]) / (n * n);
  return out;
}

const toDb = (power: Float64Array) => Float32Array.from(power, (p) => 10 * Math.log10(p));

/** Un BiquadFilterNode (fórmulas de Web Audio; Q en dB). */
export function biquad(samples: Float64Array, type: "lowpass" | "highpass", hz: number, qDb: number, rate = RATE): Float64Array {
  const w0 = (2 * Math.PI * hz) / rate;
  const alpha = Math.sin(w0) / (2 * 10 ** (qDb / 20));
  const cos = Math.cos(w0);
  const b = type === "lowpass" ? [(1 - cos) / 2, 1 - cos, (1 - cos) / 2] : [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  const a = [1 + alpha, -2 * cos, 1 - alpha];
  const out = new Float64Array(samples.length);
  let [x1, x2, y1, y2] = [0, 0, 0, 0];
  for (let i = 0; i < samples.length; i++) {
    const x = samples[i];
    const y = (b[0] * x + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2) / a[0];
    [x2, x1, y2, y1] = [x1, x, y1, y];
    out[i] = y;
  }
  return out;
}

export interface Mix {
  left: Float64Array;
  right: Float64Array;
  kicks: number[];
  snares: number[];
  /** Cuándo empieza cada sílaba y cuánto dura (s). */
  syllables: { at: number; length: number; f0?: number }[];
}

export interface MixOptions {
  seconds?: number;
  bpm?: number;
  /** Sin voz, o con ella. */
  voice?: boolean;
  /** Todo igual en los dos lados, como un micrófono. */
  mono?: boolean;
  /** Las frases que se cantan (s). */
  phrases?: [number, number][];
  /** Partes que no suenan. */
  without?: ("kick" | "snare" | "hats" | "chords" | "bass")[];
  /** Ratos en que la pista calla y solo queda la voz (s). */
  tacet?: [number, number][];
  /** Cómo canta: sus notas (Hz), con autotune (la nota clavada, sin vibrato
   *  ni deslizarse) y con un estribillo (las mismas sílabas cada compás). */
  singer?: { f0s?: number[]; tuned?: boolean; hook?: boolean; rap?: boolean; coro?: boolean; echo?: boolean };
  /** La intro (s): hasta ahí no suenan la batería ni el bajo, solo los acordes
   *  (y la melodía); después entra el beat. */
  intro?: number;
  /** Una melodía de sinte al centro: notas cortas en corcheas, toda la canción. */
  melody?: boolean;
}

/** Las vocales: dónde están sus formantes (Hz). */
const VOWELS = [
  [750, 1200, 2600],
  [450, 1900, 2600],
  [300, 2300, 3000],
  [500, 900, 2500],
  [350, 800, 2400],
];

/**
 * Reguetón: bombo en cada tiempo, caja en el dembow, hi-hat abierto a los
 * costados, un bajo 808 que no para, acordes que cambian cada compás (un
 * poco abiertos) y una voz al centro que canta sílabas sueltas, fuera de la
 * grilla, con vibrato.
 */
export function reggaeton({
  seconds = 16,
  bpm = 95,
  voice = true,
  mono = false,
  phrases = [[5, 9], [11, 14.5]],
  without = [],
  tacet = [],
  singer = {},
  intro = 0,
  melody = false,
}: MixOptions = {}): Mix {
  const n = Math.round(seconds * RATE);
  const left = new Float64Array(n);
  const right = new Float64Array(n);
  const beat = 60 / bpm;
  const bar = 4 * beat;
  const kicks: number[] = [];
  const snares: number[] = [];
  const hats: number[] = [];
  for (let b = 0; b * beat < seconds; b++) {
    if (b * beat < intro - 1e-9) continue;
    kicks.push(b * beat);
    snares.push((b + (b % 2 === 0 ? 0.75 : 0.5)) * beat);
    hats.push(b * beat, (b + 0.5) * beat);
  }
  const rand = random(11);

  const add = (at: number, length: number, fn: (d: number) => [number, number]) => {
    const from = Math.max(0, Math.round(at * RATE));
    const to = Math.min(n, Math.round((at + length) * RATE));
    for (let i = from; i < to; i++) {
      const [l, r] = fn(i / RATE - at);
      left[i] += l;
      right[i] += mono ? l : r;
    }
  };

  for (const k of without.includes("kick") ? [] : kicks) {
    add(k, 0.3, (d) => {
      const x = 0.9 * Math.exp(-d / 0.08) * Math.sin(2 * Math.PI * (50 * d + 3 * (1 - Math.exp(-d / 0.03))));
      return [x, x];
    });
  }
  // La caja de una caja de ritmos: la misma muestra en cada golpe (un poco
  // distinta, como con humanizar), con su cuerpo en 190 Hz y algo abierta.
  const sample = Array.from({ length: Math.round(0.2 * RATE) }, () => [rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1]);
  for (const s of without.includes("snare") ? [] : snares) {
    const gain = 0.9 + rand() * 0.2;
    add(s, 0.2, (d) => {
      const [center, l, r] = sample[Math.min(sample.length - 1, Math.round(d * RATE))];
      const e = 0.3 * gain * Math.exp(-d / 0.05);
      const body = 0.4 * Math.sin(2 * Math.PI * 190 * d) * Math.exp(-d / 0.03);
      const jitter = 0.1 * (rand() * 2 - 1);
      return [e * (0.8 * center + 0.2 * l + body + jitter), e * (0.8 * center + 0.2 * r + body + jitter)];
    });
  }
  for (const h of without.includes("hats") ? [] : hats) {
    let [pl, pr] = [0, 0];
    add(h, 0.08, (d) => {
      const e = 0.06 * Math.exp(-d / 0.02);
      const [l, r] = [rand() * 2 - 1, rand() * 2 - 1];
      const out: [number, number] = [e * (l - pl), e * (r - pr)];
      [pl, pr] = [l, r];
      return out;
    });
  }

  // El 808 y los acordes: cambian cada compás y vuelven cada dos.
  const chords = [
    [220, 261.6, 329.6],
    [174.6, 220, 261.6],
  ];
  let bassPhase = 0;
  const chordPhase = new Float64Array(12);
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    const which = Math.floor(t / bar) % 2;
    bassPhase += (2 * Math.PI * (which ? 44 : 49)) / RATE;
    const b808 = (without.includes("bass") || t < intro ? 0 : 0.35) * (Math.sin(bassPhase) + 0.3 * Math.sin(2 * bassPhase) + 0.12 * Math.sin(3 * bassPhase));
    const since = t - Math.floor(t / bar) * bar;
    const swell = Math.min(1, since / 0.03);
    let [l, r] = [b808, b808];
    (without.includes("chords") ? [] : chords[which]).forEach((f, note) => {
      for (const [side, detune] of [
        [0, 1.0025],
        [1, 0.9975],
      ] as const) {
        const p = (chordPhase[note * 2 + side] += (2 * Math.PI * f * detune) / RATE);
        let x = 0;
        for (let h = 1; h <= 6; h++) x += (0.025 / h) * Math.sin(h * p);
        if (side === 0) l += swell * x;
        else r += swell * x;
      }
    });
    left[i] += l;
    right[i] += mono ? l : r;
  }

  // La melodía: un sinte que se pulsa en cada corchea y se apaga solo.
  if (melody) {
    const notes = [440, 523.3, 659.3, 523.3, 587.3, 493.9, 440, 392];
    for (let i = 0; (i * beat) / 2 < seconds; i++) {
      const f = notes[i % notes.length];
      add((i * beat) / 2, beat / 2, (d) => {
        let x = 0;
        for (let h = 1; h <= 5; h++) x += (0.05 / h) * Math.sin(2 * Math.PI * h * f * d);
        x *= Math.min(1, d / 0.005) * Math.exp(-d / 0.12);
        return [x, x];
      });
    }
  }

  for (const [from, to] of tacet) {
    left.fill(0, Math.round(from * RATE), Math.min(n, Math.round(to * RATE)));
    right.fill(0, Math.round(from * RATE), Math.min(n, Math.round(to * RATE)));
  }

  const syllables: Mix["syllables"] = [];
  if (voice) {
    const f0s = singer.f0s ?? [175, 190, 210, 230, 250];
    /** Con estribillo, de qué sílaba del primer compás es copia. */
    const copyOf = new Map<Mix["syllables"][number], Mix["syllables"][number]>();
    for (const [from, to] of phrases) {
      const end = singer.hook ? Math.min(to, from + bar) : to;
      const first: Mix["syllables"] = [];
      for (let at = from; at < end; ) {
        // Rapeando, sílabas cortas y casi pegadas.
        const length = singer.rap ? 0.07 + rand() * 0.08 : 0.14 + rand() * 0.18;
        first.push({ at, length });
        at += length + (singer.rap ? 0.015 + rand() * 0.045 : 0.03 + rand() * 0.09);
      }
      syllables.push(...first);
      for (let loop = 1; singer.hook && from + loop * bar < to; loop++) {
        for (const s of first) {
          const again = { ...s, at: s.at + loop * bar };
          if (again.at + again.length > to) break;
          syllables.push(again);
          copyOf.set(again, s);
        }
      }
    }
    const vowels = new Map<Mix["syllables"][number], number[]>();
    for (const syllable of syllables) {
      const { at, length } = syllable;
      const original = copyOf.get(syllable);
      const f0 = (syllable.f0 = original ? original.f0! : f0s[Math.floor(rand() * f0s.length)]);
      const vowel = original ? vowels.get(original)! : VOWELS[Math.floor(rand() * VOWELS.length)];
      vowels.set(syllable, vowel);
      // El autotune clava la nota: ni se desliza ni tiene vibrato. Rapeando,
      // la voz sube y baja como al hablar, sin vibrato.
      const glide = (singer.tuned ? 0 : singer.rap ? 4 : 1) * (rand() - 0.5) * 0.06;
      const vibrato = singer.tuned || singer.rap ? 0 : 0.012;
      const gain = (f: number) => vowel.reduce((sum, formant, i) => sum + [1, 0.6, 0.25][i] * Math.exp(-(((f - formant) / (80 + formant * 0.1)) ** 2)), 0.02);
      /** Una voz que canta la sílaba: su nota, cuándo entra, a qué lado y qué tan fuerte. */
      const sing = (note: number, delay: number, [toLeft, toRight]: [number, number], level: number) => {
        // Los formantes de cada armónico, una vez por sílaba.
        const gains = Array.from({ length: Math.ceil(4500 / note) - 1 }, (_, i) => gain((i + 1) * note));
        let phase = 0;
        add(at + delay, length + 0.04, (d) => {
          const env = Math.min(1, d / 0.015) * Math.min(1, Math.max(0, (length + 0.04 - d) / 0.04));
          phase += (2 * Math.PI * note * (1 + glide * (d / length) + vibrato * Math.sin(2 * Math.PI * 5.5 * d))) / RATE;
          let x = 0;
          for (let h = 1; h <= gains.length; h++) x += gains[h - 1] * Math.sin(h * phase);
          x *= 0.1 * level * env;
          return [toLeft * x, toRight * x];
        });
      };
      sing(f0, 0, [1, 1], 1);
      // El coro: la misma voz grabada otra vez (un poco desafinada y tarde) y
      // otra una tercera arriba, abiertas a los lados.
      if (singer.coro) {
        sing(f0 * 1.007, 0.012, [0.9, 0.4], 0.7);
        sing(f0 * 1.26, 0.008, [0.4, 0.9], 0.6);
      }
      // El eco de la voz, a los costados: a la izquierda medio tiempo después
      // y a la derecha un tiempo después, más bajo.
      if (singer.echo) {
        sing(f0, beat / 2, [0.35, 0], 1);
        sing(f0, beat, [0, 0.15], 1);
      }
    }
  }
  return { left, right, kicks, snares, syllables };
}

/** Lo que hace el DJ: la segunda canción entra en `at` (s) y en `fade` s
 *  reemplaza a la primera. */
export function djMix(first: Mix, second: Mix, at: number, fade = 1): Mix {
  const start = Math.round(at * RATE);
  const n = start + second.left.length;
  const left = new Float64Array(n);
  const right = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const x = Math.min(1, Math.max(0, (i - start) / (fade * RATE)));
    const j = i - start;
    left[i] = (1 - x) * (first.left[i] ?? 0) + (j >= 0 ? x * second.left[j] : 0);
    right[i] = (1 - x) * (first.right[i] ?? 0) + (j >= 0 ? x * second.right[j] : 0);
  }
  const until = at + fade / 2;
  return {
    left,
    right,
    kicks: [...first.kicks.filter((t) => t < until), ...second.kicks.map((t) => t + at).filter((t) => t >= until)],
    snares: [...first.snares.filter((t) => t < until), ...second.snares.map((t) => t + at).filter((t) => t >= until)],
    syllables: [...first.syllables.filter((s) => s.at < at), ...second.syllables.map((s) => ({ ...s, at: s.at + at }))],
  };
}

export interface Heard {
  t: number;
  levels: Record<Cue, number>;
  hits: Record<Cue, number>;
}

/** Lo que oiría la app cada 10 ms (lib/audioInput.ts: createAnalysis). */
export function hear({ left, right }: Pick<Mix, "left" | "right">, sensitivity = 60): Heard[] {
  const mid = Float64Array.from(left, (l, i) => 0.5 * (l + right[i]));
  const side = Float64Array.from(left, (l, i) => 0.5 * (l - right[i]));
  const low = biquad(biquad(biquad(mid, "highpass", KICK_HZ[0], -3.01), "lowpass", KICK_HZ[1], -3.01), "lowpass", KICK_HZ[1], -3.01);
  const analysis = createAnalysis(RATE, () => sensitivity, () => false);
  const out: Heard[] = [];
  const step = RATE / 100;
  for (let end = 4096, tick = 0; end <= mid.length; end += step, tick++) {
    const t = (end / RATE) * 1000;
    analysis.tick(t, {
      low: Float32Array.from(low.subarray(end - 4096, end)),
      spectrum:
        tick % 2 === 0
          ? { all: toDb(spectrum(mid, end, 2048)), mid: toDb(spectrum(mid, end, 4096)), side: toDb(spectrum(side, end, 4096)) }
          : undefined,
    });
    out.push({ t: end / RATE, levels: { ...analysis.feed.levels }, hits: { ...analysis.feed.hits! } });
  }
  return out;
}

/** Cuándo empezó cada golpe contado de `cue` (s). */
export function hitTimes(heard: Heard[], cue: Cue): number[] {
  const times: number[] = [];
  // El contador llega al golpe en un instante: arranca cuando sale del entero.
  for (const h of heard) if (Math.ceil(h.hits[cue] - 1e-6) > times.length) times.push(h.t);
  return times;
}

/**
 * La voz y la pista por separado, de lo que suena y mientras suena (sin
 * redes neuronales):
 *
 * - La pista se repite: el dembow, el bajo y los acordes vuelven a sonar
 *   igual cada uno o dos compases; la voz no (cada verso dice otra cosa). Por
 *   cada instante se buscan los más parecidos de los últimos 20 s (de hace
 *   más de 1 s) y su mediana es la pista; lo que sobra es lo que no se
 *   repite (REPET-SIM: Rafii y Pardo, 2012).
 * - La voz va al centro del estéreo: lo que suena distinto en cada parlante
 *   (sintes abiertos, reverb, platillos) no es voz. Con un micrófono (mono)
 *   esto no ayuda y se confía en lo demás.
 * - La voz es afinada: armónicos que sobresalen. El ruido de la caja, de los
 *   platillos o de un riser no.
 * - Cuando nada se repite (canta sola, o tan fuerte que tapa la pista) solo
 *   es voz una nota que se lleva casi todo y sigue en su lugar 20 ms después.
 *
 * Los golpes de la pista son las subidas de golpe de lo que suena, sin
 * contar lo que en ese instante es de la voz ni el eco de lo que cantó.
 */

export interface Separated {
  /** Lo que suena de la voz ahora (dB, en la escala de las bandas de audioInput). */
  voiceDb: number;
  /** 0–1: qué tan seguro es que alguien está cantando. */
  voice: number;
  /** Empezó un golpe de la pista (bombo, caja, palmas…), sin contar la voz ni las notas de un instrumento. */
  trackHit: boolean;
  /** Empezó un golpe o una nota de un instrumento (un pitito, un piano), sin contar la voz. */
  noteHit: boolean;
}

export interface Separator {
  /** `mid` y `side`: lo del centro, (L+R)/2, y lo de los costados, (L−R)/2,
   *  en dB por frecuencia (AnalyserNode.getFloatFrequencyData). */
  push(mid: Float32Array, side: Float32Array, now: number, gate: number): Separated;
}

/** Dónde se busca la voz (Hz): sus armónicos y formantes, sin el bajo. */
const VOICE_HZ: [number, number] = [200, 4000];
/** Lo que se compara y donde se buscan los golpes de la pista (Hz). */
const RANGE_HZ: [number, number] = [40, 11000];
const BANDS_PER_OCTAVE = 6;
/** Los golpes de la pista se buscan desde aquí: los del bombo ya los marca
 *  audioInput (followKick), y abajo la cola del bombo y el 808 baten. */
const HITS_FROM_HZ = 150;
/** Los golpes de los platillos cuentan menos: si no, la pista parpadea en
 *  cada semicorchea del hi-hat. */
const CYMBALS_FROM_HZ = 5000;
const CYMBALS_WEIGHT = 0.3;

/** Cuánto se recuerda, lo más nuevo que se usa para comparar (la voz que
 *  se sostiene no se compara con ella misma) y con cuántos parecidos. */
const HISTORY_MS = 20000;
const MIN_AGE_MS = 1000;
const NEIGHBORS = 5;
const MIN_NEIGHBORS = 3;
/** Qué tan parecido (correlación de las bandas) tiene que ser un instante
 *  para contar como la misma parte de la pista. */
const MIN_SIMILARITY = 0.75;

/** Lo que sonó a los costados se olvida de a 1,5 dB por segundo. */
const SIDE_HOLD_DROP_DB_PER_S = 1.5;

/** Un armónico sobresale de lo que lo rodea (±150 Hz): desde 3 dB cuenta
 *  algo, desde 12 dB entero. */
const PEAK_HALF_HZ = 150;
const PEAK_FROM_DB = 3;
const PEAK_FULL_DB = 12;

/** El que canta hace una nota a la vez: sus armónicos caen en múltiplos de
 *  una sola nota (70–1000 Hz, de un bajo a una soprano, buscada de a 1/96 de
 *  octava, con ±1,5 % de margen por el vibrato). El ruido de una caja o los
 *  acordes no. */
const F0_HZ: [number, number] = [70, 1000];
const F0_STEPS_PER_OCTAVE = 96;
const HARMONIC_SLACK = 0.015;
/** Con cuántos armónicos que suenen (al menos un 3 % del más fuerte: la voz
 *  junta su fuerza en los de sus formantes) es una voz. */
const MIN_HARMONICS = 3;
const HARMONIC_FLOOR = 0.03;
/** Desde esta nota (Hz) caben pocos armónicos hasta 4 kHz: bastan dos. */
const HIGH_F0 = 400;
const MIN_HARMONICS_HIGH = 2;
/** Una nota más grave (la mitad, un tercio, un cuarto) es la de verdad si
 *  asoman al menos tres cuartos de sus armónicos de en medio, contando desde
 *  40 dB por debajo del más fuerte de ellos... */
const BELOW_SHOWING = 0.75;
const BELOW_FAINT = 1e-4;
/** ...y el pico de cada uno cae a lo más a media frecuencia (o a un 1 % del
 *  armónico, por el vibrato) de donde va. */
const BELOW_OFF_BINS = 0.5;
const BELOW_OFF = 0.01;
/** Una segunda nota cuenta si explica al menos un cuarto de lo que la primera. */
const SECOND_NOTE = 0.25;
/** Sin una pista que se repita para restar, la nota tiene que llevarse esta
 *  parte de lo que sobresale: una voz sola se lleva más del 90 %, unos
 *  acordes (tres notas) a lo más dos tercios. */
const ALONE_SHARE = 0.8;
/** ...y seguir en la misma nota que 20 ms antes (o una octava arriba o abajo),
 *  con este margen: el ruido de una caja cae en otra nota a cada instante. */
const ALONE_SAME_NOTE = 0.02;
/** Una nota que baja más de 1 dB cada 20 ms, desde a lo más 3 instantes
 *  después de tocarse, se está apagando sola (un sinte pulsado, un piano,
 *  una guitarra): no es una sílaba sostenida. */
const FADING = 10 ** (-1 / 10);
const PLUCK_PEAK = 3;
/** Y viene bajando 4 instantes seguidos (80 ms): una sílaba se corta antes. */
const PLUCK_FALL = 4;
/** Clavada: a lo más un paso de 1/96 de octava entre lo más bajo y lo más alto (la nota cae entre dos pasos). */
const STEADY_STEPS = 1;
/** El instrumento sigue tocando 1,5 s después de su última nota así; su
 *  registro, con una tercera mayor de margen. Una nota que se sostiene 120 ms
 *  sin apagarse ya no es de él. */
const INSTRUMENT_MS = 1500;
const INSTRUMENT_SPAN = 1.25;
const SUSTAINED = 6;
/** Cuánto dura el eco de una nota cantada (un tiempo y medio a 95 BPM). */
const ECHO_MS = 1000;
/** Se recuerda para el eco solo lo que sonó mientras se oye cantar (0–1). */
const ECHO_SINGING = 0.5;
/** Lo que suele sonar en la zona de la voz: el promedio de los últimos ~2 s; un
 *  instante cuenta como mínimo con la mitad de eso. */
const USUAL_MS = 2000;
const USUAL_SHARE = 0.5;

/** Qué parte de lo que suena en la zona de la voz tiene que ser voz para
 *  decir que alguien canta, y cuánto tarda en decidirlo. */
const VOICE_FROM = 0.12;
const VOICE_FULL = 0.3;
const VOICE_ATTACK_MS = 30;
const VOICE_RELEASE_MS = 220;

/** Un golpe de la pista sobresale de los últimos 1,5 s (veces la mediana),
 *  con un mínimo (dB sumados de todas las bandas), y entre golpes al menos
 *  100 ms (un redoble rápido entra). */
const ONSET_WINDOW_MS = 1500;
const ONSET_FACTOR = 2.5;
const ONSET_MIN = 12;
const ONSET_GAP_MS = 100;
/** Con un tercio de la banda de la voz, la banda ya no cuenta para los golpes. */
const VOICE_SHARE_MUTES = 3;

const SILENT: Separated = { voiceDb: -120, voice: 0, trackHit: false, noteHit: false };

/** Cómo se reparte lo que suena entre las bandas (o solo entre las de
 *  `only`), sin importar qué tan fuerte: para comparar dos instantes
 *  (correlación). */
function shapeOf(levels: Float64Array, into: Float64Array, only?: Uint8Array): Float64Array {
  let count = 0;
  let mean = 0;
  for (let b = 0; b < levels.length; b++) {
    if (only && !only[b]) continue;
    mean += levels[b];
    count++;
  }
  mean /= count || 1;
  let norm = 0;
  for (let b = 0; b < levels.length; b++) norm += (into[b] = only && !only[b] ? 0 : levels[b] - mean) ** 2;
  norm = Math.sqrt(norm) || 1;
  for (let b = 0; b < levels.length; b++) into[b] /= norm;
  return into;
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

export function createSeparator(hzPerBin: number, binCount: number): Separator {
  const bin = (hz: number) => Math.min(binCount - 1, Math.max(1, Math.round(hz / hzPerBin)));
  // Bandas de 1/6 de octava, cada una con al menos una frecuencia.
  const edges = [bin(RANGE_HZ[0])];
  for (let i = 1; RANGE_HZ[0] * 2 ** (i / BANDS_PER_OCTAVE) <= RANGE_HZ[1]; i++) {
    const end = bin(RANGE_HZ[0] * 2 ** (i / BANDS_PER_OCTAVE));
    if (end > edges[edges.length - 1]) edges.push(end);
  }
  const bandCount = edges.length - 1;
  const [lo, hi] = [edges[0], edges[bandCount]];
  const weight = Float64Array.from({ length: bandCount }, (_, b) => {
    const hz = edges[b] * hzPerBin;
    return hz < HITS_FROM_HZ ? 0 : hz >= CYMBALS_FROM_HZ ? CYMBALS_WEIGHT : 1;
  });
  const [v0, v1] = [Math.max(lo, bin(VOICE_HZ[0])), Math.min(hi, bin(VOICE_HZ[1]))];
  const voiceBins = v1 - v0;
  const half = Math.max(1, Math.round(PEAK_HALF_HZ / hzPerBin));
  // Las frecuencias de los armónicos de cada nota posible, dentro de la zona de la voz.
  const notes: { f0: number; bins: Int32Array; harmonics: [from: number, to: number, h: number][] }[] = [];
  for (let f0 = F0_HZ[0]; f0 <= F0_HZ[1]; f0 *= 2 ** (1 / F0_STEPS_PER_OCTAVE)) {
    const bins = new Set<number>();
    const harmonics: [number, number, number][] = [];
    for (let h = 1; h * f0 < VOICE_HZ[1]; h++) {
      const at = Math.round((h * f0) / hzPerBin) - v0;
      const slack = Math.max(2, Math.round((HARMONIC_SLACK * h * f0) / hzPerBin));
      const [from, to] = [Math.max(0, at - slack), Math.min(voiceBins, at + slack + 1)];
      if (from >= to) continue;
      harmonics.push([from, to, h]);
      for (let j = from; j < to; j++) bins.add(j);
    }
    notes.push({ f0, bins: Int32Array.from(bins), harmonics });
  }

  // Lo que se recuerda de cada instante: la forma de sus bandas (para
  // compararlo) y cuánto suena cada frecuencia de la zona de la voz.
  const capacity = Math.ceil(HISTORY_MS / 10);
  const times = new Float64Array(capacity).fill(-Infinity);
  const shapes = new Float32Array(capacity * bandCount);
  // Y solo de lo que queda fuera de la zona de la voz (el bombo, el bajo, los
  // platillos): dice en qué parte de la pista se está aunque la voz tape el resto.
  const outside = Uint8Array.from({ length: bandCount }, (_, b) => +(edges[b + 1] <= v0 || edges[b] >= v1));
  const outShapes = new Float32Array(capacity * bandCount);
  const amplitudes = new Float32Array(capacity * voiceBins);
  let head = 0;

  const power = new Float64Array(hi);
  const levels = new Float64Array(bandCount);
  /** Cada banda de la pista sin la voz, en el instante anterior. */
  const before = new Float64Array(bandCount);
  /** La pista sin la voz en cada banda, y cuánto de la banda es de la voz (ahora y antes). */
  const trackLevels = new Float64Array(bandCount);
  const shares = new Float64Array(bandCount);
  const sharesBefore = new Float64Array(bandCount);
  /** Cuánto de cada banda es de la nota del instrumento. */
  const instrumentShares = new Float64Array(bandCount);
  /** Lo que subió cada banda, y el golpe que espera confirmarse. */
  const rises = new Float64Array(bandCount);
  let pending: { t: number; threshold: number; rises: Float64Array; shares: Float64Array; instrument: Float64Array; wait: number } | null = null;
  let hasBefore = false;
  const shape = new Float64Array(bandCount);
  const outShape = new Float64Array(bandCount);
  const centerDb = new Float64Array(voiceBins);
  const sideHeld = new Float64Array(voiceBins);
  const sums = new Float64Array(voiceBins + 1);
  /** Lo mismo de todo lo que suena (centro y costados), para el eco. */
  const allDb = new Float64Array(voiceBins);
  const allSums = new Float64Array(voiceBins + 1);
  /** Hasta cuándo puede sonar el eco en cada frecuencia: las que sonaron como voz mientras cantaba. */
  const echoUntil = new Float64Array(voiceBins);
  /** 0–1: cuánto sobresale esa frecuencia de lo que la rodea (todo lo que suena). */
  const standsOut = (j: number) => {
    const from = Math.max(0, j - half);
    const to = Math.min(voiceBins, j + half + 1);
    const around = (allSums[to] - allSums[from]) / (to - from);
    return Math.min(1, Math.max(0, (allDb[j] - around - PEAK_FROM_DB) / (PEAK_FULL_DB - PEAK_FROM_DB)));
  };
  const voiced = new Float64Array(voiceBins);
  /** Lo que la pista tendría en cada frecuencia (la mediana de los parecidos). */
  const background = new Float64Array(voiceBins);
  const sung = new Float64Array(voiceBins);
  const onNote = new Uint8Array(voiceBins);
  /** Las frecuencias de la nota del instrumento que toca ahora. */
  const onInstrument = new Uint8Array(voiceBins);
  const neighbors: number[] = [];
  const sims: number[] = [];
  const column: number[] = [];
  const onsets: { t: number; value: number }[] = [];
  let lastOnset = -Infinity;
  /** La nota que mejor explicaba lo que sobresalía 20 ms antes (0: ninguna) y cuánto juntaba. */
  let lastF0 = 0;
  let lastCaught = 0;
  /** Cuántos instantes seguidos va la misma nota, y cuántos viene bajando. */
  let heldFor = 0;
  let fallFor = 0;
  /** El instrumento que toca notas que se apagan solas: hasta cuándo y en qué registro (Hz). */
  let instrumentUntil = -Infinity;
  /** La última nota que se apagó sola: cuándo y cuál (Hz). */
  let lastPluck = -Infinity;
  let lastPluckF0 = 0;
  let instrumentLow = 0;
  let instrumentHigh = 0;
  /** Entre qué notas anduvo la que va sonando (índices de `notes`). */
  let noteLow = -1;
  let noteHigh = -1;
  let ratio = 0;
  let usual = 0;
  let last = -Infinity;

  function nearest(now: number, minSimilarity: number, current: Float64Array, stored: Float32Array): void {
    neighbors.length = 0;
    sims.length = 0;
    for (let i = 0; i < capacity; i++) {
      const age = now - times[i];
      if (age < MIN_AGE_MS || age > HISTORY_MS) continue;
      let sim = 0;
      for (let b = 0, o = i * bandCount; b < bandCount; b++) sim += current[b] * stored[o + b];
      if (sim < minSimilarity) continue;
      if (neighbors.length === NEIGHBORS && sim <= sims[NEIGHBORS - 1]) continue;
      let at = Math.min(neighbors.length, NEIGHBORS - 1);
      while (at > 0 && sims[at - 1] < sim) at--;
      neighbors.splice(at, 0, i);
      sims.splice(at, 0, sim);
      if (neighbors.length > NEIGHBORS) {
        neighbors.pop();
        sims.pop();
      }
    }
  }

  /** La nota que mejor explica lo que sobresale (sin lo ya tomado): lo de
   *  sus armónicos, menos lo que juntaría cualquier nota al azar. */
  function pick(total: number) {
    let best: { note: (typeof notes)[number]; score: number; caught: number } | null = null;
    for (const note of notes) {
      const tried = tally(note, total);
      if (tried.score > (best?.score ?? 0)) best = tried;
    }
    if (!best) return null;
    // Una voz grave con sus formantes arriba sale como una nota una o dos
    // octavas (o una quinta) más aguda: es la de abajo si casi todos sus
    // armónicos de en medio también asoman, aunque sea despacio. La nota
    // suelta de un instrumento no tiene nada en medio, y unos acordes solo
    // algunos (los de la otra nota).
    const at = notes.indexOf(best.note);
    let found = best;
    for (const times of [2, 3, 4]) {
      const lower = notes[at - Math.round(F0_STEPS_PER_OCTAVE * Math.log2(times))];
      if (!lower) break;
      const between = lower.harmonics.filter(([, , h]) => h % times !== 0);
      // Cuánto suena cada uno y dónde está su pico: tiene que caer justo en
      // su armónico (una nota de otro acorde cae cerca, pero corrida).
      const energy = between.map(([from, to]) => sung.subarray(from, to).reduce((a, b) => a + b, 0));
      const loudest = Math.max(0, ...energy);
      const showing = between.filter(([from, to, h], i) => {
        if (energy[i] <= 0 || energy[i] < BELOW_FAINT * loudest) return false;
        let center = 0;
        for (let j = from; j < to; j++) center += j * sung[j];
        const offHz = Math.abs((center / energy[i] + v0) * hzPerBin - h * lower.f0);
        return offHz <= Math.max(BELOW_OFF_BINS * hzPerBin, BELOW_OFF * h * lower.f0);
      }).length;
      if (between.length > 0 && showing >= BELOW_SHOWING * between.length) found = tally(lower, total);
    }
    return found;
  }

  function tally(note: (typeof notes)[number], total: number) {
    let caught = 0;
    let free = 0;
    for (let i = 0; i < note.bins.length; i++) {
      const j = note.bins[i];
      if (onNote[j]) continue;
      caught += sung[j];
      free++;
    }
    return { note, score: caught - (free / voiceBins) * total, caught };
  }

  return {
    push(mid, side, now, gate) {
      const dt = Number.isFinite(last) ? now - last : 0;
      last = now;
      let total = 0;
      for (let k = lo; k < hi; k++) total += (power[k] = 10 ** (mid[k] / 10));
      if (10 * Math.log10(total + 1e-12) <= gate) {
        hasBefore = false;
        ratio = 0;
        lastF0 = 0;
        return SILENT;
      }

      for (let b = 0; b < bandCount; b++) {
        let sum = 1e-12;
        for (let k = edges[b]; k < edges[b + 1]; k++) sum += power[k];
        levels[b] = Math.max(gate, 10 * Math.log10(sum));
      }
      shapeOf(levels, shape);

      // Lo que se repite. Si nada se parece lo bastante (una voz fuerte cambia
      // todo el sonido, o la pista calló y solo canta), los más parecidos que
      // haya hacen de pista, o nada si no se oyó nada antes; y entonces solo
      // es voz una nota que se lleva casi todo lo que sobresale.
      nearest(now, MIN_SIMILARITY, shape, shapes);
      const matched = neighbors.length >= MIN_NEIGHBORS;
      shapeOf(levels, outShape, outside);
      if (!matched) nearest(now, -Infinity, outShape, outShapes);

      // Lo del centro, en dB, y su promedio alrededor: para ver qué sobresale.
      // Los costados se recuerdan un rato: un sinte abierto (dos voces
      // desafinadas, un chorus) a ratos suena igual en los dos lados.
      const fade = 10 ** ((-SIDE_HOLD_DROP_DB_PER_S * dt) / 10000);
      for (let j = 0; j < voiceBins; j++) {
        const k = v0 + j;
        sideHeld[j] = Math.max(10 ** (side[k] / 10), sideHeld[j] * fade);
        centerDb[j] = 10 * Math.log10(Math.max(0, power[k] - sideHeld[j]) + 1e-15);
        sums[j + 1] = sums[j] + centerDb[j];
        allDb[j] = 10 * Math.log10(power[k] + 1e-15);
        allSums[j + 1] = allSums[j] + allDb[j];
      }
      let voicePower = 0;
      let voiceRange = 0;
      for (let j = 0; j < voiceBins; j++) {
        const k = v0 + j;
        voiceRange += power[k];
        column.length = 0;
        for (const i of neighbors) column.push(amplitudes[i * voiceBins + j]);
        background[j] = column.length > 0 ? median(column) : 0;
        const left = Math.max(0, Math.sqrt(power[k]) - background[j]);
        // Lo que no se repite, y solo lo que suena igual en los dos parlantes.
        voiced[j] = Math.min(left * left, 10 ** (centerDb[j] / 10));
        const from = Math.max(0, j - half);
        const to = Math.min(voiceBins, j + half + 1);
        const around = (sums[to] - sums[from]) / (to - from);
        const peak = Math.min(1, Math.max(0, (centerDb[j] - around - PEAK_FROM_DB) / (PEAK_FULL_DB - PEAK_FROM_DB)));
        sung[j] = voiced[j] * peak;
        voicePower += sung[j];
      }
      // Lo de los armónicos de la nota que mejor explica lo que sobresale es
      // la voz; lo demás, no.
      onNote.fill(0);
      onInstrument.fill(0);
      const f0Before = lastF0;
      lastF0 = 0;
      if (voicePower > 0) {
        const total = voicePower;
        const best = pick(total);
        voicePower = 0;
        const caughtBefore = lastCaught;
        lastCaught = best?.caught ?? 0;
        if (best) lastF0 = best.note.f0;
        const alone = best !== null && best.caught >= ALONE_SHARE * total;
        const held = best !== null && [0.5, 1, 2].some((octave) => Math.abs(Math.log((best.note.f0 * octave) / f0Before)) < ALONE_SAME_NOTE);
        // La nota de un sinte, un piano o una guitarra se toca y se va
        // apagando sola: empieza a bajar enseguida y sigue bajando. El que
        // canta primero sostiene la sílaba (y un bajón suelto del vibrato no
        // cuenta). Esa no es voz, aunque sus armónicos igual se restan de la pista.
        heldFor = held ? heldFor + 1 : 0;
        fallFor = held && best.caught < caughtBefore * FADING ? fallFor + 1 : 0;
        // La nota de un instrumento queda clavada en su altura; la voz se mueve
        // (vibrato, se desliza) aunque sea un poco.
        const at = best ? notes.indexOf(best.note) : -1;
        [noteLow, noteHigh] = held ? [Math.min(noteLow, at), Math.max(noteHigh, at)] : [at, at];
        const plucked = fallFor >= PLUCK_FALL && heldFor - fallFor <= PLUCK_PEAK && noteHigh - noteLow <= STEADY_STEPS;
        // Un instrumento que toca notas así (un pitito, un piano, una
        // guitarra) es de la pista: lo que vuelva a sonar en su registro
        // mientras toca no se le resta, para que la pista siga sus notas. Lo
        // que se sostiene un rato en ese registro sí puede ser voz.
        if (best && plucked) {
          // No la cantó nadie: su eco no apaga nada.
          for (let i = 0; i < best.note.bins.length; i++) echoUntil[best.note.bins[i]] = 0;
        }
        // Con dos notas así seguidas hay un instrumento tocando (una sílaba
        // suelta que se le parezca no alcanza).
        if (best && fallFor === PLUCK_FALL && plucked) {
          const again = now - lastPluck <= INSTRUMENT_MS;
          if (again) {
            const playing = now <= instrumentUntil;
            instrumentLow = Math.min(playing ? instrumentLow : Infinity, best.note.f0, lastPluckF0);
            instrumentHigh = Math.max(playing ? instrumentHigh : 0, best.note.f0, lastPluckF0);
            instrumentUntil = now + INSTRUMENT_MS;
          }
          [lastPluck, lastPluckF0] = [now, best.note.f0];
        }
        const isInstrument = (f0: number) => now <= instrumentUntil && f0 >= instrumentLow / INSTRUMENT_SPAN && f0 <= instrumentHigh * INSTRUMENT_SPAN;
        const instrumental = best !== null && heldFor < SUSTAINED && isInstrument(best.note.f0);
        // Sus notas cuentan para la pista sin batería, no para la de batería.
        if (best && instrumental) for (let i = 0; i < best.note.bins.length; i++) onInstrument[best.note.bins[i]] = 1;
        if (best && (matched || alone) && !instrumental) {
          // Sus armónicos se restan de la pista igual (una sílaba que recién
          // entra todavía no los muestra todos, ni sigue en su nota)...
          for (let i = 0; i < best.note.bins.length; i++) onNote[best.note.bins[i]] = 1;
          // Y los de una octava abajo: si los impares suenan poco, la nota
          // que mejor explica la voz sale una octava arriba, y lo que esos
          // impares suben al empezar la sílaba parecería un golpe.
          const below = notes[notes.indexOf(best.note) - F0_STEPS_PER_OCTAVE];
          if (below) for (let i = 0; i < below.bins.length; i++) onNote[below.bins[i]] = 1;
          // ...pero una voz suena con varios a la vez; el barrido de un bombo
          // o una nota suelta de un sinte, con uno o dos. Una voz aguda deja
          // pocos en la zona de la voz: le bastan dos.
          const strong = best.note.harmonics.map(([from, to]) => sung.subarray(from, to).reduce((a, b) => a + b, 0));
          const loudest = Math.max(...strong);
          const sounding = strong.filter((e) => e > 0 && e >= HARMONIC_FLOOR * loudest).length;
          if ((matched || held) && !plucked && sounding >= (best.note.f0 >= HIGH_F0 ? MIN_HARMONICS_HIGH : MIN_HARMONICS)) {
            // Con lo de la octava de abajo: así no da saltos cuando la nota
            // que mejor la explica pasa de una octava a otra.
            for (let j = 0; j < voiceBins; j++) if (onNote[j]) voicePower += sung[j];
          }
          // Al pasar de una sílaba a otra suenan dos notas a la vez: la otra
          // también se le resta a la pista.
          const other = pick(total - best.caught);
          if (other && other.score >= SECOND_NOTE * best.score) {
            // Salvo que sea una nota del instrumento que está tocando debajo.
            const mark = isInstrument(other.note.f0) ? onInstrument : onNote;
            for (let i = 0; i < other.note.bins.length; i++) mark[other.note.bins[i]] = 1;
          }
        }
      }

      // El eco de la voz (y la cola de la reverb) repite lo que cantó hace un
      // momento, casi siempre a los costados: no es voz para lo de arriba,
      // pero tampoco un golpe. Lo que sobresale en las notas que cantó en el
      // último segundo pesa como voz.
      // Golpes de la pista: lo que sube de golpe en cada banda de lo que
      // suena menos la voz (sus armónicos), así una sílaba no es un golpe.
      // Donde la voz (o su eco) pesa (ahora, recién o en la banda de al lado,
      // adonde se derrama) la banda no cuenta: lo que se le resta nunca es
      // exacto y una sílaba asomaría como golpe. La caja y el bombo se oyen
      // igual en el resto (el cuerpo abajo, el chasquido arriba).
      for (let b = 0; b < bandCount; b++) {
        let sum = 1e-12;
        let fromVoice = 0;
        let fromEcho = 0;
        let fromInstrument = 0;
        for (let k = edges[b]; k < edges[b + 1]; k++) {
          const inside = k >= v0 && k < v1;
          const voice = inside && onNote[k - v0] ? Math.min(power[k], voiced[k - v0]) : 0;
          sum += power[k] - voice;
          fromVoice += voice;
          if (inside && echoUntil[k - v0] > now && !onNote[k - v0]) fromEcho += power[k] * standsOut(k - v0);
          if (inside && onInstrument[k - v0]) fromInstrument += Math.min(power[k], voiced[k - v0]);
        }
        trackLevels[b] = Math.max(gate, 10 * Math.log10(sum));
        shares[b] = Math.max(fromVoice, fromEcho) / (sum + fromVoice);
        instrumentShares[b] = fromInstrument / (sum + fromVoice);
      }
      // Un golpe que asoma se confirma en el instante siguiente: si lo que
      // subió era el comienzo de una sílaba, ahí ya se ve que es voz. Sin una
      // pista que se repita, la voz se reconoce un instante más tarde (tiene
      // que seguir en su nota): se espera uno más.
      // Dos cuentas: con las notas del instrumento (la pista sin batería) y sin ellas (la de batería).
      let trackHit = false;
      let noteHit = false;
      if (pending) {
        for (let b = 0; b < bandCount; b++) {
          pending.shares[b] = Math.max(pending.shares[b], shares[b]);
          pending.instrument[b] = Math.max(pending.instrument[b], instrumentShares[b]);
        }
        if (--pending.wait === 0) {
          let kept = 0;
          let drums = 0;
          for (let b = 0; b < bandCount; b++) {
            const rise = pending.rises[b] * Math.max(0, 1 - VOICE_SHARE_MUTES * pending.shares[b]);
            kept += rise;
            drums += rise * Math.max(0, 1 - VOICE_SHARE_MUTES * pending.instrument[b]);
          }
          noteHit = kept >= pending.threshold;
          trackHit = drums >= pending.threshold;
          if (noteHit) lastOnset = pending.t;
          pending = null;
        }
      }
      let onset = 0;
      for (let b = 0; b < bandCount; b++) {
        const share = Math.max(shares[b], b > 0 ? shares[b - 1] : 0, b + 1 < bandCount ? shares[b + 1] : 0, sharesBefore[b]);
        const rise = hasBefore ? Math.max(0, trackLevels[b] - before[b]) : 0;
        rises[b] = weight[b] * Math.max(0, 1 - VOICE_SHARE_MUTES * share) * rise;
        onset += rises[b];
      }
      before.set(trackLevels);
      sharesBefore.set(shares);
      hasBefore = true;
      while (onsets.length > 0 && now - onsets[0].t > ONSET_WINDOW_MS) onsets.shift();
      const threshold = Math.max(ONSET_MIN, ONSET_FACTOR * (onsets.length > 0 ? median(onsets.map((o) => o.value)) : 0));
      if (!pending && !noteHit && onset >= threshold && now - lastOnset >= ONSET_GAP_MS) {
        pending = { t: now, threshold, rises: rises.slice(), shares: new Float64Array(bandCount), instrument: new Float64Array(bandCount), wait: matched ? 1 : 2 };
      }
      onsets.push({ t: now, value: onset });

      // Contra lo que suele sonar en la zona de la voz: en un instante casi
      // vacío (entre un bombo y otro) cualquier resto parecería mucho.
      usual += (voiceRange - usual) * (1 - Math.exp(-dt / USUAL_MS));
      const target = voicePower / (Math.max(voiceRange, USUAL_SHARE * usual) + 1e-12);
      ratio += (target - ratio) * (1 - Math.exp(-dt / (target > ratio ? VOICE_ATTACK_MS : VOICE_RELEASE_MS)));
      const x = Math.min(1, Math.max(0, (ratio - VOICE_FROM) / (VOICE_FULL - VOICE_FROM)));
      // Mientras canta, lo que sonó como su voz puede volver como eco.
      if (x >= ECHO_SINGING) for (let j = 0; j < voiceBins; j++) if (onNote[j] && sung[j] > 0) echoUntil[j] = now + ECHO_MS;

      // Se recuerda la pista sin la voz (si no, más adelante una sílaba se
      // parecería a otra y la voz pasaría por pista), pero solo si se oye
      // cantar: si no, se le iría sacando a la pista lo suyo. Y después de
      // comparar: un instante no es parecido a sí mismo.
      const cleaned = target >= VOICE_FROM;
      times[head] = now;
      shapes.set(shapeOf(cleaned ? before : levels, shape), head * bandCount);
      outShapes.set(shapeOf(cleaned ? before : levels, outShape, outside), head * bandCount);
      for (let j = 0; j < voiceBins; j++) {
        const heard = Math.sqrt(power[v0 + j]);
        amplitudes[head * voiceBins + j] = cleaned && onNote[j] ? Math.min(heard, background[j]) : heard;
      }
      head = (head + 1) % capacity;

      return { voiceDb: 10 * Math.log10(voicePower + 1e-12), voice: x * x * (3 - 2 * x), trackHit, noteHit };
    },
  };
}

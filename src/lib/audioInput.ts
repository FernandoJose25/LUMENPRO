import { useCallback, useEffect, useRef, useState } from "react";
import { createBeatTracker, type BeatTracker } from "@/lib/beatTracker";
import { createIntensityDetector, spectralFlux, type Intensity } from "@/lib/intensity";
import { appLabel, appOf, isPcSource, openPcAudio } from "@/lib/pcAudio";
import { createSeparator } from "@/lib/separation";
import { readSetting, writeSetting } from "@/lib/settings";

/** Las partes de lo que suena que se dibujan (Música → Pista) y con las que
 *  se busca el ritmo. */
export type Band = "bass" | "mid" | "treble";

/** Hz. */
const BANDS: Record<Band, [number, number]> = { bass: [40, 160], mid: [160, 2000], treble: [2000, 10000] };
export const BAND_NAMES = Object.keys(BANDS) as Band[];

/** Lo que pueden seguir los effects (Effect.source): los golpes del bombo,
 *  los de toda la pista sin la voz, o la voz sin la pista. */
export type Cue = "bass" | "track" | "voice";
export const CUES: Cue[] = ["bass", "track", "voice"];

/** Los graves se miran cada 10 ms; el espectro (ritmo, pista y voz), cada ~20. */
const TICK_MS = 10;
const SPECTRUM_MS = 18;
/** El espectro de siempre y el de la voz y la pista, que necesita ver los
 *  armónicos de una voz grave (más finos). */
const SPECTRUM_SIZE = 2048;
const SEPARATION_SIZE = 4096;
const BPM_REFRESH_MS = 500;

/** Lo que se está oyendo ahora. Vive fuera de React: cambia 100 veces por
 *  segundo y lo leen los medidores y el enlace con el motor. */
export interface AudioFeed {
  /** 0–1: los graves y la pista, 1 en cada golpe que se apaga rápido hasta el
   *  siguiente (sin golpes, 0); la voz, cuánto se oye al que canta. Es lo
   *  que siguen los effects. */
  levels: Record<Cue, number>;
  /** Golpes contados (sílabas en la voz), con decimales (cada uno llega en
   *  un instante): lo que sigue a una parte avanza con ellos. */
  hits?: Record<Cue, number>;
  /** Para dibujar lo que suena (Música → Pista): en silencio o en pausa es 0
   *  de verdad. */
  loudness?: Record<Band, number>;
  /** Golpes contados, con decimales; null si no se reconoce un ritmo. */
  beats: () => number | null;
  bpm: () => number | null;
  /** Sin un ritmo reconocido (voces, ruido, una pausa) cuenta como silencio. */
  musicOnly?: () => boolean;
  /** Cómo suena: calmada, normal o intensa (lib/intensity.ts). */
  intensity?: () => Intensity | null;
}

const SILENCE: Record<Cue, number> = { bass: 0, track: 0, voice: 0 };

/** Lo que se le pasa a los effects: con "Solo con música", sin ritmo no suena nada. */
export function heardLevels(feed: AudioFeed): Record<Cue, number> {
  return feed.musicOnly?.() && feed.beats() === null ? { ...SILENCE } : { ...feed.levels };
}

/** Al oír un golpe (de los graves o de la pista): el enlace con el motor lo
 *  manda en el acto, sin esperar su próximo envío, y la luz cae con el golpe. */
const hitListeners = new Set<() => void>();
export function onHit(listener: () => void): () => void {
  hitListeners.add(listener);
  return () => hitListeners.delete(listener);
}

let feed: AudioFeed | null = null;
/** La canción que suena en la laptop (lib/musicPlayer.ts): manda sobre lo
 *  que oye el micrófono. */
let songFeed: AudioFeed | null = null;
export const setSongFeed = (next: AudioFeed | null) => {
  songFeed = next;
};
/** null si no se está escuchando ni suena una canción. */
export const getAudioFeed = () => songFeed ?? feed;
export const setAudioFeed = (next: AudioFeed | null) => {
  feed = next;
};

/** Cuánto de una banda se oye de verdad: 0 con -65 dB o menos (silencio), 1 desde -55 dB. */
export const audible = (db: number) => Math.min(1, Math.max(0, (db + 65) / 10));

/** Sensibilidad 0–100 → a partir de cuántos dB se considera sonido. */
export const gateDb = (sensitivity: number) => -30 - sensitivity * 0.5;

export interface BandState {
  lo: number;
  hi: number;
  level: number;
}

export const SILENT_BAND: BandState = { lo: 0, hi: -120, level: 0 };

const DRIFT_DB_PER_S = 3;
// Con un sonido parejo hi y lo se juntan: sin un mínimo, el ruido de fondo
// llegaría al máximo.
const MIN_SPAN_DB = 12;
const RELEASE_MS = 140;

/** Pasa dB a 0–1 entre lo más bajo y lo más alto que viene sonando: así late
 *  igual con música fuerte o suave y con cualquier micrófono. Sube de golpe y
 *  baja suave. */
export function followBand(state: BandState, db: number, gate: number, dtMs: number): BandState {
  const drift = (dtMs / 1000) * DRIFT_DB_PER_S;
  const hi = Math.max(db, state.hi - drift);
  const lo = Math.min(Math.max(db, gate), state.lo + drift);
  const span = Math.max(hi - lo, MIN_SPAN_DB);
  const target = db <= gate ? 0 : Math.max(0, 1 - (hi - db) / span);
  return { lo, hi, level: Math.max(target, state.level * Math.exp(-dtMs / RELEASE_MS)) };
}

export interface HitState {
  /** Lo más alto que sonó hace poco (dB), bajando de a poco. */
  peak: number;
  /** `peak` en los dos instantes anteriores. */
  before: [number, number];
  lastHit: number;
  /** 1 en el golpe; se apaga rápido. */
  punch: number;
  /** Golpes contados; `count` llega a `target` en un instante. */
  target: number;
  count: number;
}

export const NO_HITS: HitState = { peak: -120, before: [-120, -120], lastHit: -Infinity, punch: 0, target: 0, count: 0 };

/** Cómo van los golpes de algo: lo mínimo entre dos (ms), cuánto dura el
 *  fogonazo y cuánto baja por segundo lo más alto que sonó. */
interface HitTiming {
  gapMs: number;
  fadeMs: number;
  dropDbPerS: number;
  /** Cuánto tiene que sobresalir de lo que venía sonando (dB). */
  riseDb: number;
}

/** Las sílabas del que canta: entre una y otra la voz baja un poco, y lo
 *  más alto que sonó la sigue rápido para notar la siguiente. */
const SYLLABLES: HitTiming = { gapMs: 90, fadeMs: 150, dropDbPerS: 120, riseDb: 3 };
const COUNT_EASE_MS = 50;

/** Un golpe más (o ninguno): 1 en el golpe que se apaga en `fadeMs`; sin
 *  sonido, a oscuras al instante. El contador llega al golpe en un instante. */
function countHit(state: HitState, hit: boolean, silent: boolean, now: number, dtMs: number, fadeMs: number): HitState {
  const target = state.target + (hit ? 1 : 0);
  return {
    ...state,
    lastHit: hit ? now : state.lastHit,
    punch: silent ? 0 : hit ? 1 : state.punch * Math.exp(-dtMs / fadeMs),
    target,
    count: state.count + (target - state.count) * (1 - Math.exp(-dtMs / COUNT_EASE_MS)),
  };
}

/**
 * Los golpes de algo que suena (las sílabas de la voz): lo que sobresale de
 * golpe por encima de lo que venía sonando, no lo que se sostiene.
 */
export function followHits(state: HitState, db: number, gate: number, now: number, dtMs: number, timing = SYLLABLES): HitState {
  const rise = db - Math.max(gate, Math.min(...state.before));
  const hit = db > gate && rise >= timing.riseDb && now - state.lastHit >= timing.gapMs;
  const peak = Math.max(db, state.peak - (timing.dropDbPerS * dtMs) / 1000);
  return { ...countHit(state, hit, db <= gate, now, dtMs, timing.fadeMs), peak, before: [state.before[1], peak] };
}

/** Lo que oye el bombo (Hz): sin el retumbe de abajo ni la caja o la voz de arriba. */
export const KICK_HZ: [number, number] = [35, 130];
/** Lo que se mide cada vez (ms) y contra qué de antes (ms): lo más bajo que
 *  sonó entre 15 y 60 ms atrás, sin el golpe que está entrando. */
const KICK_WINDOW_MS = 25;
const KICK_FLOOR_MS: [number, number] = [15, 60];
const KICK_STEP_MS = 2.5;
/** Cuánto tiene que subir de golpe (dB), lo mínimo entre dos (ms; un redoble
 *  de reggaetón entra) y cuánto dura el fogonazo. */
const KICK_RISE_DB = 3;
const KICK_GAP_MS = 90;
const KICK_FADE_MS = 90;
/** Lo más alto que sonó baja 30 dB por segundo, y un bombo nuevo lo pasa por 1,5 dB. */
const KICK_HOLD_DROP_DB_PER_S = 30;
const KICK_OVER_HELD_DB = 1.5;
/** Un bombo suena entre 2 y 23 dB más que los medios (160–2000 Hz); lo que se
 *  cuela de un corito o un acorde, entre 8 y 30 dB menos. */
const KICK_UNDER_MIDS_DB = 6;
/** De la energía de la onda a la escala de bandDb: lo mismo medido en el
 *  espectro (ventana Blackman) da 8,2 dB menos. */
const WAVE_TO_BAND_DB = -8.2;

export interface Kick {
  /** Cuánto suenan los graves ahora (dB, en la escala de bandDb). */
  db: number;
  /** Cuánto subieron de golpe (dB). */
  rise: number;
}

/**
 * Los graves de ahora contra los de hace un momento, sobre la onda ya
 * filtrada (KICK_HZ) y no sobre el espectro: el espectro mira 43 ms con una
 * ventana que casi no ve lo último, así que el bombo se notaba unos 10 ms
 * tarde. Así se ve apenas entra.
 */
export function kickRise(samples: Float32Array, rate: number): Kick {
  const n = samples.length;
  const span = Math.round((KICK_WINDOW_MS / 1000) * rate);
  const [nearest, farthest] = KICK_FLOOR_MS.map((ms) => Math.round((ms / 1000) * rate));
  const step = Math.max(1, Math.round((KICK_STEP_MS / 1000) * rate));
  const from = Math.max(0, n - farthest - span);
  const sums = new Float64Array(n - from + 1);
  for (let i = from; i < n; i++) sums[i - from + 1] = sums[i - from] + samples[i] * samples[i];
  const energy = (end: number) => (sums[end - from] - sums[end - from - span]) / span;
  let floor = Infinity;
  for (let back = nearest; back <= farthest && n - back - span >= from; back += step) floor = Math.min(floor, energy(n - back));
  const db = 10 * Math.log10(energy(n) + 1e-12) + WAVE_TO_BAND_DB;
  return { db, rise: db - (10 * Math.log10(floor + 1e-12) + WAVE_TO_BAND_DB) };
}

/**
 * Cada «pum»: lo que sube de golpe en los graves, no lo que suena parejo (el
 * bajo del reggaetón suena todo el rato y no debe dejar la luz prendida). Y
 * tiene que pasar a lo más alto que sonó hace poco, que va bajando: la cola
 * del bombo y el 808 se refuerzan y se cancelan (baten), y la vuelta de cada
 * bajón no es otro bombo. Con `midsDb` (los medios del último espectro), un
 * bombo de verdad suena casi tanto como ellos; una sílaba o un acorde de
 * 175–250 Hz que se cuela por el filtro, muy por debajo.
 */
export function followKick(state: HitState, kick: Kick, gate: number, now: number, dtMs: number, midsDb: number | null = null): HitState {
  const held = state.peak - (KICK_HOLD_DROP_DB_PER_S * dtMs) / 1000;
  const hit =
    kick.db > gate &&
    kick.rise >= KICK_RISE_DB &&
    kick.db >= held + KICK_OVER_HELD_DB &&
    (midsDb === null || kick.db >= midsDb - KICK_UNDER_MIDS_DB) &&
    now - state.lastHit >= KICK_GAP_MS;
  return { ...countHit(state, hit, kick.db <= gate, now, dtMs, KICK_FADE_MS), peak: Math.max(kick.db, held) };
}

/** Los golpes de la pista: el bombo y lo que separa lib/separation.ts. */
const TRACK_GAP_MS = 100;
const TRACK_FADE_MS = 90;
/**
 * La pista sigue lo que lleva el ritmo en cada parte (la voz nunca cuenta):
 * - Con batería, sus golpes.
 * - Sin batería (la intro, un corte: 3 s sin un bombo), las notas del
 *   instrumento que toque (un pitito, un piano, una guitarra), cada una, hasta
 *   un 70 % de brillo: así la entrada del beat se siente.
 * - Si tampoco hay notas (solo voz o acordes largos: 1,5 s sin ninguna),
 *   tranquila: un paso por tiempo (sin ritmo conocido, cada 1,2 s), hasta un
 *   35 %, que se apaga en medio segundo.
 * El primer bombo la devuelve a los golpes.
 */
const DRUMS_HOLD_MS = 3000;
const NOTES_PEAK = 0.7;
const NOTES_GAP_MS = 120;
const NOTES_FADE_MS = 200;
const NOTES_HOLD_MS = 1500;
const SOFT_PEAK = 0.35;
const SOFT_FADE_MS = 500;
const SOFT_IDLE_MS = 1200;

function bandDb(spectrum: Float32Array, hzPerBin: number, [from, to]: [number, number]): number {
  const first = Math.max(1, Math.round(from / hzPerBin));
  const last = Math.min(spectrum.length - 1, Math.round(to / hzPerBin));
  let power = 1e-12;
  for (let i = first; i <= last; i++) power += 10 ** (spectrum[i] / 10);
  return 10 * Math.log10(power);
}

/** Cuánto subió el sonido desde el instante anterior, sobre todo en graves. */
function onset(before: Record<Band, number>, now: Record<Band, number>, gate: number): number {
  const rise = (band: Band) => Math.max(0, Math.max(now[band], gate) - Math.max(before[band], gate));
  return rise("bass") + rise("mid") * 0.5;
}

/** Lo que llega de la entrada en cada vuelta. */
export interface Frames {
  /** Los graves (KICK_HZ), la onda: lo último que sonó (al menos 85 ms). */
  low: Float32Array;
  /** Cada ~20 ms, en dB por frecuencia: el espectro de siempre
   *  (SPECTRUM_SIZE) y los de lo del centro, (L+R)/2, y de los costados,
   *  (L−R)/2 (SEPARATION_SIZE). */
  spectrum?: { all: Float32Array; mid: Float32Array; side: Float32Array };
}

export interface Analysis {
  feed: AudioFeed;
  tracker: BeatTracker;
  tick: (now: number, frames: Frames) => void;
}

/** Lo que se oye, en limpio: los golpes de los graves y de la pista, la voz,
 *  el ritmo y cómo suena. Sin Web Audio: listen() le pasa lo que escucha. */
export function createAnalysis(rate: number, sensitivity: () => number, musicOnly: () => boolean): Analysis {
  const hzPerBin = rate / SPECTRUM_SIZE;
  const tracker = createBeatTracker();
  const intensity = createIntensityDetector();
  const separator = createSeparator(rate / SEPARATION_SIZE, SEPARATION_SIZE / 2);
  const bands: Record<Band, BandState> = { bass: SILENT_BAND, mid: SILENT_BAND, treble: SILENT_BAND };
  const amplitudes = new Float32Array(SPECTRUM_SIZE / 2);
  // Hasta 16 kHz: más arriba casi no hay música, solo ruido.
  const fluxBins = Math.min(SPECTRUM_SIZE / 2, Math.round(16000 / hzPerBin));
  const feed: AudioFeed = {
    levels: { ...SILENCE },
    hits: { ...SILENCE },
    loudness: { bass: 0, mid: 0, treble: 0 },
    beats: () => tracker.beats(performance.now()),
    bpm: () => tracker.bpm(),
    musicOnly,
    intensity: intensity.intensity,
  };
  let kick = NO_HITS;
  let track = NO_HITS;
  let syllables = NO_HITS;
  let voiceBand = SILENT_BAND;
  let singing = 0;
  let before: Record<Band, number> | null = null;
  let silent = true;
  let last: number | null = null;
  let lastSpectrum: number | null = null;
  /** El último bombo, y por qué tiempo iba el ritmo en la vuelta anterior. */
  let lastKick = -Infinity;
  let beatsBefore: number | null = null;
  /** La última nota de un instrumento que siguió la pista sin batería. */
  let lastNote = -Infinity;

  return {
    feed,
    tracker,
    tick(now, { low, spectrum }) {
      const dt = last === null ? 0 : now - last;
      last = now;
      const gate = gateDb(sensitivity());
      const graves = kickRise(low, rate);
      const kicks = kick.target;
      kick = followKick(kick, graves, gate, now, dt, before?.mid ?? null);
      const kicked = kick.target > kicks;
      let trackHit = kicked;
      let noteHit = false;

      if (spectrum) {
        const dtSpectrum = lastSpectrum === null ? 0 : now - lastSpectrum;
        lastSpectrum = now;
        const current = { bass: 0, mid: 0, treble: 0 };
        for (const band of BAND_NAMES) {
          current[band] = bandDb(spectrum.all, hzPerBin, BANDS[band]);
          bands[band] = followBand(bands[band], current[band], gate, dtSpectrum);
          feed.loudness![band] = bands[band].level * audible(current[band]);
        }
        if (before) tracker.push(now, onset(before, current, gate));
        silent = BAND_NAMES.every((band) => current[band] <= gate);
        intensity.push(spectralFlux(spectrum.all, amplitudes, fluxBins), silent);
        before = current;

        const heard = separator.push(spectrum.mid, spectrum.side, now, gate);
        trackHit ||= heard.trackHit;
        noteHit = heard.noteHit;
        singing = heard.voice;
        voiceBand = followBand(voiceBand, heard.voiceDb, gate, dtSpectrum);
        // Las sílabas, solo mientras canta: lo que queda de la pista no cuenta.
        syllables = followHits(syllables, singing > 0.5 ? heard.voiceDb : -120, gate, now, dtSpectrum);
      }

      if (kicked) lastKick = now;
      const drums = now - lastKick <= DRUMS_HOLD_MS;
      const beats = tracker.beats(now);
      let step: boolean;
      let peak = 1;
      let fade = TRACK_FADE_MS;
      if (drums) step = trackHit && now - track.lastHit >= TRACK_GAP_MS;
      else {
        const note = !silent && noteHit && now - track.lastHit >= NOTES_GAP_MS;
        if (note) lastNote = now;
        if (now - lastNote <= NOTES_HOLD_MS) {
          step = note;
          [peak, fade] = [NOTES_PEAK, NOTES_FADE_MS];
        } else {
          [peak, fade] = [SOFT_PEAK, SOFT_FADE_MS];
          if (silent) step = false;
          else if (beats !== null && beatsBefore !== null) step = Math.floor(beats) > Math.floor(beatsBefore);
          else step = now - track.lastHit >= SOFT_IDLE_MS;
        }
      }
      beatsBefore = beats;
      const tracks = track.target;
      track = countHit(track, step, silent && graves.db <= gate, now, dt, fade);
      feed.levels.bass = kick.punch;
      feed.levels.track = track.punch * peak;
      feed.levels.voice = singing * voiceBand.level;
      feed.hits!.bass = kick.count;
      feed.hits!.track = track.count;
      feed.hits!.voice = syllables.count;
      if (kicked || track.target > tracks) for (const listener of hitListeners) listener();
    },
  };
}

export interface Session {
  feed: AudioFeed;
  tracker: BeatTracker;
  stop: () => void;
}

export function listen(stream: MediaStream, sensitivity: () => number, musicOnly: () => boolean): Session {
  const context = new AudioContext();
  void context.resume();
  const source = context.createMediaStreamSource(stream);
  const analyser = (size: number) => {
    const node = context.createAnalyser();
    node.fftSize = size;
    node.smoothingTimeConstant = 0;
    return node;
  };

  const all = analyser(SPECTRUM_SIZE);
  source.connect(all);

  // Los graves, ya filtrados: se mide la onda.
  const low = analyser(context.sampleRate > 50000 ? 8192 : 4096);
  const filters = (
    [
      ["highpass", KICK_HZ[0]],
      ["lowpass", KICK_HZ[1]],
      ["lowpass", KICK_HZ[1]],
    ] as const
  ).map(([type, hz]) => {
    // En Web Audio la Q de estos dos es en dB: -3 dB es la de Butterworth (sin pico).
    const node = new BiquadFilterNode(context, { type, frequency: hz, Q: -3.01 });
    return node;
  });
  filters.reduce<AudioNode>((from, node) => from.connect(node), source).connect(low);

  // Lo del centro y lo de los costados. Un micrófono (mono) va igual a los
  // dos lados: los costados quedan en silencio.
  const stereo = new GainNode(context, { channelCount: 2, channelCountMode: "explicit", channelInterpretation: "speakers" });
  source.connect(stereo);
  const mid = analyser(SEPARATION_SIZE);
  stereo.connect(mid);
  const side = analyser(SEPARATION_SIZE);
  const split = context.createChannelSplitter(2);
  stereo.connect(split);
  split.connect(new GainNode(context, { gain: 0.5 }), 0).connect(side);
  split.connect(new GainNode(context, { gain: -0.5 }), 1).connect(side);

  const analysis = createAnalysis(context.sampleRate, sensitivity, musicOnly);
  const waveform = new Float32Array(low.fftSize);
  const frames: Frames = { low: waveform };
  const spectrum = {
    all: new Float32Array(all.frequencyBinCount),
    mid: new Float32Array(mid.frequencyBinCount),
    side: new Float32Array(side.frequencyBinCount),
  };
  let lastSpectrum = -Infinity;

  const timer = setInterval(() => {
    const now = performance.now();
    low.getFloatTimeDomainData(waveform);
    frames.spectrum = undefined;
    if (now - lastSpectrum >= SPECTRUM_MS) {
      all.getFloatFrequencyData(spectrum.all);
      mid.getFloatFrequencyData(spectrum.mid);
      side.getFloatFrequencyData(spectrum.side);
      frames.spectrum = spectrum;
      lastSpectrum = now;
    }
    analysis.tick(now, frames);
  }, TICK_MS);

  return {
    feed: analysis.feed,
    tracker: analysis.tracker,
    stop: () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      void context.close();
    },
  };
}

function explain(e: unknown): string {
  switch (e instanceof DOMException ? e.name : "") {
    case "NotAllowedError":
      return "Sin permiso para usar el micrófono. Actívalo en Windows: Configuración → Privacidad y seguridad → Micrófono → Permitir que las aplicaciones de escritorio accedan al micrófono.";
    case "NotFoundError":
    case "OverconstrainedError":
      return "No se encontró esa entrada de audio. Elige otra.";
    case "NotReadableError":
      return "Otro programa está usando esa entrada de audio, o se desconectó.";
    default:
      return `No se pudo escuchar: ${e instanceof Error ? e.message : String(e)}`;
  }
}

interface AudioSettings {
  deviceId: string;
  sensitivity: number;
  /** Ver AudioFeed.musicOnly. */
  musicOnly: boolean;
}

function loadSettings(): AudioSettings {
  return { deviceId: "", sensitivity: 60, musicOnly: false, ...readSetting<Partial<AudioSettings>>("audio") };
}

export interface AudioInput {
  listening: boolean;
  error: string | null;
  bpm: number | null;
  devices: { id: string; label: string }[];
  /** "" = la entrada predeterminada de Windows; PC_AUDIO = lo que suena en esta PC;
   *  appSource(exe) = lo que suena en un solo programa. */
  deviceId: string;
  sensitivity: number;
  musicOnly: boolean;
  setDeviceId: (id: string) => void;
  setSensitivity: (value: number) => void;
  setMusicOnly: (on: boolean) => void;
  start: () => Promise<void>;
  stop: () => void;
}

/** Escucha la música. Se monta una sola vez (AppShell), así sigue al cambiar
 *  de sección. `autoStart`: la ventana se reabrió sola y ya se escuchaba. */
export function useAudioInput(autoStart = false): AudioInput {
  const [settings, setSettings] = useState(loadSettings);
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [bpm, setBpm] = useState<number | null>(null);
  const [devices, setDevices] = useState<AudioInput["devices"]>([]);

  const settingsRef = useRef(settings);
  const changeSettings = useCallback((patch: Partial<AudioSettings>) => {
    settingsRef.current = { ...settingsRef.current, ...patch };
    setSettings(settingsRef.current);
    writeSetting("audio", settingsRef.current);
  }, []);

  const refreshDevices = useCallback(async () => {
    const found = (await navigator.mediaDevices?.enumerateDevices()) ?? [];
    setDevices(
      found
        // "default" y "communications" repiten a otra de la lista.
        .filter((d) => d.kind === "audioinput" && d.deviceId && !["default", "communications"].includes(d.deviceId))
        .map((d, i) => ({ id: d.deviceId, label: d.label || `Entrada ${i + 1}` })),
    );
  }, []);

  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media) return;
    const refresh = () => void refreshDevices();
    refresh();
    media.addEventListener("devicechange", refresh);
    return () => media.removeEventListener("devicechange", refresh);
  }, [refreshDevices]);

  const session = useRef<Session | null>(null);
  // Detener o volver a empezar mientras se espera el permiso invalida al
  // intento anterior.
  const attempt = useRef(0);

  const stop = useCallback(() => {
    attempt.current++;
    session.current?.stop();
    session.current = null;
    setAudioFeed(null);
    setListening(false);
    setBpm(null);
  }, []);
  useEffect(() => stop, [stop]);

  const start = useCallback(async () => {
    stop();
    const mine = attempt.current;
    setError(null);
    try {
      const { deviceId } = settingsRef.current;
      const lost = (message: string) => {
        if (mine !== attempt.current) return;
        stop();
        setError(message);
      };
      const pc =
        isPcSource(deviceId)
          ? await openPcAudio(() => {
              const app = appOf(deviceId);
              lost(
                app
                  ? `Se cerró ${appLabel(app)} o se cortó su sonido. Ábrelo y toca ▶ Escuchar otra vez.`
                  : "Se cortó el sonido de la PC (¿cambiaste de parlantes o audífonos?). Toca ▶ Escuchar otra vez.",
              );
            }, appOf(deviceId))
          : null;
      const stream =
        pc?.stream ??
        (await navigator.mediaDevices.getUserMedia({
          audio: {
            ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
            // Pensados para voz: con música borran el ritmo.
            echoCancellation: false,
            noiseSuppression: false,
            autoGainControl: false,
          },
        }));
      if (mine !== attempt.current) {
        stream.getTracks().forEach((t) => t.stop());
        pc?.stop();
        return;
      }
      stream.getAudioTracks()[0].addEventListener("ended", () =>
        lost("Se desconectó la entrada de audio. Los effects siguen con su propia velocidad."),
      );
      const heard = listen(
        stream,
        () => settingsRef.current.sensitivity,
        () => settingsRef.current.musicOnly,
      );
      session.current = pc
        ? {
            ...heard,
            stop: () => {
              heard.stop();
              pc.stop();
            },
          }
        : heard;
      setAudioFeed(session.current.feed);
      setListening(true);
      // Los nombres de las entradas solo se ven después del permiso.
      void refreshDevices();
    } catch (e) {
      if (mine === attempt.current) setError(explain(e));
    }
  }, [refreshDevices, stop]);

  useEffect(() => {
    if (autoStart) void start();
  }, [autoStart, start]);

  useEffect(() => {
    if (!listening) return;
    const timer = setInterval(() => {
      const current = session.current?.tracker.bpm() ?? null;
      setBpm(current === null ? null : Math.round(current));
    }, BPM_REFRESH_MS);
    return () => clearInterval(timer);
  }, [listening]);

  const setDeviceId = useCallback(
    (deviceId: string) => {
      changeSettings({ deviceId });
      if (session.current) void start();
    },
    [changeSettings, start],
  );
  const setSensitivity = useCallback((sensitivity: number) => changeSettings({ sensitivity }), [changeSettings]);
  const setMusicOnly = useCallback((musicOnly: boolean) => changeSettings({ musicOnly }), [changeSettings]);

  return { listening, error, bpm, devices, ...settings, setDeviceId, setSensitivity, setMusicOnly, start, stop };
}

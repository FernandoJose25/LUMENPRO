import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import App from "@/App";
import { audible, followBand, followKick, gateDb, NO_HITS, setAudioFeed, SILENT_BAND, type AudioFeed } from "@/lib/audioInput";
import { createBeatTracker } from "@/lib/beatTracker";
import { FixtureStoreProvider, useFixtureStore } from "@/lib/fixtureStore";
import type { Effect } from "@/types/effect";
import { djMix, hear, hitTimes, random, reggaeton, type Heard, type Mix, type MixOptions } from "./mix";

/** Alimenta el detector como lo haría el micrófono: cada ~20 ms, con
 *  temblor, ruido de fondo y golpes en los instantes dados. */
function play(tracker: ReturnType<typeof createBeatTracker>, hits: number[], fromMs: number, toMs: number, noise = 1) {
  const rand = random(7);
  let t = fromMs;
  while (t < toMs) {
    const next = t + 16 + rand() * 8;
    const hit = hits.some((h) => h >= t && h < next);
    tracker.push(next, rand() * noise + (hit ? 12 : 0));
    t = next;
  }
}

const everyBeat = (bpm: number, from: number, to: number) => {
  const period = 60000 / bpm;
  return Array.from({ length: Math.floor((to - from) / period) }, (_, i) => from + i * period);
};

/** Qué tan lejos está el reloj del golpe real, en fracción de golpe. */
function phaseError(beats: number) {
  return Math.abs(beats - Math.round(beats));
}

describe("Detector de ritmo", () => {
  it.each([75, 90, 100, 120, 128, 140])("reconoce %i BPM y cae en el golpe", (bpm) => {
    const tracker = createBeatTracker();
    const hits = everyBeat(bpm, 300, 20000);
    play(tracker, hits, 0, 20000);
    expect(Math.abs(tracker.bpm()! - bpm)).toBeLessThan(1.5);
    expect(phaseError(tracker.beats(hits[hits.length - 1])!)).toBeLessThan(0.12);
  });

  it("reguetón: el bombo y el contratiempo no lo confunden", () => {
    const tracker = createBeatTracker();
    const beat = 60000 / 94;
    const hits = everyBeat(94, 0, 20000).flatMap((t, i) => (i % 2 === 0 ? [t, t + beat * 0.75] : [t, t + beat * 0.5]));
    play(tracker, hits, 0, 20000);
    expect(Math.abs(tracker.bpm()! - 94)).toBeLessThan(2);
  });

  it("aguanta golpes que no se oyen", () => {
    const tracker = createBeatTracker();
    play(tracker, everyBeat(120, 0, 20000).filter((_, i) => i % 5 !== 3), 0, 20000);
    expect(Math.abs(tracker.bpm()! - 120)).toBeLessThan(1.5);
  });

  it("con voz o ruido no inventa un ritmo", () => {
    const tracker = createBeatTracker();
    const rand = random(3);
    play(tracker, Array.from({ length: 50 }, () => rand() * 20000), 0, 20000, 6);
    expect(tracker.bpm()).toBeNull();
    expect(tracker.beats(20000)).toBeNull();
  });

  it("cambia de canción y suelta el ritmo cuando la música para", () => {
    const tracker = createBeatTracker();
    play(tracker, everyBeat(100, 0, 15000), 0, 15000);
    expect(Math.abs(tracker.bpm()! - 100)).toBeLessThan(1.5);
    play(tracker, everyBeat(128, 15000, 35000), 15000, 35000);
    expect(Math.abs(tracker.bpm()! - 128)).toBeLessThan(1.5);
    play(tracker, [], 35000, 55000);
    expect(tracker.bpm()).toBeNull();
  });

  it("con el ritmo estable el reloj nunca retrocede ni da saltos", () => {
    const tracker = createBeatTracker();
    const hits = everyBeat(126, 0, 30000);
    play(tracker, hits, 0, 10000);
    let last = tracker.beats(10000)!;
    for (let t = 10000; t < 30000; t += 100) {
      play(tracker, hits, t, t + 100);
      const now = tracker.beats(t + 100)!;
      expect(now - last).toBeGreaterThan(0);
      expect(now - last).toBeLessThan(0.5);
      last = now;
    }
  });
});

describe("Nivel por banda", () => {
  const gate = gateDb(60);
  /** Música con bombo: entre `low` y `low + 20` dB. */
  function listen(low: number) {
    let state = SILENT_BAND;
    const levels: number[] = [];
    for (let i = 0; i < 400; i++) {
      state = followBand(state, i % 25 < 4 ? low + 20 : low, gate, 20);
      if (i > 200) levels.push(state.level);
    }
    return levels;
  }

  it("late igual con música fuerte que suave", () => {
    for (const low of [-50, -30]) {
      const levels = listen(low);
      expect(Math.max(...levels)).toBeGreaterThan(0.95);
      expect(Math.min(...levels)).toBeLessThan(0.15);
    }
  });

  it("por debajo del umbral es silencio, y el ruido parejo no llega al máximo", () => {
    expect(Math.max(...listen(-110))).toBe(0);
    let state = SILENT_BAND;
    const rand = random(1);
    for (let i = 0; i < 500; i++) state = followBand(state, -100 + rand() * 4, gate, 20);
    expect(state.level).toBe(0);
  });
});

describe("Graves, pista y voz", () => {
  /** Cada mezcla se escucha una sola vez: tarda unos segundos. */
  const heard = new Map<string, { mix: Mix; heard: Heard[] }>();
  function listen(name: "estéreo" | "mono" | "sin voz") {
    if (!heard.has(name)) {
      const mix = reggaeton(name === "mono" ? { mono: true } : name === "sin voz" ? { voice: false } : {});
      heard.set(name, { mix, heard: hear(mix) });
    }
    return heard.get(name)!;
  }
  const near = (times: number[], from: number, to: number) => times.some((t) => t >= from && t <= to);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  /** El análisis arranca con 85 ms de sonido, y la pista y la voz necesitan
   *  1 s de memoria para separarse. */
  const WARM_S = 1.5;

  it.each(["estéreo", "mono", "sin voz"] as const)(
    "graves (%s): cada bombo una vez y a tiempo, con el 808 que no para y aunque baten",
    (name) => {
      const { mix, heard } = listen(name);
      const hits = hitTimes(heard, "bass").filter((t) => t > 0.2);
      const kicks = mix.kicks.filter((k) => k > 0.2);
      for (const t of hits) expect(near(mix.kicks, t - 0.06, t), `golpe sin bombo en ${t}`).toBe(true);
      expect(hits).toHaveLength(kicks.length);
      // Desde que suena hasta que la luz se entera.
      expect(mean(kicks.map((k) => hits.find((t) => t >= k)! - k))).toBeLessThan(0.03);
    },
    60000,
  );

  it.each(["estéreo", "mono"] as const)("pista (%s): el bombo y la caja, y la voz no la engaña", (name) => {
    const { mix, heard } = listen(name);
    const drums = [...mix.kicks, ...mix.snares].filter((d) => d > WARM_S);
    const hits = hitTimes(heard, "track").filter((t) => t > WARM_S);
    expect(drums.filter((d) => near(hits, d, d + 0.08)).length).toBeGreaterThanOrEqual(0.9 * drums.length);
    const wrong = hits.filter((t) => !near(drums, t - 0.09, t));
    // Alguna sílaba suelta de las ~50 que se cantan.
    expect(wrong.length).toBeLessThanOrEqual(3);
  }, 60000);

  it("pista sin voz: solo los golpes", () => {
    const { mix, heard } = listen("sin voz");
    const drums = [...mix.kicks, ...mix.snares];
    const hits = hitTimes(heard, "track").filter((t) => t > WARM_S);
    expect(hits.filter((t) => !near(drums, t - 0.09, t)).length).toBeLessThanOrEqual(1);
  }, 60000);

  it.each(["estéreo", "mono"] as const)("voz (%s): prende cuando cantan, con cada sílaba, y no con la pista sola", (name) => {
    const { mix, heard } = listen(name);
    const singing = heard.filter((h) => mix.syllables.some((s) => h.t >= s.at + 0.04 && h.t <= s.at + s.length - 0.02));
    const quiet = heard.filter((h) => h.t > WARM_S && mix.syllables.every((s) => h.t < s.at - 0.5 || h.t > s.at + s.length + 0.5));
    expect(mean(singing.map((h) => h.levels.voice))).toBeGreaterThan(0.7);
    expect(mean(quiet.map((h) => h.levels.voice))).toBeLessThan(0.03);
    const syllables = hitTimes(heard, "voice");
    expect(mix.syllables.filter((s) => near(syllables, s.at, s.at + 0.12)).length).toBeGreaterThanOrEqual(0.75 * mix.syllables.length);
  }, 60000);

  it("sin nadie cantando, la voz queda apagada", () => {
    const { heard } = listen("sin voz");
    expect(Math.max(...heard.map((h) => h.levels.voice))).toBeLessThan(0.05);
    expect(hitTimes(heard, "voice")).toHaveLength(0);
  }, 60000);

  /** Cómo le va a la voz y a la pista con una mezcla. */
  function judge(mix: Mix, silentTrack: (t: number) => boolean = () => false) {
    const heard = hear(mix);
    const singing = heard.filter((h) => mix.syllables.some((s) => h.t >= s.at + 0.04 && h.t <= s.at + s.length - 0.02));
    const syllables = hitTimes(heard, "voice");
    const drums = [...mix.kicks, ...mix.snares].filter((d) => d > WARM_S && !silentTrack(d));
    const hits = hitTimes(heard, "track").filter((t) => t > WARM_S);
    // Sin batería la pista da pasos suaves al ritmo: un golpe de más es un fogonazo.
    const flash = (t: number) => (heard.find((h) => h.t >= t)?.levels.track ?? 0) > SOFT_MAX;
    return {
      voice: mean(singing.map((h) => h.levels.voice)),
      syllables: mix.syllables.filter((s) => near(syllables, s.at, s.at + 0.12)).length / mix.syllables.length,
      drums: drums.length > 0 ? drums.filter((d) => near(hits, d, d + 0.08)).length / drums.length : 1,
      wrong: hits.filter((t) => !near(drums, t - 0.09, t) && flash(t)).length,
    };
  }
  /** Lo más que brilla la pista sin batería: tranquila, o siguiendo las notas de un instrumento. */
  const SOFT_MAX = 0.36;
  const NOTES_MAX = 0.71;
  const ALL_TRACK: MixOptions["without"] = ["kick", "snare", "hats", "chords", "bass"];
  const RAP = { rap: true, f0s: [110, 125, 140, 155, 170] };

  it.each([
    ["canta sola, sin pista", { without: ALL_TRACK }],
    ["la pista se corta y sigue cantando", { tacet: [[5, 9]] }],
    ["voz grave", { singer: { f0s: [85, 95, 110, 120] } }],
    ["voz aguda", { singer: { f0s: [500, 600, 700, 800, 900] } }],
    ["autotune y estribillo", { singer: { tuned: true, hook: true } }],
    ["reggaetón antiguo: rap con coro", { singer: { ...RAP, coro: true } }],
    ["reggaetón antiguo: rap con eco", { singer: { ...RAP, echo: true } }],
  ] as [string, MixOptions][])("%s: la voz sigue al que canta y la pista no la confunde con golpes", (_, options) => {
    const tacet = options.tacet ?? [];
    const alone = options.without === ALL_TRACK;
    const result = judge(reggaeton(options), (t) => alone || tacet.some(([from, to]) => t >= from && t <= to));
    expect(result.voice).toBeGreaterThan(0.75);
    expect(result.syllables).toBeGreaterThanOrEqual(0.75);
    expect(result.drums).toBeGreaterThanOrEqual(0.9);
    expect(result.wrong).toBeLessThanOrEqual(6);
  }, 60000);

  /** Las notas del sinte de la intro (mix.ts: una por corchea). */
  const melodyNotes = (from: number, to: number, bpm = 95) =>
    Array.from({ length: 64 }, (_, i) => (i * 60) / bpm / 2).filter((t) => t > from && t < to);

  it("intro con un instrumento solo (un pitito, un piano): la pista marca cada nota, sin fogonazos; con el beat, la batería", () => {
    const intro = 6;
    const mix = reggaeton({ seconds: 14, intro, melody: true, voice: false });
    const heard = hear(mix);
    const steps = hitTimes(heard, "track").filter((t) => t > 1.5 && t < intro);
    const notes = melodyNotes(1.5, intro - 0.1);
    expect(notes.filter((n) => near(steps, n, n + 0.12)).length).toBeGreaterThanOrEqual(0.9 * notes.length);
    expect(steps.filter((t) => !near(notes, t - 0.12, t))).toEqual([]);
    // Brilla menos que la batería: la entrada del beat se siente.
    expect(Math.max(...heard.filter((h) => h.t > 1.5 && h.t < intro).map((h) => h.levels.track))).toBeLessThanOrEqual(NOTES_MAX);
    expect(hitTimes(heard, "bass").filter((t) => t < intro)).toEqual([]);
    // Entra el beat: cada bombo y cada caja, con todo; la melodía ya no.
    const drums = [...mix.kicks, ...mix.snares].filter((d) => d > intro);
    const hits = hitTimes(heard, "track").filter((t) => t > intro);
    expect(drums.filter((d) => near(hits, d, d + 0.08)).length).toBeGreaterThanOrEqual(0.9 * drums.length);
    expect(hits.filter((t) => !near(drums, t - 0.09, t)).length).toBeLessThanOrEqual(6);
    const firstKick = mix.kicks.find((k) => k > intro)!;
    expect(Math.max(...heard.filter((h) => h.t >= firstKick && h.t <= firstKick + 0.06).map((h) => h.levels.track))).toBeGreaterThan(0.9);
  }, 60000);

  it("intro con corito sobre el instrumento: la pista no salta con las sílabas y Graves espera al bombo", () => {
    const intro = 6;
    const mix = reggaeton({ seconds: 14, intro, melody: true, phrases: [[1.5, 5], [7.5, 12]], singer: { coro: true } });
    const heard = hear(mix);
    expect(Math.max(...heard.filter((h) => h.t > 1.5 && h.t < intro).map((h) => h.levels.track))).toBeLessThanOrEqual(NOTES_MAX);
    const steps = hitTimes(heard, "track").filter((t) => t > 1.5 && t < intro);
    for (let i = 1; i < steps.length; i++) expect(steps[i] - steps[i - 1]).toBeGreaterThanOrEqual(0.12);
    expect(hitTimes(heard, "bass").filter((t) => t < intro)).toEqual([]);
    const drums = [...mix.kicks, ...mix.snares].filter((d) => d > intro);
    const hits = hitTimes(heard, "track").filter((t) => t > intro);
    expect(drums.filter((d) => near(hits, d, d + 0.08)).length).toBeGreaterThanOrEqual(0.9 * drums.length);
  }, 60000);
  it("una melodía de sinte no es voz: en cuanto se repite, LUMEN la aprende", () => {
    const heard = hear(reggaeton({ seconds: 30, melody: true, voice: false }));
    const late = heard.filter((h) => h.t > 15).map((h) => h.levels.voice);
    expect(mean(late)).toBeLessThan(0.1);
  }, 60000);

  it("el DJ pasa a otra canción con otro tempo y la voz y la pista siguen", () => {
    const first = reggaeton({ singer: RAP, phrases: [[3, 7.5]] });
    const second = reggaeton({ bpm: 100, seconds: 12, singer: RAP, phrases: [[2, 6], [7, 10]] });
    const result = judge(djMix(first, second, 8));
    expect(result.voice).toBeGreaterThan(0.75);
    expect(result.syllables).toBeGreaterThanOrEqual(0.75);
    expect(result.drums).toBeGreaterThanOrEqual(0.9);
    // Lo que entra de la otra canción mientras se mezclan cuenta como golpe.
    expect(result.wrong).toBeLessThanOrEqual(10);
  }, 60000);

  it("sin sonido se apaga al instante", () => {
    const gate = gateDb(60);
    let state = followKick(NO_HITS, { db: -20, rise: 10 }, gate, 0, 10);
    expect(state.punch).toBe(1);
    state = followKick(state, { db: -120, rise: 0 }, gate, 10, 10);
    expect(state.punch).toBe(0);
  });
});

describe("Effects que siguen la música", () => {
  type Store = ReturnType<typeof useFixtureStore>;
  let store: Store;
  function Engine() {
    store = useFixtureStore();
      return null;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    render(
      <FixtureStoreProvider>
        <Engine />
      </FixtureStoreProvider>,
    );
  });
  afterEach(() => {
    setAudioFeed(null);
    vi.useRealTimers();
  });

  const feed = (levels: Partial<AudioFeed["levels"]>, beats: number | null): AudioFeed => ({
    levels: { bass: 0, track: 0, voice: 0, ...levels },
    beats: () => beats,
    bpm: () => null,
  });

  function run(patch: Partial<Effect>) {
    let id = "";
    let groupId = "";
    act(() => void (groupId = store.addGroup("PAR").id));
    act(() => store.setInstanceGroup(store.instances[2].id, groupId));
    act(() => void (id = store.addEffect("fx").id));
    act(() => store.updateEffect(id, { groupId, channelType: "DIMMER", ...patch }));
    act(() => store.startEffect(id));
  }
  const dimmer = () => {
    act(() => vi.advanceTimersByTime(40));
    return Object.values(store.liveValues[store.instances[2].id])[0];
  };

  it("graves: del mínimo al máximo según cuánto suena", () => {
    run({ source: "bass", min: 50, max: 250 });
    setAudioFeed(feed({ bass: 0 }, null));
    expect(dimmer()).toBe(50);
    setAudioFeed(feed({ bass: 0.5 }, null));
    expect(dimmer()).toBe(150);
    setAudioFeed(feed({ bass: 1 }, null));
    expect(dimmer()).toBe(250);
  });

  it.each(["track", "voice"] as const)("%s: sigue a lo suyo y no a lo de los otros", (source) => {
    run({ source, min: 0, max: 200 });
    setAudioFeed(feed({ bass: 1, track: source === "voice" ? 1 : 0, voice: source === "track" ? 1 : 0 }, null));
    expect(dimmer()).toBe(0);
    setAudioFeed(feed({ [source]: 0.5 }, null));
    expect(dimmer()).toBe(100);
  });

  it("solo con música: sin ritmo reconocido, los graves no prenden nada", () => {
    run({ source: "bass", min: 0, max: 250 });
    setAudioFeed({ ...feed({ bass: 1 }, null), musicOnly: () => true });
    expect(dimmer()).toBe(0);
    setAudioFeed({ ...feed({ bass: 1 }, 3), musicOnly: () => true });
    expect(dimmer()).toBe(250);
  });

  it("sin escuchar, los graves se quedan en su mínimo", () => {
    run({ source: "bass", min: 0, max: 250 });
    setAudioFeed(null);
    expect(dimmer()).toBe(0);
  });

  it("ritmo: la onda avanza con los golpes y no con el reloj", () => {
    run({ source: "beat", waveform: "sawtooth", min: 0, max: 200, beatsPerCycle: 4 });
    setAudioFeed(feed({}, 8));
    expect(dimmer()).toBe(0);
    act(() => vi.advanceTimersByTime(5000));
    expect(dimmer()).toBe(0);
    setAudioFeed(feed({}, 11));
    expect(dimmer()).toBe(150);
  });

  it("golpe: arriba en el golpe y baja hasta el siguiente", () => {
    run({ source: "beat", waveform: "pulse", min: 0, max: 200 });
    setAudioFeed(feed({}, 4));
    expect(dimmer()).toBe(200);
    setAudioFeed(feed({}, 4.5));
    expect(dimmer()).toBe(50);
  });

  it.each([
    ["sin escuchar", null],
    ["sin ritmo reconocido", feed({}, null)],
  ])("%s sigue con su velocidad propia", (_, audio) => {
    run({ source: "beat", waveform: "sawtooth", speedCpm: 60, min: 0, max: 100 });
    setAudioFeed(audio);
    const first = dimmer();
    act(() => vi.advanceTimersByTime(400));
    expect(dimmer()).toBeGreaterThan(first);
  });

  it("un show guardado antes de la música abre con tiempo fijo", () => {
    act(() =>
      store.importShow(
        JSON.stringify({
          definitions: [],
          instances: [],
          effects: [{ id: "e", name: "viejo", groupId: null, channelType: "DIMMER", waveform: "sine", speedCpm: 20, min: 0, max: 255, phaseOffsetDeg: 0 }],
        }),
      ),
    );
    expect(store.effects[0]).toMatchObject({ source: "clock", beatsPerCycle: 1 });
  });
});

describe("Pantalla Audio Reactive", () => {
  it("sin permiso explica dónde darlo y no queda escuchando", async () => {
    localStorage.clear();
    const media = new EventTarget() as unknown as MediaDevices;
    Object.assign(media, {
      enumerateDevices: async () => [],
      getUserMedia: async () => {
        throw new DOMException("no", "NotAllowedError");
      },
    });
    vi.stubGlobal("navigator", Object.assign(Object.create(navigator), { mediaDevices: media }));
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Audio Reactive" }));
    fireEvent.click(screen.getByRole("button", { name: "▶ Escuchar" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Privacidad y seguridad → Micrófono");
    expect(screen.getByRole("button", { name: "▶ Escuchar" })).toBeInTheDocument();
    vi.unstubAllGlobals();
  });
});

describe("Pista de Música", () => {
  it("en silencio o en pausa no dibuja nada, aunque levels se ajuste al ruido", () => {
    expect(audible(-120)).toBe(0);
    expect(audible(-65)).toBe(0);
    expect(audible(-60)).toBeCloseTo(0.5);
    expect(audible(-20)).toBe(1);
  });
});

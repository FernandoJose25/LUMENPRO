import { Button } from "@/components/ui/Button";
import { Fader } from "@/components/ui/Fader";
import type { EngineMessage, Playback } from "@/types/engine";

/** Lo que toca todo el show a la vez: intensidad, velocidad y estrobo. */
export function StageMaster({
  playback,
  send,
}: {
  playback: Pick<Playback, "master" | "speed" | "strobeActive">;
  send: (message: EngineMessage) => void;
}) {
  const { master, speed, strobeActive } = playback;
  return (
    <section aria-label="Todo el show" className="flex shrink-0 flex-col gap-2 rounded-panel border border-border bg-panel p-3">
      <span className="text-xs font-medium tracking-wide text-text-secondary">TODO EL SHOW</span>
      <Fader label="Intensidad" value={master} max={100} onChange={(value) => send({ type: "master", value })} />
      {/* Apura o frena los effects y chases; lo que sigue la música va con ella. */}
      <div className="flex items-center gap-1">
        <div className="min-w-0 flex-1">
          <Fader label="Velocidad" value={speed} min={25} max={400} step={5} unit="%" onChange={(value) => send({ type: "speed", value })} />
        </div>
        <Button size="sm" variant="ghost" title="Velocidad normal" disabled={speed === 100} onClick={() => send({ type: "speed", value: 100 })}>
          1×
        </Button>
      </div>
      <Button
        variant={strobeActive ? "danger" : "secondary"}
        aria-pressed={strobeActive}
        title="Todas las luces destellan hasta que lo vuelves a tocar"
        onClick={() => send({ type: "strobe", on: !strobeActive })}
      >
        Estrobo
      </Button>
    </section>
  );
}

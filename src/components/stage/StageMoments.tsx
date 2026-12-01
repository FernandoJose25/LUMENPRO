import { useEffect, useState } from "react";
import { Button } from "@/components/ui/Button";
import { askConfirm } from "@/lib/dialogs";
import { useFixtureStore } from "@/lib/fixtureStore";
import type { EngineMessage, Playback } from "@/types/engine";
import { AutopilotControls } from "./AutopilotControls";

function clock(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * Los momentos del evento: "Siguiente" para no tener que buscar, uno por
 * botón y el piloto automático. AvPág/RePág también avanzan y retroceden,
 * que es lo que envía un pasador de diapositivas inalámbrico.
 */
export function StageMoments({
  playback,
  send,
  previewing,
}: {
  playback: Pick<Playback, "activeMomentId" | "momentRun" | "autopilotOn" | "intensity">;
  send: (message: EngineMessage) => void;
  previewing: boolean;
}) {
  const { moments } = useFixtureStore();
  const step = (direction: -1 | 1) => send({ type: "stepMoment", direction });

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || (e.key !== "PageDown" && e.key !== "PageUp")) return;
      e.preventDefault();
      send({ type: "stepMoment", direction: e.key === "PageDown" ? 1 : -1 });
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [send]);

  if (moments.length === 0) return null;

  const activeIndex = moments.findIndex((m) => m.id === playback.activeMomentId);
  const next = moments[activeIndex + 1];

  return (
    <section aria-label="Momentos" className="flex shrink-0 flex-col gap-2 rounded-panel border border-border bg-panel p-2">
      <div className="flex flex-wrap items-center gap-2">
        <Button aria-label="◀ Anterior" title="Momento anterior (RePág)" disabled={activeIndex <= 0} onClick={() => step(-1)}>
          ◀
        </Button>
        <Button variant="primary" className="min-w-52" title="AvPág también pasa al siguiente" disabled={!next} onClick={() => step(1)}>
          {next ? `Siguiente: ${next.name} ▶` : "Fin del evento"}
        </Button>
        <Button
          aria-label="■ Detener"
          title="Detiene los efectos y el paso solo al siguiente; las luces quedan como están"
          disabled={!playback.momentRun}
          onClick={() => send({ type: "stopMoment" })}
        >
          ■
        </Button>
        <div aria-hidden className="mx-1 h-6 w-px bg-border" />
        {moments.map((m) => {
          const active = m.id === playback.activeMomentId;
          return (
            <Button
              key={m.id}
              selected={active}
              className={active ? "bg-accent/15 text-accent" : undefined}
              onClick={() => send({ type: "startMoment", id: m.id })}
            >
              {m.name}
            </Button>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border pt-2">
        <MomentStatus playback={playback} previewing={previewing} />
        <AutopilotControls
          on={playback.autopilotOn}
          intensity={playback.intensity}
          onToggle={(on) => send({ type: "autopilot", on })}
        />
      </div>
    </section>
  );
}

function MomentStatus({
  playback: { activeMomentId, momentRun },
  previewing,
}: {
  playback: Pick<Playback, "activeMomentId" | "momentRun">;
  previewing: boolean;
}) {
  const { moments, saveToMoment } = useFixtureStore();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!momentRun) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [momentRun]);

  const index = moments.findIndex((m) => m.id === activeMomentId);
  const moment = moments[index];
  if (!moment) return <p className="text-[11px] text-text-secondary">Ningún momento lanzado todavía.</p>;
  if (!momentRun) {
    return <p className="text-[11px] text-text-secondary">{moment.name}: detenido. Tócalo para retomarlo.</p>;
  }

  const elapsed = now - momentRun.startedAt;
  const next = moments[index + 1];
  return (
    <>
      <p className="font-mono text-[11px] text-text-secondary">
        {moment.name} · {clock(elapsed)}
        {next && moment.durationSec !== null ? ` · pasa a ${next.name} en ${clock(moment.durationSec * 1000 - elapsed)}` : null}
      </p>
      {/* Guarda las luces de verdad: en la vista previa no tiene sentido. */}
      {previewing ? null : (
        <Button
          size="sm"
          variant="ghost"
          title="Lo que cambiaste en vivo (colores, dimmer, posición) queda en el momento"
          onClick={() =>
            askConfirm(
              `¿Guardar cómo están las luces ahora en «${moment.name}»? La próxima vez que lo lances se verá así. Sus efectos siguen igual.`,
              "Guardar",
              () => saveToMoment(moment.id),
            )
          }
        >
          Guardar cambios en «{moment.name}»
        </Button>
      )}
    </>
  );
}

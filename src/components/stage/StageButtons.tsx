import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { PadBoard } from "@/components/pads/PadBoard";
import { useFixtureStore } from "@/lib/fixtureStore";
import { cn } from "@/lib/utils";
import { Specials } from "./Specials";

/** Los botones que armó el usuario, los efectos especiales y lo que se dispara a mano. */
export function StageButtons() {
  return (
    <div className="flex flex-col gap-3">
      <MyPads />
      <Specials />
      <Scenes />
      <Chases />
    </div>
  );
}

function MyPads() {
  const { livePads, setLivePads } = useFixtureStore();
  const [editing, setEditing] = useState(false);
  return (
    <section aria-label="Mis botones" className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium tracking-wide text-text-secondary">MIS BOTONES</span>
        <Button size="sm" variant={editing ? "primary" : "ghost"} onClick={() => setEditing(!editing)}>
          {editing ? "Listo" : "Editar"}
        </Button>
      </div>
      {livePads.length > 0 || editing ? (
        <PadBoard pads={livePads} editing={editing} onChange={setLivePads} />
      ) : (
        <p className="text-[11px] text-text-secondary">Los que más uses, grandes. Toca “Editar” para armarlos.</p>
      )}
    </section>
  );
}

function Scenes() {
  const { scenes, activeSceneId, recallScene } = useFixtureStore();
  if (scenes.length === 0) return null;
  return (
    <section aria-label="Escenas" className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-xs font-medium tracking-wide text-text-secondary">ESCENAS</span>
      <div className="flex flex-wrap gap-1.5">
        {scenes.map((scene) => (
          <Button
            key={scene.id}
            size="sm"
            selected={scene.id === activeSceneId}
            className={cn(scene.id === activeSceneId && "bg-accent/15 text-accent")}
            onClick={() => recallScene(scene.id)}
          >
            {scene.name}
          </Button>
        ))}
      </div>
    </section>
  );
}

/** Un toque lo reproduce; otro, mientras suena, lo detiene. */
function Chases() {
  const { chases, chase: playing, playChase, stopChase } = useFixtureStore();
  if (chases.length === 0) return null;
  return (
    <section aria-label="Chases" className="flex flex-col gap-2 border-t border-border pt-3">
      <span className="text-xs font-medium tracking-wide text-text-secondary">CHASES</span>
      <div className="flex flex-wrap gap-1.5">
        {chases.map((c) => {
          const on = c.id === playing?.id;
          return (
            <Button
              key={c.id}
              size="sm"
              variant={on ? "danger" : "secondary"}
              aria-pressed={on}
              disabled={c.steps.length === 0}
              title={c.steps.length === 0 ? "Este chase no tiene steps todavía" : undefined}
              onClick={() => (on ? stopChase() : playChase(c.id))}
            >
              {on ? "■" : "▶"} {c.name}
            </Button>
          );
        })}
      </div>
      {playing ? (
        <span className="font-mono text-[11px] text-text-secondary">
          step {playing.stepIndex + 1}/{chases.find((c) => c.id === playing.id)?.steps.length ?? 0} · {playing.phase}{" "}
          {Math.round(playing.progress * 100)}%
        </span>
      ) : null}
    </section>
  );
}

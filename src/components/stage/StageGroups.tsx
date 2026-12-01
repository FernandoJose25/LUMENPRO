import { useMemo } from "react";
import { Fader } from "@/components/ui/Fader";
import { useFixtureStore } from "@/lib/fixtureStore";
import { ColorSwatches } from "@/components/fixtures/ColorSwatches";
import { PanTiltPad } from "@/components/fixtures/PanTiltPad";
import { PaletteChips } from "@/components/palettes/PalettesView";
import { CHANNEL_TYPE_LABELS, type ChannelType } from "@/types/fixture";

/** Cada grupo a mano: color, posición y un fader por canal. */
export function StageGroups() {
  const { groups } = useFixtureStore();
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[11px] text-text-secondary">
        Lo que cambies aquí dura hasta el próximo momento. Para que quede, usa “Guardar cambios en…” arriba; si un color no
        cambia, puede estar puesto el Color fijo.
      </p>
      {groups.length === 0 ? (
        <p className="text-xs text-text-secondary">No hay grupos todavía: créalos en Groups.</p>
      ) : (
        groups.map((g) => <GroupRow key={g.id} groupId={g.id} groupName={g.name} groupColor={g.color} />)
      )}
    </div>
  );
}

/** Un fader por tipo de canal del grupo. Muestra lo que tiene ahora la
 *  primera luz del grupo con ese canal: así no vuelve a 0 al salir y
 *  regresar, y se ve el valor de verdad (el blanco de Fotos tiene el verde y
 *  el azul a tope). */
function GroupRow({ groupId, groupName, groupColor }: { groupId: string; groupName: string; groupColor: string }) {
  const { instances, definitions, liveValues, setGroupChannelByType } = useFixtureStore();

  const members = instances.filter((i) => i.group === groupId);
  const channelTypes = useMemo(() => {
    const types = new Set<ChannelType>();
    for (const member of members) {
      const def = definitions.find((d) => d.id === member.definitionId);
      def?.channels.forEach((ch) => ch.type !== "FINE" && types.add(ch.type));
    }
    return Array.from(types);
  }, [members, definitions]);
  const valueOf = (type: ChannelType) => {
    for (const member of members) {
      const channel = definitions.find((d) => d.id === member.definitionId)?.channels.find((c) => c.type === type);
      if (channel) return liveValues[member.id]?.[channel.id] ?? channel.defaultValue;
    }
    return 0;
  };

  if (members.length === 0 || channelTypes.length === 0) return null;

  return (
    <section aria-label={`Grupo ${groupName}`} className="flex flex-col gap-2 border-t border-border pt-3">
      <div className="flex items-center gap-2 text-xs font-medium text-text-primary">
        <span className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: groupColor }} aria-hidden />
        {groupName}
        <span className="font-mono text-[10px] font-normal text-text-secondary">
          {members.length} luz{members.length === 1 ? "" : "es"}
        </span>
      </div>
      <ColorSwatches instances={members} />
      <PaletteChips instanceIds={members.map((m) => m.id)} />
      <PanTiltPad instances={members} />
      {channelTypes.map((type) => (
        <Fader
          key={type}
          label={CHANNEL_TYPE_LABELS[type]}
          value={valueOf(type)}
          min={0}
          max={255}
          onChange={(v) => setGroupChannelByType(groupId, type, v)}
        />
      ))}
    </section>
  );
}

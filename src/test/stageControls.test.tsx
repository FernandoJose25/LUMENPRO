import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, within, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { FixtureStoreProvider, useFixtureStore } from "@/lib/fixtureStore";
import { FixtureControl } from "@/components/fixtures/FixtureControl";
import { ScenesPanel } from "@/components/scenes/ScenesPanel";
import { GroupsView } from "@/components/groups/GroupsView";
import { EffectsView } from "@/components/effects/EffectsView";
import { ChasesView } from "@/components/chases/ChasesView";
import { StageView } from "@/components/stage/StageView";
import { BlackoutButton } from "@/components/layout/BlackoutButton";
import { willAnswer } from "./dialogs";

function Debug() {
  const { scenes, groups, instances, chases, effects, liveValues, runningEffectIds, blackoutActive } =
    useFixtureStore();
  return (
    <pre data-testid="debug">
      {JSON.stringify({
        scenes,
        groups,
        chases,
        effects,
        runningEffectIds,
        instances: instances.map((i) => ({ id: i.id, group: i.group })),
        liveValues,
        blackoutActive,
      })}
    </pre>
  );
}

/** El de la barra de arriba (en la app lo pone la Topbar). */
function Blackout() {
  const { blackoutActive, blackout, releaseBlackout } = useFixtureStore();
  return <BlackoutButton active={blackoutActive} onBlackout={blackout} onRelease={releaseBlackout} />;
}

function readDebug() {
  return JSON.parse(screen.getByTestId("debug").textContent!);
}

/** FixtureControl va primero en el árbol, así que el primer slider siempre
 *  es el suyo (los de Escenario vienen después). */
function firstFaderNumberInput() {
  const slider = screen.getAllByRole("slider")[0];
  return within(slider.parentElement!).getByRole("spinbutton");
}

async function saveSceneWithValue(user: ReturnType<typeof userEvent.setup>, value: number, name: string) {
  fireEvent.change(firstFaderNumberInput(), { target: { value: String(value) } });
  willAnswer(name);
  await user.click(screen.getByRole("button", { name: /\+ Guardar escena/i }));
}

async function createGroupWithFirstFixture(user: ReturnType<typeof userEvent.setup>, name: string) {
  willAnswer(name);
  await user.click(screen.getByRole("button", { name: /\+ Nuevo grupo/i }));
  const checkboxes = screen.getAllByRole("checkbox");
  await user.click(checkboxes[0]);
  return readDebug().groups[0].id as string;
}

async function createGroupWithoutMembers(user: ReturnType<typeof userEvent.setup>, name: string) {
  willAnswer(name);
  await user.click(screen.getByRole("button", { name: /\+ Nuevo grupo/i }));
  return readDebug().groups[readDebug().groups.length - 1].id as string;
}

async function createEffect(user: ReturnType<typeof userEvent.setup>, name: string) {
  willAnswer(name);
  await user.click(screen.getByRole("button", { name: /\+ Nuevo effect/i }));
}

const openTab = (user: ReturnType<typeof userEvent.setup>, name: string) => user.click(screen.getByRole("tab", { name }));

describe("Escenario: escenas, grupos a mano y blackout", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it("recuperar una escena desde Botones aplica los valores guardados (merge, no pisa el resto)", async () => {
    const user = userEvent.setup();
    render(
      <FixtureStoreProvider>
        <FixtureControl />
        <ScenesPanel />
        <StageView />
        <Debug />
      </FixtureStoreProvider>,
    );

    await saveSceneWithValue(user, 200, "Escena A");
    // Bajar el valor en vivo para confirmar que "recuperar" lo restaura,
    // no que ya estaba ahí por casualidad.
    fireEvent.change(firstFaderNumberInput(), { target: { value: "0" } });

    const instanceId = readDebug().scenes[0] ? Object.keys(readDebug().scenes[0].values)[0] : undefined;
    const channelId = instanceId ? Object.keys(readDebug().scenes[0].values[instanceId])[0] : undefined;
    expect(readDebug().liveValues[instanceId!]?.[channelId!]).toBe(0);

    // ScenesPanel también tiene un botón "Escena A": se busca en el de Escenario.
    await openTab(user, "Botones");
    await user.click(within(screen.getByRole("region", { name: "Escenas" })).getByRole("button", { name: "Escena A" }));

    expect(readDebug().liveValues[instanceId!][channelId!]).toBe(200);
  });

  it("mover el fader de un grupo en Grupos escribe en liveValues del miembro", async () => {
    const user = userEvent.setup();
    render(
      <FixtureStoreProvider>
        <GroupsView />
        <StageView />
        <Debug />
      </FixtureStoreProvider>,
    );

    const groupId = await createGroupWithFirstFixture(user, "Grupo Test");
    const memberId = readDebug().instances.find((i: { group?: string }) => i.group === groupId).id;

    await openTab(user, "Grupos");
    const slider = within(screen.getByRole("region", { name: "Grupo Grupo Test" })).getAllByRole("slider")[0];
    fireEvent.change(within(slider.parentElement!).getByRole("spinbutton"), { target: { value: "200" } });

    const finalLive = readDebug().liveValues[memberId] as Record<string, number>;
    expect(Object.values(finalLive)).toContain(200);
  });

  it("Blackout no pierde nada: valores y effects siguen ahí al volver a encender", async () => {
    const user = userEvent.setup();
    // Primero se arma el effect con la UI de edición; después se maneja desde
    // Escenario con el mismo store (rerender conserva el Provider).
    const { rerender } = render(
      <FixtureStoreProvider>
        <FixtureControl />
        <GroupsView />
        <EffectsView />
        <Debug />
      </FixtureStoreProvider>,
    );
    const groupId = await createGroupWithoutMembers(user, "Grupo Vacío");
    await createEffect(user, "Effect Test");
    await user.selectOptions(screen.getByLabelText("Grupo objetivo"), groupId);

    rerender(
      <FixtureStoreProvider>
        <FixtureControl />
        <StageView />
        <Blackout />
        <Debug />
      </FixtureStoreProvider>,
    );
    await user.click(within(screen.getByRole("region", { name: "Efectos" })).getByRole("button", { name: "Effect Test" }));
    expect(readDebug().runningEffectIds).toHaveLength(1);

    fireEvent.change(firstFaderNumberInput(), { target: { value: "180" } });
    const instanceId = readDebug().instances[0].id as string;
    const channelId = Object.keys(readDebug().liveValues[instanceId])[0];
    expect(readDebug().liveValues[instanceId][channelId]).toBe(180);

    await user.click(screen.getByRole("button", { name: "BLACKOUT" }));
    await user.click(screen.getByRole("button", { name: "CONFIRMAR" }));

    // Qué canales se apagan en la salida lo cubre dmxFrame.test.ts.
    expect(readDebug().blackoutActive).toBe(true);
    expect(readDebug().runningEffectIds).toHaveLength(1);
    expect(readDebug().liveValues[instanceId][channelId]).toBe(180);

    await user.click(screen.getByRole("button", { name: "VOLVER A ENCENDER" }));
    expect(readDebug().blackoutActive).toBe(false);
  });

  it("pedir una escena durante el Blackout lo quita", async () => {
    const user = userEvent.setup();
    render(
      <FixtureStoreProvider>
        <FixtureControl />
        <ScenesPanel />
        <StageView />
        <Blackout />
        <Debug />
      </FixtureStoreProvider>,
    );
    await saveSceneWithValue(user, 200, "Vals");
    await user.click(screen.getByRole("button", { name: "BLACKOUT" }));
    await user.click(screen.getByRole("button", { name: "CONFIRMAR" }));
    expect(readDebug().blackoutActive).toBe(true);

    await openTab(user, "Botones");
    await user.click(within(screen.getByRole("region", { name: "Escenas" })).getByRole("button", { name: "Vals" }));
    expect(readDebug().blackoutActive).toBe(false);
  });
});

describe("Escenario: chases", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("un toque reproduce el chase y otro lo detiene", async () => {
    const user = userEvent.setup();
    // El chase se arma en ChasesView (Escenario no crea nada) y después se
    // maneja desde Escenario con el mismo store.
    const { rerender } = render(
      <FixtureStoreProvider>
        <FixtureControl />
        <ScenesPanel />
        <ChasesView />
        <Debug />
      </FixtureStoreProvider>,
    );

    await saveSceneWithValue(user, 200, "Escena A");
    willAnswer("Chase Test");
    await user.click(screen.getByRole("button", { name: /\+ Nuevo chase/i }));
    await user.selectOptions(screen.getByRole("combobox"), "Escena A");
    await user.click(screen.getByRole("button", { name: /\+ Agregar step/i }));
    expect(readDebug().chases[0].steps).toHaveLength(1);

    rerender(
      <FixtureStoreProvider>
        <StageView />
        <Debug />
      </FixtureStoreProvider>,
    );

    await openTab(user, "Botones");
    const chases = within(screen.getByRole("region", { name: "Chases" }));
    await user.click(chases.getByRole("button", { name: "▶ Chase Test" }));
    expect(await screen.findByText(/step 1\/1/)).toBeInTheDocument();

    await user.click(chases.getByRole("button", { name: "■ Chase Test" }));
    expect(screen.queryByText(/step 1\/1/)).not.toBeInTheDocument();
  });
});

import { useState } from "react";
import { Navbar } from "./components/Navbar";
import { useMonsoonWorkspace } from "./hooks/useMonsoonWorkspace";
import { ForecastExplorerPage } from "./pages/ForecastExplorerPage";
import { ImpactExplorerPage } from "./pages/ImpactExplorerPage";
import { OverviewPage } from "./pages/OverviewPage";
import { ScenarioLabPage } from "./pages/ScenarioLabPage";
import { ValidationPage } from "./pages/ValidationPage";
import { PageId } from "./types/climate";
import { DEFAULT_CHANNELS } from "./utils/formatters";
import { DEFAULT_REGIONS } from "./utils/regions";

export function App() {
  const [activePage, setActivePage] = useState<PageId>("overview");
  const {
    state,
    activePreset,
    activeRollout,
    diffRollout,
    isStale,
    reloadWorkspace,
    runSimulation,
    setPresetId,
    setHorizon,
    setChannel,
    setScenario,
    setRegion,
    setDay,
  } = useMonsoonWorkspace();

  const channels = state.meta?.channels ?? DEFAULT_CHANNELS;
  const regions = state.meta?.regions ?? DEFAULT_REGIONS;
  const scenarios = state.meta?.scenarios ?? [
    {
      id: "normal_baseline" as const,
      name: "Normal Baseline",
      kind: "baseline" as const,
      region_id: null,
      summary: "Unperturbed rollout.",
      perturbation_spec: "perturbation = None",
    },
    {
      id: "warm_bay_of_bengal" as const,
      name: "Warm Bay of Bengal",
      kind: "perturbation" as const,
      region_id: "bay_of_bengal" as const,
      summary: "+3 K t2m and +15% tcwv over 8-20N, 82-94E.",
      perturbation_spec: "+3.0 K t2m, +15% tcwv",
    },
    {
      id: "arabian_sea_wind_reduction" as const,
      name: "Arabian Sea Wind Reduction",
      kind: "perturbation" as const,
      region_id: "arabian_sea" as const,
      summary: "-40% u10/v10 over 8-20N, 65-75E.",
      perturbation_spec: "-40% u10, -40% v10",
    },
    {
      id: "zero_perturbation" as const,
      name: "Zero Perturbation Verification",
      kind: "verification" as const,
      region_id: null,
      summary: "All-zero perturbation array.",
      perturbation_spec: "zeros(6, 32, 36)",
    },
  ];

  const activeChannelSpec = channels.find((c) => c.id === state.selectedChannel) ?? channels[0];

  return (
    <div className="app-shell">
      <Navbar
        activePage={activePage}
        onSelectPage={setActivePage}
        status={state.status}
        bootError={state.bootError}
        isSimulating={state.isSimulating}
      />

      <main className="main-content">
        {state.loadingBoot && (
          <div className="banner info">Connecting to MonsoonVerse FastAPI backend and loading metadata...</div>
        )}

        {state.bootError && (
          <div className="banner error" role="alert">
            <span>
              <strong>Backend Error:</strong> {state.bootError} (No mock forecasts will be substituted.)
            </span>
            <button type="button" className="btn-secondary" onClick={() => void reloadWorkspace()}>
              Retry Connection
            </button>
          </div>
        )}

        {state.presetError && (
          <div className="banner error" role="alert">
            <span>
              <strong>Preset Data Error:</strong> {state.presetError}
            </span>
          </div>
        )}

        {state.simError && (
          <div className="banner error" role="alert">
            <span>
              <strong>Simulation Error:</strong> {state.simError}
            </span>
          </div>
        )}

        {isStale && state.lastExecution && (
          <div className="banner stale" role="status">
            <span>
              Displayed results are from a previous run ({state.lastExecution.presetLabel},{" "}
              {state.lastExecution.steps}d, {state.lastExecution.scenarioName}). Click{" "}
              <strong>Run Simulation</strong> to recompute for current selections.
            </span>
            <button
              type="button"
              className="btn-secondary"
              disabled={state.isSimulating || !state.status?.ready}
              onClick={() => void runSimulation()}
            >
              Refresh Now
            </button>
          </div>
        )}

        {activePage === "overview" && (
          <OverviewPage
            status={state.status}
            meta={state.meta}
            presets={state.presets}
            activePreset={activePreset}
            selectedHorizon={state.selectedHorizon}
            selectedChannel={state.selectedChannel}
            selectedScenario={state.selectedScenario}
            selectedRegion={state.selectedRegion}
            selectedDay={state.selectedDay}
            channelSpec={activeChannelSpec}
            channels={channels}
            scenarios={scenarios}
            regions={regions}
            activeRollout={activeRollout}
            impacts={state.impacts}
            lastExecution={state.lastExecution}
            isSimulating={state.isSimulating}
            onSelectPreset={setPresetId}
            onSelectHorizon={setHorizon}
            onSelectChannel={setChannel}
            onSelectScenario={setScenario}
            onSelectRegion={setRegion}
            onRunSimulation={() => void runSimulation()}
          />
        )}

        {activePage === "explorer" && (
          <ForecastExplorerPage
            meta={state.meta}
            channels={channels}
            regions={regions}
            selectedChannel={state.selectedChannel}
            selectedRegion={state.selectedRegion}
            selectedDay={state.selectedDay}
            selectedHorizon={state.selectedHorizon}
            activeRollout={activeRollout}
            impacts={state.impacts}
            lastExecution={state.lastExecution}
            isSimulating={state.isSimulating}
            onSelectChannel={setChannel}
            onSelectRegion={setRegion}
            onSelectDay={setDay}
            onSelectHorizon={setHorizon}
            onRunSimulation={() => void runSimulation()}
          />
        )}

        {activePage === "scenarios" && (
          <ScenarioLabPage
            meta={state.meta}
            channels={channels}
            scenarios={scenarios}
            regions={regions}
            selectedChannel={state.selectedChannel}
            selectedScenario={state.selectedScenario}
            selectedDay={state.selectedDay}
            baselineRollout={state.baselineRollout}
            scenarioRollout={state.scenarioRollout}
            diffRollout={diffRollout}
            impacts={state.impacts}
            lastExecution={state.lastExecution}
            isSimulating={state.isSimulating}
            onSelectChannel={setChannel}
            onSelectScenario={setScenario}
            onSelectDay={setDay}
            onRunSimulation={() => void runSimulation()}
          />
        )}

        {activePage === "impacts" && (
          <ImpactExplorerPage
            meta={state.meta}
            regions={regions}
            channels={channels}
            selectedRegion={state.selectedRegion}
            selectedDay={state.selectedDay}
            activeRollout={activeRollout}
            impacts={state.impacts}
            isSimulating={state.isSimulating}
            onSelectRegion={setRegion}
            onRunSimulation={() => void runSimulation()}
          />
        )}

        {activePage === "validation" && (
          <ValidationPage evaluation={state.evaluation} evalError={state.evalError} />
        )}
      </main>

      <footer className="footer-bar">
        <span>MonsoonVerse — Multiverse of Monsoon ({state.status?.model_name ?? "MonsoonVerse-LocalResNet-v3"})</span>
        <span>
          {state.meta?.project.attribution ??
            "Historical fields derived from ERA5 / WeatherBench 2 reanalysis (CC BY 4.0)."}
        </span>
      </footer>
    </div>
  );
}

export default App;

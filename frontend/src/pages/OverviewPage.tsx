import React, { useMemo } from "react";
import { ForecastCanvas } from "../components/ForecastCanvas";
import { extractSlice2d } from "../hooks/useMonsoonWorkspace";
import {
  BackendStatus,
  ChannelId,
  ChannelSpec,
  ForecastExecutionMeta,
  HistoricalPreset,
  ImpactsResponse,
  ProjectMeta,
  RegionId,
  RegionSpec,
  ScenarioId,
  ScenarioSpec,
} from "../types/climate";
import { formatDeltaValue } from "../utils/formatters";
import { findRegion } from "../utils/regions";

interface OverviewPageProps {
  status: BackendStatus | null;
  meta: ProjectMeta | null;
  presets: HistoricalPreset[];
  activePreset: HistoricalPreset | null;
  selectedHorizon: number;
  selectedChannel: ChannelId;
  selectedScenario: ScenarioId;
  selectedRegion: RegionId;
  selectedDay: number;
  channelSpec: ChannelSpec;
  channels: ChannelSpec[];
  scenarios: ScenarioSpec[];
  regions: RegionSpec[];
  activeRollout: number[][][][] | null;
  impacts: ImpactsResponse | null;
  lastExecution: ForecastExecutionMeta | null;
  isSimulating: boolean;
  onSelectPreset: (id: string) => void;
  onSelectHorizon: (steps: number) => void;
  onSelectChannel: (ch: ChannelId) => void;
  onSelectScenario: (sc: ScenarioId) => void;
  onSelectRegion: (reg: RegionId) => void;
  onRunSimulation: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({
  status,
  meta,
  presets,
  activePreset,
  selectedHorizon,
  selectedChannel,
  selectedScenario,
  selectedRegion,
  selectedDay,
  channelSpec,
  channels,
  scenarios,
  regions,
  activeRollout,
  impacts,
  lastExecution,
  isSimulating,
  onSelectPreset,
  onSelectHorizon,
  onSelectChannel,
  onSelectScenario,
  onSelectRegion,
  onRunSimulation,
}) => {
  const horizons = meta?.horizons.options ?? [1, 4, 8, 10, 14];
  const landMask = meta?.grid.land_mask ?? null;
  const regionSpec = findRegion(regions, selectedRegion);
  const currentScenarioSpec = scenarios.find((s) => s.id === selectedScenario);

  const slice2d = useMemo(
    () => extractSlice2d(activeRollout, selectedDay, channelSpec.index),
    [activeRollout, channelSpec.index, selectedDay]
  );

  const regionImpact = impacts?.regions[selectedRegion];
  const dayStat = regionImpact?.daily[Math.min(selectedDay - 1, (regionImpact?.daily.length ?? 1) - 1)];

  return (
    <section className="page-section" aria-label="Overview dashboard">
      <div className="controls-bar">
        <div className="control-group">
          <label htmlFor="preset-select">Historical Initial Condition (3-Day Window)</label>
          <select
            id="preset-select"
            value={activePreset?.id ?? ""}
            onChange={(e) => onSelectPreset(e.target.value)}
            disabled={presets.length === 0 || isSimulating}
          >
            {presets.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <label htmlFor="horizon-select">Forecast Horizon</label>
          <select
            id="horizon-select"
            value={selectedHorizon}
            onChange={(e) => onSelectHorizon(Number(e.target.value))}
            disabled={isSimulating}
          >
            {horizons.map((h) => (
              <option key={h} value={h}>
                {h} {h === 1 ? "Day" : "Days"}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <label htmlFor="variable-select">Atmospheric Variable</label>
          <select
            id="variable-select"
            value={selectedChannel}
            onChange={(e) => onSelectChannel(e.target.value as ChannelId)}
          >
            {channels.map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.name} ({ch.display_unit})
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <label htmlFor="scenario-select">Simulation Scenario</label>
          <select
            id="scenario-select"
            value={selectedScenario}
            onChange={(e) => onSelectScenario(e.target.value as ScenarioId)}
            disabled={isSimulating}
          >
            {scenarios.map((sc) => (
              <option key={sc.id} value={sc.id}>
                {sc.name}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <label htmlFor="region-select">Summary Region</label>
          <select
            id="region-select"
            value={selectedRegion}
            onChange={(e) => onSelectRegion(e.target.value as RegionId)}
          >
            {regions.map((reg) => (
              <option key={reg.id} value={reg.id}>
                {reg.name}
              </option>
            ))}
          </select>
        </div>

        <div className="control-group">
          <button
            type="button"
            className="btn-primary"
            onClick={onRunSimulation}
            disabled={isSimulating || !status?.ready || !activePreset}
          >
            {isSimulating ? "Simulating..." : "Run Simulation"}
          </button>
        </div>
      </div>

      <div className="grid-2">
        <ForecastCanvas
          title={`${channelSpec.name} — ${lastExecution ? `Day ${selectedDay} of ${lastExecution.steps}` : "India 32×36 Grid"}`}
          subtitle={
            lastExecution
              ? `${lastExecution.scenarioName} | Init end date: ${lastExecution.sourceDate} | Region: ${regionSpec.name}`
              : "Select a preset, horizon, and scenario, then click Run Simulation"
          }
          rawSlice={slice2d}
          channel={channelSpec}
          landMask={landMask}
          highlightRegion={regionSpec}
        />

        <div className="panel-card">
          <div>
            <h3 className="card-title">Model & Regional Forecast Summary</h3>
            <p className="card-subtitle">
              Active architecture: <strong>{status?.model_name ?? "MonsoonVerse-LocalResNet-v3"}</strong> (
              {meta?.model.params ? `${meta.model.params.toLocaleString()} params` : "v3 CPU"})
            </p>
          </div>

          <div className="kpi-grid">
            <div className="kpi-box">
              <span className="kpi-label">Forecast Runtime</span>
              <span className="kpi-value" data-testid="overview-runtime">
                {lastExecution
                  ? `${(lastExecution.scenarioInferenceMs ?? lastExecution.baselineInferenceMs).toFixed(1)} ms`
                  : "—"}
              </span>
              <span className="kpi-sub">
                {lastExecution
                  ? `Base ${lastExecution.baselineInferenceMs.toFixed(1)} ms`
                  : "Single CPU rollout"}
              </span>
            </div>

            <div className="kpi-box">
              <span className="kpi-label">Mean Rainfall ({regionSpec.name})</span>
              <span className="kpi-value" data-testid="overview-mean-tp">
                {dayStat ? `${dayStat.mean_tp.toFixed(2)} mm/d` : "—"}
              </span>
              <span className="kpi-sub">
                {dayStat?.diff_vs_baseline
                  ? `Δ ${formatDeltaValue("tp", dayStat.diff_vs_baseline.mean_tp)}`
                  : `Day ${selectedDay} spatial mean`}
              </span>
            </div>

            <div className="kpi-box">
              <span className="kpi-label">Mean Temperature</span>
              <span className="kpi-value" data-testid="overview-mean-t2m">
                {dayStat ? `${dayStat.mean_t2m_c.toFixed(1)} °C` : "—"}
              </span>
              <span className="kpi-sub">
                {dayStat ? `${dayStat.mean_t2m_k.toFixed(1)} K backend` : "Converted from K"}
              </span>
            </div>

            <div className="kpi-box">
              <span className="kpi-label">Heavy-Rain Cells (&gt;10 mm/d)</span>
              <span className="kpi-value">
                {dayStat ? `${dayStat.heavy_rain_cells} / ${dayStat.cell_count}` : "—"}
              </span>
              <span className="kpi-sub">{regionSpec.land_only ? "Land-sea masked" : "Box grid cells"}</span>
            </div>

            <div className="kpi-box">
              <span className="kpi-label">Mean Wind Speed</span>
              <span className="kpi-value">
                {dayStat ? `${dayStat.mean_wind_speed.toFixed(2)} m/s` : "—"}
              </span>
              <span className="kpi-sub">√(u10² + v10²)</span>
            </div>

            <div className="kpi-box">
              <span className="kpi-label">Sea-Level Pressure / TCWV</span>
              <span className="kpi-value">
                {dayStat ? `${dayStat.mean_msl_hpa.toFixed(1)} hPa` : "—"}
              </span>
              <span className="kpi-sub">
                {dayStat ? `TCWV: ${dayStat.mean_tcwv.toFixed(1)} kg/m²` : "Pa ÷ 100 conversion"}
              </span>
            </div>
          </div>

          <div className="panel-card" style={{ padding: "12px", background: "var(--bg-input)" }}>
            <div className="card-title" style={{ fontSize: "13px" }}>
              Active Scenario & Initial State Provenance
            </div>
            <p className="card-subtitle" style={{ marginTop: "4px" }}>
              <strong>Scenario:</strong> {currentScenarioSpec?.name} — {currentScenarioSpec?.perturbation_spec}
            </p>
            <p className="card-subtitle">
              <strong>Initial Window:</strong>{" "}
              {activePreset
                ? `${activePreset.window_dates.join(" → ")} (${activePreset.season})`
                : "Unavailable"}
            </p>
            <p className="card-subtitle">
              {currentScenarioSpec?.summary} (Hypothetical model sensitivity simulation, not proof of real-world causality.)
            </p>
          </div>
        </div>
      </div>
    </section>
  );
};

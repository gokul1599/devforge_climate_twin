import React, { useMemo } from "react";
import { ForecastCanvas } from "../components/ForecastCanvas";
import { extractSlice2d } from "../hooks/useMonsoonWorkspace";
import {
  ChannelId,
  ChannelSpec,
  ForecastExecutionMeta,
  ImpactsResponse,
  ProjectMeta,
  RegionSpec,
  ScenarioId,
  ScenarioSpec,
} from "../types/climate";
import { findRegion } from "../utils/regions";

interface ScenarioLabPageProps {
  meta: ProjectMeta | null;
  channels: ChannelSpec[];
  scenarios: ScenarioSpec[];
  regions: RegionSpec[];
  selectedChannel: ChannelId;
  selectedScenario: ScenarioId;
  selectedDay: number;
  baselineRollout: number[][][][] | null;
  scenarioRollout: number[][][][] | null;
  diffRollout: number[][][][] | null;
  impacts: ImpactsResponse | null;
  lastExecution: ForecastExecutionMeta | null;
  isSimulating: boolean;
  onSelectChannel: (ch: ChannelId) => void;
  onSelectScenario: (sc: ScenarioId) => void;
  onSelectDay: (day: number) => void;
  onRunSimulation: () => void;
}

export const ScenarioLabPage: React.FC<ScenarioLabPageProps> = ({
  meta,
  channels,
  scenarios,
  regions,
  selectedChannel,
  selectedScenario,
  selectedDay,
  baselineRollout,
  scenarioRollout,
  diffRollout,
  impacts,
  lastExecution,
  isSimulating,
  onSelectChannel,
  onSelectScenario,
  onSelectDay,
  onRunSimulation,
}) => {
  const channelSpec = channels.find((c) => c.id === selectedChannel) ?? channels[0];
  const scenarioSpec = scenarios.find((s) => s.id === selectedScenario) ?? scenarios[0];
  const highlightRegion = scenarioSpec?.region_id ? findRegion(regions, scenarioSpec.region_id) : null;
  const landMask = meta?.grid.land_mask ?? null;
  const totalSteps = baselineRollout?.length ?? lastExecution?.steps ?? 10;

  const baseSlice = useMemo(
    () => extractSlice2d(baselineRollout, selectedDay, channelSpec.index),
    [baselineRollout, channelSpec.index, selectedDay]
  );
  const scenSlice = useMemo(
    () => extractSlice2d(scenarioRollout, selectedDay, channelSpec.index),
    [scenarioRollout, channelSpec.index, selectedDay]
  );
  const diffSlice = useMemo(
    () => extractSlice2d(diffRollout, selectedDay, channelSpec.index),
    [channelSpec.index, diffRollout, selectedDay]
  );

  const maxAbsDiffAllChannels = useMemo(() => {
    if (!diffRollout) return null;
    let maxAbs = 0;
    for (const dayArr of diffRollout) {
      for (const chArr of dayArr) {
        for (const row of chArr) {
          for (const val of row) {
            const a = Math.abs(val);
            if (a > maxAbs) maxAbs = a;
          }
        }
      }
    }
    return maxAbs;
  }, [diffRollout]);

  const targetRegionImpact = scenarioSpec?.region_id ? impacts?.regions[scenarioSpec.region_id] : impacts?.regions.all_india;

  return (
    <section className="page-section" aria-label="Scenario Lab">
      <div className="panel-card">
        <div className="map-card-header">
          <div>
            <h2 className="card-title">Scenario Lab — Multiverse Perturbation Comparison</h2>
            <p className="card-subtitle">
              Executes two live calls to POST /simulate from identical initial states and computes{" "}
              <code>scenario_forecast - baseline_forecast</code> directly.
            </p>
          </div>
          <button type="button" className="btn-primary" onClick={onRunSimulation} disabled={isSimulating}>
            {isSimulating ? "Running Pair..." : "Run Comparison"}
          </button>
        </div>

        <div className="controls-bar" style={{ padding: "10px 12px" }}>
          <div className="control-group">
            <label htmlFor="sl-scenario">Perturbation Scenario</label>
            <select
              id="sl-scenario"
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
            <label htmlFor="sl-channel">Inspect Variable</label>
            <select
              id="sl-channel"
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
            <label htmlFor="sl-day">Lead Day (1–{totalSteps})</label>
            <select
              id="sl-day"
              value={selectedDay}
              onChange={(e) => onSelectDay(Number(e.target.value))}
              disabled={!baselineRollout}
            >
              {Array.from({ length: totalSteps }, (_, idx) => idx + 1).map((d) => (
                <option key={d} value={d}>
                  Day {d}
                </option>
              ))}
            </select>
          </div>

          <div className="kpi-box">
            <span className="kpi-label">Model Runtime (Base / Scenario)</span>
            <span className="kpi-value" style={{ fontSize: "15px" }}>
              {lastExecution
                ? `${lastExecution.baselineInferenceMs.toFixed(1)} ms / ${
                    lastExecution.scenarioInferenceMs !== null
                      ? `${lastExecution.scenarioInferenceMs.toFixed(1)} ms`
                      : "N/A"
                  }`
                : "—"}
            </span>
            <span className="kpi-sub">
              {maxAbsDiffAllChannels !== null
                ? `Max |Δ| across rollout: ${maxAbsDiffAllChannels.toExponential(2)}`
                : "Select perturbed or zero scenario"}
            </span>
          </div>
        </div>
      </div>

      <div className="grid-3">
        <ForecastCanvas
          compact
          title="1. Normal Baseline"
          subtitle={`Lead Day ${selectedDay} (unperturbed)`}
          rawSlice={baseSlice}
          channel={channelSpec}
          landMask={landMask}
          highlightRegion={highlightRegion}
          emptyMessage="Run Comparison to generate baseline forecast."
        />
        <ForecastCanvas
          compact
          title={`2. ${lastExecution?.scenarioName ?? scenarioSpec?.name}`}
          subtitle={`Lead Day ${selectedDay} (live model output)`}
          rawSlice={scenSlice}
          channel={channelSpec}
          landMask={landMask}
          highlightRegion={highlightRegion}
          emptyMessage="Run Comparison to generate scenario forecast."
        />
        <ForecastCanvas
          compact
          isDiff
          title="3. Difference (Scenario − Baseline)"
          subtitle={
            lastExecution?.scenarioId === "normal_baseline"
              ? "Normal Baseline selected — switch to a perturbation scenario"
              : `Lead Day ${selectedDay} delta`
          }
          rawSlice={diffSlice}
          channel={channelSpec}
          landMask={landMask}
          highlightRegion={highlightRegion}
          emptyMessage="Select Warm Bay of Bengal, Arabian Sea Wind Reduction, or Zero Perturbation and click Run Comparison."
        />
      </div>

      {targetRegionImpact && (
        <div className="panel-card">
          <h3 className="card-title">
            Regional Impact Summary — {targetRegionImpact.name}
          </h3>
          <div className="kpi-grid">
            <div className="kpi-box">
              <span className="kpi-label">Mean Rainfall (Horizon Avg)</span>
              <span className="kpi-value">{targetRegionImpact.summary.mean_tp.toFixed(2)} mm/d</span>
              <span className="kpi-sub">
                {targetRegionImpact.summary.diff_vs_baseline
                  ? `Δ ${targetRegionImpact.summary.diff_vs_baseline.mean_tp >= 0 ? "+" : ""}${targetRegionImpact.summary.diff_vs_baseline.mean_tp.toFixed(3)} mm/d vs baseline`
                  : "Baseline only"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Mean Temperature</span>
              <span className="kpi-value">{targetRegionImpact.summary.mean_t2m_c.toFixed(2)} °C</span>
              <span className="kpi-sub">
                {targetRegionImpact.summary.diff_vs_baseline
                  ? `Δ ${targetRegionImpact.summary.diff_vs_baseline.mean_t2m_c >= 0 ? "+" : ""}${targetRegionImpact.summary.diff_vs_baseline.mean_t2m_c.toFixed(3)} °C`
                  : "Baseline only"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Mean Wind Speed</span>
              <span className="kpi-value">{targetRegionImpact.summary.mean_wind_speed.toFixed(2)} m/s</span>
              <span className="kpi-sub">
                {targetRegionImpact.summary.diff_vs_baseline
                  ? `Δ ${targetRegionImpact.summary.diff_vs_baseline.mean_wind_speed >= 0 ? "+" : ""}${targetRegionImpact.summary.diff_vs_baseline.mean_wind_speed.toFixed(3)} m/s`
                  : "Baseline only"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Heavy Rain Cell-Days (&gt;10 mm/d)</span>
              <span className="kpi-value">{targetRegionImpact.summary.heavy_rain_cells_total}</span>
              <span className="kpi-sub">
                {targetRegionImpact.summary.diff_vs_baseline
                  ? `Δ ${targetRegionImpact.summary.diff_vs_baseline.heavy_rain_cells_total >= 0 ? "+" : ""}${targetRegionImpact.summary.diff_vs_baseline.heavy_rain_cells_total}`
                  : "Baseline total"}
              </span>
            </div>
          </div>
          <p className="card-subtitle">
            Note: Perturbation experiments probe sensitivity of MonsoonVerse-LocalResNet-v3 under synthetic physical deltas and are not standalone proof of atmospheric causality.
          </p>
        </div>
      )}
    </section>
  );
};

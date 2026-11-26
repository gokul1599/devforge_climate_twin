import React, { useMemo } from "react";
import { ForecastCanvas } from "../components/ForecastCanvas";
import { TrendChart } from "../components/TrendChart";
import { extractSlice2d } from "../hooks/useMonsoonWorkspace";
import {
  ChannelId,
  ChannelSpec,
  ForecastExecutionMeta,
  ImpactsResponse,
  ProjectMeta,
  RegionId,
  RegionSpec,
} from "../types/climate";
import { formatDisplayValue } from "../utils/formatters";
import { findRegion } from "../utils/regions";

interface ForecastExplorerPageProps {
  meta: ProjectMeta | null;
  channels: ChannelSpec[];
  regions: RegionSpec[];
  selectedChannel: ChannelId;
  selectedRegion: RegionId;
  selectedDay: number;
  selectedHorizon: number;
  activeRollout: number[][][][] | null;
  impacts: ImpactsResponse | null;
  lastExecution: ForecastExecutionMeta | null;
  isSimulating: boolean;
  onSelectChannel: (ch: ChannelId) => void;
  onSelectRegion: (reg: RegionId) => void;
  onSelectDay: (day: number) => void;
  onSelectHorizon: (steps: number) => void;
  onRunSimulation: () => void;
}

export const ForecastExplorerPage: React.FC<ForecastExplorerPageProps> = ({
  meta,
  channels,
  regions,
  selectedChannel,
  selectedRegion,
  selectedDay,
  selectedHorizon,
  activeRollout,
  impacts,
  lastExecution,
  isSimulating,
  onSelectChannel,
  onSelectRegion,
  onSelectDay,
  onSelectHorizon,
  onRunSimulation,
}) => {
  const channelSpec = channels.find((c) => c.id === selectedChannel) ?? channels[0];
  const regionSpec = findRegion(regions, selectedRegion);
  const totalSteps = activeRollout?.length ?? lastExecution?.steps ?? selectedHorizon;
  const horizons = meta?.horizons.options ?? [1, 4, 8, 10, 14];

  const slice2d = useMemo(
    () => extractSlice2d(activeRollout, selectedDay, channelSpec.index),
    [activeRollout, channelSpec.index, selectedDay]
  );

  const sliceStats = useMemo(() => {
    if (!slice2d) return null;
    let min = Infinity;
    let max = -Infinity;
    let sum = 0;
    let count = 0;
    for (const row of slice2d) {
      for (const v of row) {
        if (Number.isFinite(v)) {
          if (v < min) min = v;
          if (v > max) max = v;
          sum += v;
          count += 1;
        }
      }
    }
    if (count === 0) return null;
    return { min, max, mean: sum / count };
  }, [slice2d]);

  const regionDaily = impacts?.regions[selectedRegion]?.daily ?? [];

  const rainPoints = useMemo(
    () => regionDaily.map((d) => ({ day: d.day, value: d.mean_tp })),
    [regionDaily]
  );
  const tempPoints = useMemo(
    () => regionDaily.map((d) => ({ day: d.day, value: d.mean_t2m_c })),
    [regionDaily]
  );

  return (
    <section className="page-section" aria-label="Forecast Explorer">
      <div className="panel-card">
        <div className="map-card-header">
          <div>
            <h2 className="card-title">Forecast Explorer — Day-by-Day Spatial Field</h2>
            <p className="card-subtitle">
              Inspect all 6 physical channels on the 32×36 India grid. Temperature converts Kelvin → °C; Sea-level pressure converts Pa → hPa (÷100).
            </p>
          </div>
          <div style={{ display: "flex", gap: "8px", alignItems: "center", flexWrap: "wrap" }}>
            <label htmlFor="fe-horizon" className="muted" style={{ fontSize: "12px" }}>
              Horizon:
            </label>
            <select
              id="fe-horizon"
              value={selectedHorizon}
              onChange={(e) => onSelectHorizon(Number(e.target.value))}
              style={{
                background: "var(--bg-input)",
                color: "var(--text-main)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "6px",
                padding: "5px 8px",
              }}
            >
              {horizons.map((h) => (
                <option key={h} value={h}>
                  {h}d
                </option>
              ))}
            </select>
            <button type="button" className="btn-primary" onClick={onRunSimulation} disabled={isSimulating}>
              {isSimulating ? "Running..." : activeRollout ? "Re-run Forecast" : "Run Forecast"}
            </button>
          </div>
        </div>

        <div className="day-strip" role="group" aria-label="Variable selector">
          {channels.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`btn-secondary ${selectedChannel === ch.id ? "active" : ""}`}
              onClick={() => onSelectChannel(ch.id)}
            >
              {ch.id.toUpperCase()} ({ch.display_unit})
            </button>
          ))}
        </div>

        <div className="day-strip" role="group" aria-label="Forecast day selector">
          <button
            type="button"
            className="btn-secondary"
            disabled={!activeRollout || selectedDay <= 1}
            onClick={() => onSelectDay(selectedDay - 1)}
          >
            Prev Day
          </button>
          {Array.from({ length: totalSteps }, (_, idx) => idx + 1).map((dayNum) => (
            <button
              key={dayNum}
              type="button"
              className={`btn-secondary ${selectedDay === dayNum ? "active" : ""}`}
              disabled={!activeRollout}
              onClick={() => onSelectDay(dayNum)}
            >
              Day {dayNum}
            </button>
          ))}
          <button
            type="button"
            className="btn-secondary"
            disabled={!activeRollout || selectedDay >= totalSteps}
            onClick={() => onSelectDay(selectedDay + 1)}
          >
            Next Day
          </button>
        </div>
      </div>

      <div className="grid-2">
        <ForecastCanvas
          title={`${channelSpec.name} — Lead Day ${selectedDay}`}
          subtitle={channelSpec.description}
          rawSlice={slice2d}
          channel={channelSpec}
          landMask={meta?.grid.land_mask ?? null}
          highlightRegion={regionSpec}
        />

        <div className="panel-card">
          <div className="map-card-header">
            <h3 className="card-title">Domain Statistics & Regional Trajectory</h3>
            <select
              aria-label="Trajectory region"
              value={selectedRegion}
              onChange={(e) => onSelectRegion(e.target.value as RegionId)}
              style={{
                background: "var(--bg-input)",
                color: "var(--text-main)",
                border: "1px solid var(--border-subtle)",
                borderRadius: "6px",
                padding: "5px 8px",
                fontSize: "12px",
              }}
            >
              {regions.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="kpi-grid">
            <div className="kpi-box">
              <span className="kpi-label">Grid Minimum (Day {selectedDay})</span>
              <span className="kpi-value">
                {sliceStats ? formatDisplayValue(channelSpec.id, sliceStats.min) : "—"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Grid Mean (Day {selectedDay})</span>
              <span className="kpi-value">
                {sliceStats ? formatDisplayValue(channelSpec.id, sliceStats.mean) : "—"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Grid Maximum (Day {selectedDay})</span>
              <span className="kpi-value">
                {sliceStats ? formatDisplayValue(channelSpec.id, sliceStats.max) : "—"}
              </span>
            </div>
          </div>

          <TrendChart
            title={`${regionSpec.name} Mean Precipitation`}
            unit="mm/day"
            points={rainPoints}
            accentColor="#22d3ee"
          />
          <TrendChart
            title={`${regionSpec.name} Mean Temperature`}
            unit="°C"
            points={tempPoints}
            accentColor="#f59e0b"
          />
        </div>
      </div>
    </section>
  );
};

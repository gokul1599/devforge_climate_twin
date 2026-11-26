import React, { useMemo } from "react";
import { ForecastCanvas } from "../components/ForecastCanvas";
import { extractSlice2d } from "../hooks/useMonsoonWorkspace";
import {
  ChannelSpec,
  ImpactsResponse,
  ProjectMeta,
  RegionId,
  RegionSpec,
} from "../types/climate";
import { findRegion } from "../utils/regions";

interface ImpactExplorerPageProps {
  meta: ProjectMeta | null;
  regions: RegionSpec[];
  channels: ChannelSpec[];
  selectedRegion: RegionId;
  selectedDay: number;
  activeRollout: number[][][][] | null;
  impacts: ImpactsResponse | null;
  isSimulating: boolean;
  onSelectRegion: (reg: RegionId) => void;
  onRunSimulation: () => void;
}

export const ImpactExplorerPage: React.FC<ImpactExplorerPageProps> = ({
  meta,
  regions,
  channels,
  selectedRegion,
  selectedDay,
  activeRollout,
  impacts,
  isSimulating,
  onSelectRegion,
  onRunSimulation,
}) => {
  const regionSpec = findRegion(regions, selectedRegion);
  const impactData = impacts?.regions[selectedRegion];
  const tpSpec = channels.find((c) => c.id === "tp") ?? channels[0];
  const tpSlice = useMemo(
    () => extractSlice2d(activeRollout, selectedDay, tpSpec.index),
    [activeRollout, selectedDay, tpSpec.index]
  );

  return (
    <section className="page-section" aria-label="Impact Explorer">
      <div className="panel-card">
        <div className="map-card-header">
          <div>
            <h2 className="card-title">Impact Explorer — Regional Aggregation & Land-Sea Masking</h2>
            <p className="card-subtitle">
              Identical bounding boxes across backend ImpactService and frontend canvas overlay.
            </p>
          </div>
          {!impacts && (
            <button type="button" className="btn-primary" onClick={onRunSimulation} disabled={isSimulating}>
              {isSimulating ? "Running..." : "Run Forecast"}
            </button>
          )}
        </div>

        <div className="day-strip" role="group" aria-label="Region selector">
          {regions.map((r) => (
            <button
              key={r.id}
              type="button"
              className={`btn-secondary ${selectedRegion === r.id ? "active" : ""}`}
              onClick={() => onSelectRegion(r.id)}
            >
              {r.name}
            </button>
          ))}
        </div>
      </div>

      <div className="grid-2">
        <div className="panel-card">
          <div>
            <h3 className="card-title">{regionSpec.name}</h3>
            <p className="card-subtitle">
              Bounds: {regionSpec.lat_min}°–{regionSpec.lat_max}°N, {regionSpec.lon_min}°–{regionSpec.lon_max}°E •{" "}
              {regionSpec.land_only ? "Land-Sea Mask >= 0.5 applied" : "Full ocean/domain box"}
            </p>
            <p className="card-subtitle">{regionSpec.description}</p>
          </div>

          <div className="kpi-grid">
            <div className="kpi-box">
              <span className="kpi-label">Included Grid Cells</span>
              <span className="kpi-value" data-testid="impact-cell-count">
                {impactData?.cell_count ?? regionSpec.cell_count ?? "—"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Mean Temperature</span>
              <span className="kpi-value">
                {impactData ? `${impactData.summary.mean_t2m_c.toFixed(2)} °C` : "—"}
              </span>
              <span className="kpi-sub">
                {impactData?.summary.diff_vs_baseline
                  ? `Δ ${impactData.summary.diff_vs_baseline.mean_t2m_c >= 0 ? "+" : ""}${impactData.summary.diff_vs_baseline.mean_t2m_c.toFixed(3)} °C`
                  : "Horizon mean"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Mean Rainfall</span>
              <span className="kpi-value">
                {impactData ? `${impactData.summary.mean_tp.toFixed(2)} mm/d` : "—"}
              </span>
              <span className="kpi-sub">
                {impactData?.summary.diff_vs_baseline
                  ? `Δ ${impactData.summary.diff_vs_baseline.mean_tp >= 0 ? "+" : ""}${impactData.summary.diff_vs_baseline.mean_tp.toFixed(3)} mm/d`
                  : "Horizon mean"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Heavy Rain Cell-Days</span>
              <span className="kpi-value">
                {impactData ? impactData.summary.heavy_rain_cells_total : "—"}
              </span>
              <span className="kpi-sub">
                {impactData?.summary.diff_vs_baseline
                  ? `Δ ${impactData.summary.diff_vs_baseline.heavy_rain_cells_total >= 0 ? "+" : ""}${impactData.summary.diff_vs_baseline.heavy_rain_cells_total} vs baseline`
                  : "tp > 10 mm/day"}
              </span>
            </div>
            <div className="kpi-box">
              <span className="kpi-label">Mean Wind Speed</span>
              <span className="kpi-value">
                {impactData ? `${impactData.summary.mean_wind_speed.toFixed(2)} m/s` : "—"}
              </span>
              <span className="kpi-sub">
                {impactData?.summary.diff_vs_baseline
                  ? `Δ ${impactData.summary.diff_vs_baseline.mean_wind_speed >= 0 ? "+" : ""}${impactData.summary.diff_vs_baseline.mean_wind_speed.toFixed(3)} m/s`
                  : "10m magnitude"}
              </span>
            </div>
          </div>

          {impactData && (
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Day</th>
                    <th>Temp (°C)</th>
                    <th>Rain (mm/d)</th>
                    <th>Heavy Cells</th>
                    <th>Wind (m/s)</th>
                    <th>Δ Rain vs Base</th>
                  </tr>
                </thead>
                <tbody>
                  {impactData.daily.map((d) => (
                    <tr key={d.day}>
                      <td>Day {d.day}</td>
                      <td>{d.mean_t2m_c.toFixed(2)}</td>
                      <td>{d.mean_tp.toFixed(2)}</td>
                      <td>{d.heavy_rain_cells}</td>
                      <td>{d.mean_wind_speed.toFixed(2)}</td>
                      <td>
                        {d.diff_vs_baseline
                          ? `${d.diff_vs_baseline.mean_tp >= 0 ? "+" : ""}${d.diff_vs_baseline.mean_tp.toFixed(3)}`
                          : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <ForecastCanvas
          title={`Selected Boundary: ${regionSpec.name}`}
          subtitle={`Lead Day ${selectedDay} precipitation field with region outline`}
          rawSlice={tpSlice}
          channel={tpSpec}
          landMask={meta?.grid.land_mask ?? null}
          highlightRegion={regionSpec}
        />
      </div>
    </section>
  );
};

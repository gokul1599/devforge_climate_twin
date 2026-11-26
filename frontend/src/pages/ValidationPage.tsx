import React from "react";
import { ChannelId, EvaluationResponse } from "../types/climate";

interface ValidationPageProps {
  evaluation: EvaluationResponse | null;
  evalError: string | null;
}

const CHANNEL_ORDER: ChannelId[] = ["t2m", "tp", "u10", "v10", "msl", "tcwv"];

export const ValidationPage: React.FC<ValidationPageProps> = ({ evaluation, evalError }) => {
  if (evalError) {
    return (
      <section className="panel-card">
        <h2 className="card-title">Scientific Validation</h2>
        <div className="banner error">{evalError}</div>
      </section>
    );
  }

  if (!evaluation) {
    return (
      <section className="panel-card">
        <h2 className="card-title">Scientific Validation</h2>
        <p className="muted">Loading offline evaluation reports...</p>
      </section>
    );
  }

  const modelKeys = ["v1", "v2", "v3"].filter((k) => Boolean(evaluation.models[k]));
  const v3 = evaluation.models["v3"];

  return (
    <section className="page-section" aria-label="Scientific Validation">
      <div className="banner info">
        <span>
          <strong>Offline Historical Validation ({evaluation.val_date_range}):</strong>{" "}
          {evaluation.offline_validation_notice}
        </span>
      </div>

      <div className="panel-card">
        <h2 className="card-title">Model Progression Comparison (v1 → v2 → v3)</h2>
        <p className="card-subtitle">
          Evaluated across {evaluation.eval_window_count} historical windows (stride {evaluation.stride_days} days; {evaluation.shock_window_count} perturbation windows). Selected production model: <strong>{evaluation.selected_model}</strong>.
        </p>

        <div className="table-scroll">
          <table className="data-table">
            <thead>
              <tr>
                <th>Metric</th>
                {modelKeys.map((k) => (
                  <th key={k}>
                    {evaluation.models[k].model_name}
                    {k === "v3" ? " (Selected)" : ""}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Overall Score (/70 model pts)</td>
                {modelKeys.map((k) => (
                  <td key={k}>
                    <strong>{evaluation.models[k].overall_score_70.toFixed(2)}</strong>
                  </td>
                ))}
              </tr>
              <tr>
                <td>Forecast RMSE Skill (/30)</td>
                {modelKeys.map((k) => (
                  <td key={k}>{evaluation.models[k].forecast_rmse_pts_30.toFixed(2)}</td>
                ))}
              </tr>
              <tr>
                <td>Heavy-Rain CSI Skill (/15)</td>
                {modelKeys.map((k) => (
                  <td key={k}>{evaluation.models[k].forecast_csi_pts_15.toFixed(2)}</td>
                ))}
              </tr>
              <tr>
                <td>Day-8 Anti-Blur Score (/10)</td>
                {modelKeys.map((k) => (
                  <td key={k}>{evaluation.models[k].anti_blur_pts_10.toFixed(2)}</td>
                ))}
              </tr>
              <tr>
                <td>Perturbation Causality (/15)</td>
                {modelKeys.map((k) => (
                  <td key={k}>{evaluation.models[k].causality_pts_15.toFixed(2)}</td>
                ))}
              </tr>
              <tr>
                <td>Day-1 / Day-4 / Day-8 CSI (&gt;10 mm/day)</td>
                {modelKeys.map((k) => {
                  const l = evaluation.models[k].leads;
                  return (
                    <td key={k}>
                      {l.day_1.csi_gt_10mm.csi.toFixed(3)} / {l.day_4.csi_gt_10mm.csi.toFixed(3)} /{" "}
                      {l.day_8.csi_gt_10mm.csi.toFixed(3)}
                    </td>
                  );
                })}
              </tr>
              <tr>
                <td>Warm BoB Propagates Rate</td>
                {modelKeys.map((k) => (
                  <td key={k}>{(evaluation.models[k].causality.warm_ocean.propagates_rate * 100).toFixed(1)}%</td>
                ))}
              </tr>
              <tr>
                <td>Arabian Sea Stall Propagates Rate</td>
                {modelKeys.map((k) => (
                  <td key={k}>{(evaluation.models[k].causality.monsoon_stall.propagates_rate * 100).toFixed(1)}%</td>
                ))}
              </tr>
              <tr>
                <td>CPU Latency (mean / p95 / max)</td>
                {modelKeys.map((k) => {
                  const lat = evaluation.models[k].latency_ms;
                  return (
                    <td key={k}>
                      {lat.mean.toFixed(1)} / {lat.p95.toFixed(1)} / {lat.max.toFixed(1)} ms
                    </td>
                  );
                })}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {v3 && (
        <div className="grid-2">
          <div className="panel-card">
            <h3 className="card-title">v3 Per-Channel RMSE vs Baselines (Day 1 / Day 4 / Day 8)</h3>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th>Day-1 RMSE</th>
                    <th>Day-4 RMSE (Persist)</th>
                    <th>Day-8 RMSE (Clim)</th>
                  </tr>
                </thead>
                <tbody>
                  {CHANNEL_ORDER.map((ch) => (
                    <tr key={ch}>
                      <td>
                        <strong>{ch}</strong>
                      </td>
                      <td>{v3.leads.day_1.rmse_model[ch].toFixed(4)}</td>
                      <td>
                        {v3.leads.day_4.rmse_model[ch].toFixed(4)} ({v3.leads.day_4.rmse_persist[ch].toFixed(3)})
                      </td>
                      <td>
                        {v3.leads.day_8.rmse_model[ch].toFixed(4)} ({v3.leads.day_8.rmse_clim[ch].toFixed(3)})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="panel-card">
            <h3 className="card-title">v3 Day-8 Spatial Variance Ratio & Known Limitations</h3>
            <p className="card-subtitle">Target non-blur band: 0.40 – 2.50 × true field spatial variance.</p>
            <div className="table-scroll">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Channel</th>
                    <th>Model / True Var</th>
                    <th>Target Band</th>
                  </tr>
                </thead>
                <tbody>
                  {CHANNEL_ORDER.map((ch) => {
                    const vr = v3.day8_var_ratio[ch];
                    return (
                      <tr key={ch}>
                        <td>{ch}</td>
                        <td>{vr.toFixed(3)}×</td>
                        <td>{vr >= 0.4 && vr <= 2.5 ? "PASS" : "OUT OF BAND"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="banner stale" style={{ marginTop: "6px" }}>
              <div>
                <strong>Disclosed Limitations:</strong>
                <ul style={{ margin: "6px 0 0 18px", padding: 0 }}>
                  {evaluation.known_limitations.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

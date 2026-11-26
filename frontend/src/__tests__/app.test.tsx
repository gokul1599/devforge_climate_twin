import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import App from "../App";
import { subtractRollouts } from "../hooks/useMonsoonWorkspace";
import { formatDeltaValue, formatDisplayValue, toDisplayValue } from "../utils/formatters";
import { DEFAULT_REGIONS, isCellInRegion } from "../utils/regions";

function makeGrid(val: number): number[][] {
  return Array.from({ length: 32 }, () => Array.from({ length: 36 }, () => val));
}

function makeInitStates(): number[][][][] {
  return Array.from({ length: 3 }, () => [
    makeGrid(300.15),
    makeGrid(8.0),
    makeGrid(2.0),
    makeGrid(1.0),
    makeGrid(100800.0),
    makeGrid(42.0),
  ]);
}

function makeRollout(steps: number, tpVal = 12.0): number[][][][] {
  return Array.from({ length: steps }, () => [
    makeGrid(301.15),
    makeGrid(tpVal),
    makeGrid(3.0),
    makeGrid(2.0),
    makeGrid(100600.0),
    makeGrid(45.0),
  ]);
}

const mockStatus = {
  ready: true,
  status: "ready",
  model_loaded: true,
  model_name: "MonsoonVerse-LocalResNet-v3",
  checkpoint_present: true,
  checkpoint_bytes: 1259295,
  norm_stats_loaded: true,
  static_fields_loaded: true,
  device: "cpu",
  cpu_threads: 4,
  startup_error: null,
};

const mockMeta = {
  project: {
    name: "MonsoonVerse",
    subtitle: "Multiverse of Monsoon",
    description: "Offline twin",
    attribution: "ERA5 / WeatherBench 2 CC BY 4.0",
  },
  model: { model_name: "MonsoonVerse-LocalResNet-v3", params: 313030 },
  grid: {
    t_in: 3,
    channels: 6,
    nlat: 32,
    nlon: 36,
    resolution_deg: 1.0,
    lat: Array.from({ length: 32 }, (_, i) => 6.5 + i),
    lon: Array.from({ length: 36 }, (_, j) => 65.5 + j),
    land_mask: makeGrid(1.0),
    orientation: "south-to-north",
  },
  channels: [
    { index: 0, id: "t2m", name: "2m Temperature", unit: "K", display_unit: "°C", conversion: "kelvin_to_celsius", description: "temp" },
    { index: 1, id: "tp", name: "Daily Precipitation", unit: "mm/day", display_unit: "mm/day", conversion: "identity", description: "rain" },
    { index: 2, id: "u10", name: "10m Zonal Wind (U)", unit: "m/s", display_unit: "m/s", conversion: "identity", description: "u10" },
    { index: 3, id: "v10", name: "10m Meridional Wind (V)", unit: "m/s", display_unit: "m/s", conversion: "identity", description: "v10" },
    { index: 4, id: "msl", name: "Mean Sea-Level Pressure", unit: "Pa", display_unit: "hPa", conversion: "pa_to_hpa", description: "msl" },
    { index: 5, id: "tcwv", name: "Total Column Water Vapour", unit: "kg/m²", display_unit: "kg/m²", conversion: "identity", description: "tcwv" },
  ],
  horizons: { min: 1, max: 14, options: [1, 4, 8, 10, 14] },
  regions: DEFAULT_REGIONS.map((r) => ({ ...r, cell_count: 100 })),
  scenarios: [
    { id: "normal_baseline", name: "Normal Baseline", kind: "baseline", region_id: null, summary: "Base", perturbation_spec: "None" },
    { id: "warm_bay_of_bengal", name: "Warm Bay of Bengal", kind: "perturbation", region_id: "bay_of_bengal", summary: "BoB", perturbation_spec: "+3K" },
    { id: "arabian_sea_wind_reduction", name: "Arabian Sea Wind Reduction", kind: "perturbation", region_id: "arabian_sea", summary: "AS", perturbation_spec: "-40%" },
    { id: "zero_perturbation", name: "Zero Perturbation Verification", kind: "verification", region_id: null, summary: "Zero", perturbation_spec: "zeros" },
  ],
};

const mockPresets = {
  source: "historical_presets.npz",
  presets: [
    {
      id: "2020_peak_monsoon",
      label: "Peak Monsoon Active (2020-07-15)",
      source_date: "2020-07-15",
      window_dates: ["2020-07-13", "2020-07-14", "2020-07-15"],
      doy: 197,
      doy_sincos: [Math.sin((2 * Math.PI * 197) / 365), Math.cos((2 * Math.PI * 197) / 365)],
      season: "Southwest Monsoon Peak",
      description: "Active monsoon test fixture",
      dataset_source: "ERA5",
      source_kind: "verified_offline_sample",
      init_states: makeInitStates(),
    },
  ],
};

const mockEval = {
  offline_validation_notice: "Offline validation only.",
  selected_model: "MonsoonVerse-LocalResNet-v3",
  eval_window_count: 52,
  shock_window_count: 13,
  val_date_range: "2020-01-01..2021-12-31",
  stride_days: 14,
  csi_aggregation_note: "Pooled contingency sums",
  known_limitations: ["Arabian Sea monsoon-stall achieves 0% formal outward propagation cutoff."],
  v3_summary: { estimated_model_pts_out_of_70: 64.93 },
  v3_latency_ms: { mean: 30.7, p95: 37.7, max: 49.2 },
  models: {
    v3: {
      label: "v3",
      model_name: "MonsoonVerse-LocalResNet-v3",
      overall_score_70: 64.93,
      forecast_rmse_pts_30: 27.24,
      forecast_csi_pts_15: 15.0,
      anti_blur_pts_10: 10.0,
      causality_pts_15: 12.69,
      mean_ss: 0.109,
      mean_csi_skill: 0.103,
      day8_var_ratio: { t2m: 1.0, tp: 0.83, u10: 0.84, v10: 0.83, msl: 0.92, tcwv: 0.89 },
      causality: {
        warm_ocean: { nonzero_rate: 1, localized_rate: 1, propagates_rate: 0.77, no_teleport_rate: 1, stable_rate: 1, mean_near_frac_day1: 0.99, mean_far_frac_max: 0 },
        monsoon_stall: { nonzero_rate: 1, localized_rate: 1, propagates_rate: 0, no_teleport_rate: 1, stable_rate: 1, mean_near_frac_day1: 0.99, mean_far_frac_max: 0 },
        null_consistent_rate: 1,
      },
      latency_ms: { mean: 53.1, p95: 61.4, max: 77.8 },
      validity_all_pass: true,
      leads: {
        day_1: {
          rmse_model: { t2m: 0.86, tp: 4.17, u10: 0.79, v10: 0.78, msl: 151.0, tcwv: 2.89 },
          rmse_persist: { t2m: 1.05, tp: 5.61, u10: 1.03, v10: 1.04, msl: 208.2, tcwv: 3.57 },
          rmse_clim: { t2m: 1.79, tp: 6.04, u10: 1.59, v10: 1.42, msl: 292.8, tcwv: 6.43 },
          ss_vs_best_ref: { t2m: 0.18, tp: 0.25, u10: 0.23, v10: 0.24, msl: 0.27, tcwv: 0.19 },
          ss_vs_persist: { t2m: 0.18, tp: 0.25, u10: 0.23, v10: 0.24, msl: 0.27, tcwv: 0.19 },
          csi_gt_10mm: { tp: 4529, fp: 1861, fn: 2093, csi: 0.534 },
          csi_gt_10mm_persist: { csi: 0.458 },
          csi_gt_10mm_clim: { csi: 0.274 },
          csi_gt_5mm: { tp: 100, fp: 10, fn: 10, csi: 0.63 },
          csi_gt_20mm: { tp: 50, fp: 10, fn: 10, csi: 0.38 },
          csi_skill: 0.14,
        },
        day_4: {
          rmse_model: { t2m: 1.63, tp: 6.16, u10: 1.51, v10: 1.36, msl: 257.8, tcwv: 5.64 },
          rmse_persist: { t2m: 1.97, tp: 8.77, u10: 2.04, v10: 2.02, msl: 359.9, tcwv: 7.29 },
          rmse_clim: { t2m: 1.72, tp: 6.57, u10: 1.67, v10: 1.43, msl: 291.1, tcwv: 6.28 },
          ss_vs_best_ref: { t2m: 0.05, tp: 0.06, u10: 0.09, v10: 0.04, msl: 0.11, tcwv: 0.1 },
          ss_vs_persist: { t2m: 0.17, tp: 0.29, u10: 0.25, v10: 0.32, msl: 0.28, tcwv: 0.23 },
          csi_gt_10mm: { tp: 3896, fp: 3394, fn: 3089, csi: 0.375 },
          csi_gt_10mm_persist: { csi: 0.235 },
          csi_gt_10mm_clim: { csi: 0.287 },
          csi_gt_5mm: { tp: 100, fp: 10, fn: 10, csi: 0.51 },
          csi_gt_20mm: { tp: 50, fp: 10, fn: 10, csi: 0.14 },
          csi_skill: 0.12,
        },
        day_8: {
          rmse_model: { t2m: 1.84, tp: 7.04, u10: 1.72, v10: 1.47, msl: 300.1, tcwv: 6.42 },
          rmse_persist: { t2m: 2.23, tp: 9.29, u10: 2.25, v10: 2.0, msl: 402.5, tcwv: 8.38 },
          rmse_clim: { t2m: 1.82, tp: 7.11, u10: 1.75, v10: 1.48, msl: 312.4, tcwv: 6.69 },
          ss_vs_best_ref: { t2m: -0.01, tp: 0.01, u10: 0.02, v10: 0.01, msl: 0.04, tcwv: 0.04 },
          ss_vs_persist: { t2m: 0.18, tp: 0.24, u10: 0.23, v10: 0.26, msl: 0.25, tcwv: 0.23 },
          csi_gt_10mm: { tp: 2959, fp: 4409, fn: 3654, csi: 0.268 },
          csi_gt_10mm_persist: { csi: 0.204 },
          csi_gt_10mm_clim: { csi: 0.234 },
          csi_gt_5mm: { tp: 100, fp: 10, fn: 10, csi: 0.45 },
          csi_gt_20mm: { tp: 50, fp: 10, fn: 10, csi: 0.05 },
          csi_skill: 0.045,
        },
      },
    },
  },
};

function makeImpacts(steps: number, deltaTp = 0.0) {
  const mkRegion = (r: typeof DEFAULT_REGIONS[number], count: number) => ({
    ...r,
    cell_count: count,
    summary: {
      cell_count: count,
      mean_t2m_k: 301.15,
      mean_t2m_c: 28.0,
      mean_tp: 12.0 + deltaTp,
      heavy_rain_cells_total: 25 * steps,
      heavy_rain_cells_final_day: 25,
      mean_wind_speed: 3.6,
      mean_tcwv: 45.0,
      diff_vs_baseline: deltaTp
        ? {
            mean_t2m_c: 0.5,
            mean_tp: deltaTp,
            heavy_rain_cells_total: 4,
            heavy_rain_cells_final_day: 1,
            mean_wind_speed: 0.1,
          }
        : null,
    },
    daily: Array.from({ length: steps }, (_, i) => ({
      day: i + 1,
      cell_count: count,
      mean_t2m_k: 301.15,
      mean_t2m_c: 28.0,
      mean_tp: 12.0 + deltaTp,
      max_tp: 18.0,
      heavy_rain_cells: 25,
      mean_wind_speed: 3.6,
      mean_msl_hpa: 1006.0,
      mean_tcwv: 45.0,
      diff_vs_baseline: deltaTp
        ? { mean_t2m_c: 0.5, mean_tp: deltaTp, heavy_rain_cells: 1, mean_wind_speed: 0.1 }
        : null,
    })),
  });

  return {
    steps,
    regions: {
      all_india: mkRegion(DEFAULT_REGIONS[0], 736),
      core_monsoon_zone: mkRegion(DEFAULT_REGIONS[1], 160),
      bay_of_bengal: mkRegion(DEFAULT_REGIONS[2], 144),
      arabian_sea: mkRegion(DEFAULT_REGIONS[3], 120),
    },
  };
}

describe("MonsoonVerse units, regions, and React dashboard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    // Stub canvas context for jsdom
    HTMLCanvasElement.prototype.getContext = vi.fn(() => ({
      clearRect: vi.fn(),
      fillRect: vi.fn(),
      beginPath: vi.fn(),
      moveTo: vi.fn(),
      lineTo: vi.fn(),
      stroke: vi.fn(),
      strokeRect: vi.fn(),
      fillText: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      setLineDash: vi.fn(),
    })) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  });

  it("converts physical units and region bounds consistently", () => {
    expect(toDisplayValue("t2m", 300.15)).toBeCloseTo(27.0, 4);
    expect(toDisplayValue("msl", 101325)).toBeCloseTo(1013.25, 4);
    expect(formatDisplayValue("t2m", 298.15, true)).toContain("25.0 °C (298.1 K)");
    expect(formatDeltaValue("msl", 250)).toBe("+2.50 hPa");

    const bob = DEFAULT_REGIONS.find((r) => r.id === "bay_of_bengal")!;
    expect(isCellInRegion(15.5, 88.5, bob, 0)).toBe(true);
    expect(isCellInRegion(25.5, 88.5, bob, 0)).toBe(false);

    const cmz = DEFAULT_REGIONS.find((r) => r.id === "core_monsoon_zone")!;
    expect(isCellInRegion(21.5, 78.5, cmz, 1)).toBe(true);
    expect(isCellInRegion(21.5, 78.5, cmz, 0)).toBe(false);

    const diff = subtractRollouts(makeRollout(1, 14), makeRollout(1, 10));
    expect(diff![0][1][0][0]).toBeCloseTo(4.0, 5);
  });

  it("loads backend state, executes simulation, switches pages, and shows stale state", async () => {
    let simCall = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith("/api/status")) return new Response(JSON.stringify(mockStatus), { status: 200 });
      if (url.endsWith("/api/meta")) return new Response(JSON.stringify(mockMeta), { status: 200 });
      if (url.endsWith("/api/presets")) return new Response(JSON.stringify(mockPresets), { status: 200 });
      if (url.endsWith("/api/evaluation")) return new Response(JSON.stringify(mockEval), { status: 200 });
      if (url.endsWith("/api/perturbation")) {
        return new Response(JSON.stringify({ scenario_id: "warm_bay_of_bengal", perturbation: [makeGrid(3), makeGrid(0), makeGrid(0), makeGrid(0), makeGrid(0), makeGrid(5)] }), { status: 200 });
      }
      if (url.endsWith("/simulate")) {
        simCall += 1;
        const parsed = JSON.parse(String(init?.body ?? "{}"));
        const tp = parsed.perturbation ? 14.5 : 12.0;
        return new Response(JSON.stringify({ rollout: makeRollout(parsed.steps, tp), inference_ms: 42.5 }), { status: 200 });
      }
      if (url.endsWith("/api/impacts")) {
        return new Response(JSON.stringify(makeImpacts(10, 2.5)), { status: 200 });
      }
      return new Response(JSON.stringify({ detail: "Not found" }), { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);

    expect(await screen.findByText(/MonsoonVerse-LocalResNet-v3 Ready/i)).toBeInTheDocument();
    expect(await screen.findByText(/Peak Monsoon Active/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Run Simulation" }));

    await waitFor(() => {
      expect(screen.getByTestId("overview-runtime")).toHaveTextContent("42.5 ms");
    });
    expect(simCall).toBe(2); // Baseline + Warm Bay of Bengal pair

    // Switching pages works cleanly and triggers no extra /health or /simulate calls
    fireEvent.click(screen.getByRole("button", { name: "Forecast Explorer" }));
    expect(screen.getByText(/Forecast Explorer — Day-by-Day Spatial Field/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Scenario Lab" }));
    expect(screen.getByText(/Difference \(Scenario − Baseline\)/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Impact Explorer" }));
    expect(screen.getByTestId("impact-cell-count")).toHaveTextContent("736");

    fireEvent.click(screen.getByRole("button", { name: "Scientific Validation" }));
    expect(screen.getByText(/Model Progression Comparison/i)).toBeInTheDocument();
    expect(screen.getByText(/Arabian Sea monsoon-stall achieves 0%/i)).toBeInTheDocument();

    // Changing horizon marks displayed results stale rather than mixing outputs
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    fireEvent.change(screen.getByLabelText("Forecast Horizon"), { target: { value: "4" } });
    expect(await screen.findByRole("status")).toHaveTextContent(/previous run/i);
  });

  it("displays explicit error banners on backend HTTP failure without mocking forecasts", async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/api/status")) return new Response(JSON.stringify({ detail: "Backend unreachable" }), { status: 503 });
      if (url.endsWith("/api/presets")) return new Response(JSON.stringify({ detail: "Presets unavailable" }), { status: 503 });
      return new Response(JSON.stringify({ detail: "Unavailable" }), { status: 503 });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<App />);
    const alerts = await screen.findAllByRole("alert");
    expect(alerts.length).toBeGreaterThanOrEqual(2);
    expect(screen.getByText(/No mock forecasts will be substituted/i)).toBeInTheDocument();
  });
});

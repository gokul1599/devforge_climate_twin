export type ChannelId = "t2m" | "tp" | "u10" | "v10" | "msl" | "tcwv";
export type HorizonOption = 1 | 4 | 8 | 10 | 14;
export type RegionId = "all_india" | "core_monsoon_zone" | "bay_of_bengal" | "arabian_sea";
export type ScenarioId =
  | "normal_baseline"
  | "warm_bay_of_bengal"
  | "arabian_sea_wind_reduction"
  | "zero_perturbation";
export type PageId = "overview" | "explorer" | "scenarios" | "impacts" | "validation";

export interface BackendStatus {
  ready: boolean;
  status: string;
  model_loaded: boolean;
  model_name: string;
  checkpoint_present: boolean;
  checkpoint_bytes: number;
  norm_stats_loaded: boolean;
  static_fields_loaded: boolean;
  device: string;
  cpu_threads: number;
  startup_error: string | null;
  static_error?: string;
}

export interface ChannelSpec {
  index: number;
  id: ChannelId;
  name: string;
  unit: string;
  display_unit: string;
  conversion: "kelvin_to_celsius" | "pa_to_hpa" | "identity";
  description: string;
}

export interface RegionSpec {
  id: RegionId;
  name: string;
  lat_min: number;
  lat_max: number;
  lon_min: number;
  lon_max: number;
  land_only: boolean;
  description: string;
  cell_count?: number;
}

export interface ScenarioSpec {
  id: ScenarioId;
  name: string;
  kind: "baseline" | "perturbation" | "verification";
  region_id: RegionId | null;
  summary: string;
  perturbation_spec: string;
}

export interface ProjectMeta {
  project: {
    name: string;
    subtitle: string;
    description: string;
    attribution: string;
  };
  model: {
    model_name: string;
    params?: number;
    model_config?: Record<string, unknown>;
    rollout_horizon_train?: number;
  };
  grid: {
    t_in: number;
    channels: number;
    nlat: number;
    nlon: number;
    resolution_deg: number;
    lat: number[];
    lon: number[];
    land_mask: number[][] | null;
    orientation: string;
  };
  channels: ChannelSpec[];
  horizons: {
    min: number;
    max: number;
    options: number[];
  };
  regions: RegionSpec[];
  scenarios: ScenarioSpec[];
}

export interface HistoricalPreset {
  id: string;
  label: string;
  source_date: string;
  window_dates: string[];
  doy: number;
  doy_sincos: [number, number];
  season: string;
  description: string;
  dataset_source: string;
  source_kind: string;
  init_states: number[][][][]; // [3, 6, 32, 36]
}

export interface PresetsResponse {
  source: string;
  presets: HistoricalPreset[];
}

export interface SimulateResponse {
  rollout: number[][][][]; // [steps, 6, 32, 36]
  inference_ms: number;
}

export interface RegionDiffMetrics {
  mean_t2m_c: number;
  mean_tp: number;
  heavy_rain_cells: number;
  mean_wind_speed: number;
  mean_tcwv?: number;
}

export interface RegionDailyStat {
  day: number;
  cell_count: number;
  mean_t2m_k: number;
  mean_t2m_c: number;
  mean_tp: number;
  max_tp: number;
  heavy_rain_cells: number;
  mean_wind_speed: number;
  mean_msl_hpa: number;
  mean_tcwv: number;
  diff_vs_baseline: RegionDiffMetrics | null;
}

export interface RegionImpactResult extends RegionSpec {
  cell_count: number;
  summary: {
    cell_count: number;
    mean_t2m_k: number;
    mean_t2m_c: number;
    mean_tp: number;
    heavy_rain_cells_total: number;
    heavy_rain_cells_final_day: number;
    mean_wind_speed: number;
    mean_tcwv: number;
    diff_vs_baseline: {
      mean_t2m_c: number;
      mean_tp: number;
      heavy_rain_cells_total: number;
      heavy_rain_cells_final_day: number;
      mean_wind_speed: number;
    } | null;
  };
  daily: RegionDailyStat[];
}

export interface ImpactsResponse {
  steps: number;
  regions: Record<RegionId, RegionImpactResult>;
}

export interface ModelEvalLead {
  rmse_model: Record<ChannelId, number>;
  rmse_persist: Record<ChannelId, number>;
  rmse_clim: Record<ChannelId, number>;
  ss_vs_best_ref: Record<ChannelId, number>;
  ss_vs_persist: Record<ChannelId, number>;
  csi_gt_10mm: { tp: number; fp: number; fn: number; csi: number };
  csi_gt_10mm_persist: { csi: number };
  csi_gt_10mm_clim: { csi: number };
  csi_gt_5mm: { tp: number; fp: number; fn: number; csi: number };
  csi_gt_20mm: { tp: number; fp: number; fn: number; csi: number };
  csi_skill: number;
}

export interface ModelEvaluationEntry {
  label: string;
  model_name: string;
  overall_score_70: number;
  forecast_rmse_pts_30: number;
  forecast_csi_pts_15: number;
  anti_blur_pts_10: number;
  causality_pts_15: number;
  mean_ss: number;
  mean_csi_skill: number;
  day8_var_ratio: Record<ChannelId, number>;
  causality: {
    warm_ocean: {
      nonzero_rate: number;
      localized_rate: number;
      propagates_rate: number;
      no_teleport_rate: number;
      stable_rate: number;
      mean_near_frac_day1: number;
      mean_far_frac_max: number;
    };
    monsoon_stall: {
      nonzero_rate: number;
      localized_rate: number;
      propagates_rate: number;
      no_teleport_rate: number;
      stable_rate: number;
      mean_near_frac_day1: number;
      mean_far_frac_max: number;
    };
    null_consistent_rate: number;
  };
  latency_ms: { mean: number; p95: number; max: number };
  validity_all_pass: boolean;
  leads: Record<"day_1" | "day_4" | "day_8", ModelEvalLead>;
}

export interface EvaluationResponse {
  offline_validation_notice: string;
  selected_model: string;
  eval_window_count: number;
  shock_window_count: number;
  val_date_range: string;
  stride_days: number;
  csi_aggregation_note: string;
  models: Record<string, ModelEvaluationEntry>;
  v3_summary: Record<string, unknown> | null;
  v3_latency_ms: { mean: number; p95: number; max: number } | null;
  known_limitations: string[];
}

export interface ForecastExecutionMeta {
  presetId: string;
  presetLabel: string;
  sourceDate: string;
  steps: number;
  scenarioId: ScenarioId;
  scenarioName: string;
  completedAtIso: string;
  baselineInferenceMs: number;
  scenarioInferenceMs: number | null;
}

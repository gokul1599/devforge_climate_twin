import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { apiClient, ApiClientError, MonsoonApiClient } from "../services/api";
import {
  BackendStatus,
  ChannelId,
  EvaluationResponse,
  ForecastExecutionMeta,
  HistoricalPreset,
  ImpactsResponse,
  ProjectMeta,
  RegionId,
  ScenarioId,
} from "../types/climate";
import { NLAT, NLON } from "../utils/regions";

export interface WorkspaceState {
  status: BackendStatus | null;
  meta: ProjectMeta | null;
  presets: HistoricalPreset[];
  evaluation: EvaluationResponse | null;
  loadingBoot: boolean;
  bootError: string | null;
  presetError: string | null;
  evalError: string | null;

  selectedPresetId: string;
  selectedHorizon: number;
  selectedChannel: ChannelId;
  selectedScenario: ScenarioId;
  selectedRegion: RegionId;
  selectedDay: number; // 1-based

  baselineRollout: number[][][][] | null;
  scenarioRollout: number[][][][] | null;
  perturbationTensor: number[][][] | null;
  impacts: ImpactsResponse | null;
  lastExecution: ForecastExecutionMeta | null;

  isSimulating: boolean;
  simError: string | null;
}

export function subtractRollouts(
  scenario: number[][][][] | null,
  baseline: number[][][][] | null
): number[][][][] | null {
  if (!scenario || !baseline || scenario.length !== baseline.length) return null;
  return scenario.map((dayArr, d) =>
    dayArr.map((chArr, ch) =>
      chArr.map((rowArr, i) =>
        rowArr.map((val, j) => val - baseline[d][ch][i][j])
      )
    )
  );
}

export function extractSlice2d(
  rollout: number[][][][] | null,
  dayOneBased: number,
  channelIndex: number
): number[][] | null {
  if (!rollout || rollout.length === 0) return null;
  const idx = Math.max(0, Math.min(rollout.length - 1, dayOneBased - 1));
  const frame = rollout[idx];
  if (!frame || !frame[channelIndex] || frame[channelIndex].length !== NLAT) return null;
  if (frame[channelIndex][0]?.length !== NLON) return null;
  return frame[channelIndex];
}

export function useMonsoonWorkspace(client: MonsoonApiClient = apiClient) {
  const [state, setState] = useState<WorkspaceState>({
    status: null,
    meta: null,
    presets: [],
    evaluation: null,
    loadingBoot: true,
    bootError: null,
    presetError: null,
    evalError: null,
    selectedPresetId: "",
    selectedHorizon: 10,
    selectedChannel: "tp",
    selectedScenario: "warm_bay_of_bengal",
    selectedRegion: "all_india",
    selectedDay: 1,
    baselineRollout: null,
    scenarioRollout: null,
    perturbationTensor: null,
    impacts: null,
    lastExecution: null,
    isSimulating: false,
    simError: null,
  });

  const activeSimRef = useRef(false);
  const simCounterRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);

  const loadWorkspace = useCallback(async () => {
    setState((prev) => ({
      ...prev,
      loadingBoot: true,
      bootError: null,
      presetError: null,
      evalError: null,
    }));

    const [statusRes, metaRes, presetsRes, evalRes] = await Promise.allSettled([
      client.getStatus(),
      client.getMeta(),
      client.getPresets(),
      client.getEvaluation(),
    ]);

    const status = statusRes.status === "fulfilled" ? statusRes.value : null;
    const meta = metaRes.status === "fulfilled" ? metaRes.value : null;
    const presets = presetsRes.status === "fulfilled" ? presetsRes.value.presets : [];
    const evaluation = evalRes.status === "fulfilled" ? evalRes.value : null;

    let bootError: string | null = null;
    if (statusRes.status === "rejected") {
      bootError =
        statusRes.reason instanceof Error ? statusRes.reason.message : "Backend connection failed";
    } else if (status && !status.ready) {
      bootError = status.startup_error || "Model not ready on backend";
    } else if (metaRes.status === "rejected") {
      bootError = metaRes.reason instanceof Error ? metaRes.reason.message : "Failed to load metadata";
    }

    const presetError =
      presetsRes.status === "rejected"
        ? presetsRes.reason instanceof ApiClientError
          ? `Preset unavailable (${presetsRes.reason.status ?? "network"}): ${presetsRes.reason.message}`
          : String(presetsRes.reason)
        : presets.length === 0
          ? "No historical presets returned by backend."
          : null;

    const evalError =
      evalRes.status === "rejected"
        ? evalRes.reason instanceof Error
          ? evalRes.reason.message
          : "Evaluation metrics unavailable"
        : null;

    setState((prev) => ({
      ...prev,
      status,
      meta,
      presets,
      evaluation,
      loadingBoot: false,
      bootError,
      presetError,
      evalError,
      selectedPresetId: prev.selectedPresetId || presets[0]?.id || "",
    }));
  }, [client]);

  useEffect(() => {
    void loadWorkspace();
    return () => {
      abortRef.current?.abort();
    };
  }, [loadWorkspace]);

  const activePreset = useMemo(
    () => state.presets.find((p) => p.id === state.selectedPresetId) ?? state.presets[0] ?? null,
    [state.presets, state.selectedPresetId]
  );

  const runSimulation = useCallback(async () => {
    if (activeSimRef.current) return;
    if (!activePreset) {
      setState((prev) => ({
        ...prev,
        simError: "Cannot run simulation: no verified historical preset loaded.",
      }));
      return;
    }
    if (!state.status?.ready) {
      setState((prev) => ({
        ...prev,
        simError: "Backend model is not ready. Check /api/status before simulating.",
      }));
      return;
    }

    activeSimRef.current = true;
    simCounterRef.current += 1;
    const reqId = simCounterRef.current;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    const steps = state.selectedHorizon;
    const scenarioId = state.selectedScenario;
    const scenarioName =
      state.meta?.scenarios.find((s) => s.id === scenarioId)?.name ?? scenarioId;

    setState((prev) => ({ ...prev, isSimulating: true, simError: null }));

    try {
      // 1. Always execute baseline rollout from the real loaded model via POST /simulate
      const baseRes = await client.simulate(
        {
          init_states: activePreset.init_states,
          doy_sincos: activePreset.doy_sincos,
          steps,
          perturbation: null,
        },
        controller.signal
      );

      let scenarioRes = baseRes;
      let pertTensor: number[][][] | null = null;

      if (scenarioId !== "normal_baseline") {
        const pertRes = await client.buildPerturbation(
          scenarioId,
          activePreset.init_states,
          controller.signal
        );
        pertTensor = pertRes.perturbation;
        scenarioRes = await client.simulate(
          {
            init_states: activePreset.init_states,
            doy_sincos: activePreset.doy_sincos,
            steps,
            perturbation: pertTensor,
          },
          controller.signal
        );
      }

      const impactsRes = await client.computeImpacts(
        scenarioRes.rollout,
        scenarioId === "normal_baseline" ? null : baseRes.rollout,
        controller.signal
      );

      if (reqId !== simCounterRef.current) return;

      setState((prev) => ({
        ...prev,
        isSimulating: false,
        simError: null,
        baselineRollout: baseRes.rollout,
        scenarioRollout: scenarioRes.rollout,
        perturbationTensor: pertTensor,
        impacts: impactsRes,
        selectedDay: Math.min(prev.selectedDay, steps),
        lastExecution: {
          presetId: activePreset.id,
          presetLabel: activePreset.label,
          sourceDate: activePreset.source_date,
          steps,
          scenarioId,
          scenarioName,
          completedAtIso: new Date().toISOString(),
          baselineInferenceMs: baseRes.inference_ms,
          scenarioInferenceMs: scenarioId === "normal_baseline" ? null : scenarioRes.inference_ms,
        },
      }));
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      if (reqId !== simCounterRef.current) return;
      const msg = err instanceof Error ? err.message : "Simulation request failed";
      setState((prev) => ({
        ...prev,
        isSimulating: false,
        simError: msg,
      }));
    } finally {
      activeSimRef.current = false;
    }
  }, [activePreset, client, state.meta?.scenarios, state.selectedHorizon, state.selectedScenario, state.status?.ready]);

  const isStale = useMemo(() => {
    if (!state.lastExecution) return false;
    return (
      state.lastExecution.presetId !== (activePreset?.id ?? state.selectedPresetId) ||
      state.lastExecution.steps !== state.selectedHorizon ||
      state.lastExecution.scenarioId !== state.selectedScenario
    );
  }, [activePreset?.id, state.lastExecution, state.selectedHorizon, state.selectedPresetId, state.selectedScenario]);

  const activeRollout = state.scenarioRollout ?? state.baselineRollout;
  const diffRollout = useMemo(
    () =>
      state.lastExecution?.scenarioId && state.lastExecution.scenarioId !== "normal_baseline"
        ? subtractRollouts(state.scenarioRollout, state.baselineRollout)
        : null,
    [state.baselineRollout, state.lastExecution?.scenarioId, state.scenarioRollout]
  );

  return {
    state,
    activePreset,
    activeRollout,
    diffRollout,
    isStale,
    reloadWorkspace: loadWorkspace,
    runSimulation,
    setPresetId: (id: string) => setState((prev) => ({ ...prev, selectedPresetId: id })),
    setHorizon: (steps: number) =>
      setState((prev) => ({
        ...prev,
        selectedHorizon: steps,
        selectedDay: Math.min(prev.selectedDay, steps),
      })),
    setChannel: (ch: ChannelId) => setState((prev) => ({ ...prev, selectedChannel: ch })),
    setScenario: (sc: ScenarioId) => setState((prev) => ({ ...prev, selectedScenario: sc })),
    setRegion: (reg: RegionId) => setState((prev) => ({ ...prev, selectedRegion: reg })),
    setDay: (day: number) =>
      setState((prev) => ({
        ...prev,
        selectedDay: Math.max(1, Math.min(prev.lastExecution?.steps ?? prev.selectedHorizon, day)),
      })),
  };
}

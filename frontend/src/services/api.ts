import {
  BackendStatus,
  EvaluationResponse,
  ImpactsResponse,
  PresetsResponse,
  ProjectMeta,
  ScenarioId,
  SimulateResponse,
} from "../types/climate";

export const DEFAULT_API_BASE = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "") || "http://localhost:8000";

export class ApiClientError extends Error {
  readonly status: number | null;
  readonly endpoint: string;

  constructor(message: string, endpoint: string, status: number | null = null) {
    super(message);
    this.name = "ApiClientError";
    this.endpoint = endpoint;
    this.status = status;
  }
}

async function requestJson<T>(
  baseUrl: string,
  path: string,
  init?: RequestInit & { signal?: AbortSignal }
): Promise<T> {
  const url = `${baseUrl}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network connection failed";
    throw new ApiClientError(`Unable to reach backend (${msg})`, path, null);
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }

  if (!response.ok) {
    const detail =
      body && typeof body === "object" && "detail" in body && typeof (body as { detail: unknown }).detail === "string"
        ? (body as { detail: string }).detail
        : `Request failed with HTTP ${response.status}`;
    throw new ApiClientError(detail, path, response.status);
  }

  if (body === null || typeof body !== "object") {
    throw new ApiClientError("Invalid non-object JSON response from backend", path, response.status);
  }

  return body as T;
}

export class MonsoonApiClient {
  readonly baseUrl: string;

  constructor(baseUrl = DEFAULT_API_BASE) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  async postHealth(signal?: AbortSignal): Promise<{ status: string; model_name: string }> {
    return requestJson(this.baseUrl, "/health", { method: "POST", signal });
  }

  async getStatus(signal?: AbortSignal): Promise<BackendStatus> {
    return requestJson(this.baseUrl, "/api/status", { method: "GET", signal });
  }

  async getMeta(signal?: AbortSignal): Promise<ProjectMeta> {
    return requestJson(this.baseUrl, "/api/meta", { method: "GET", signal });
  }

  async getPresets(signal?: AbortSignal): Promise<PresetsResponse> {
    return requestJson(this.baseUrl, "/api/presets", { method: "GET", signal });
  }

  async getEvaluation(signal?: AbortSignal): Promise<EvaluationResponse> {
    return requestJson(this.baseUrl, "/api/evaluation", { method: "GET", signal });
  }

  async buildPerturbation(
    scenarioId: ScenarioId,
    initStates: number[][][][],
    signal?: AbortSignal
  ): Promise<{ scenario_id: string; perturbation: number[][][] | null }> {
    return requestJson(this.baseUrl, "/api/perturbation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ scenario_id: scenarioId, init_states: initStates }),
      signal,
    });
  }

  async simulate(
    payload: {
      init_states: number[][][][];
      doy_sincos: [number, number];
      steps: number;
      perturbation: number[][][] | null;
    },
    signal?: AbortSignal
  ): Promise<SimulateResponse> {
    const res = await requestJson<SimulateResponse>(this.baseUrl, "/simulate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal,
    });
    if (!Array.isArray(res.rollout) || res.rollout.length !== payload.steps || typeof res.inference_ms !== "number") {
      throw new ApiClientError("Malformed rollout response dimensions from /simulate", "/simulate", 200);
    }
    return res;
  }

  async computeImpacts(
    rollout: number[][][][],
    baselineRollout: number[][][][] | null = null,
    signal?: AbortSignal
  ): Promise<ImpactsResponse> {
    return requestJson(this.baseUrl, "/api/impacts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ rollout, baseline_rollout: baselineRollout }),
      signal,
    });
  }
}

export const apiClient = new MonsoonApiClient();

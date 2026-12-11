/**
 * Centralized HTTP client for the CacheScope Java backend.
 *
 * All endpoints and error formats are documented in INTEGRATION.md.
 * Base URL defaults to http://127.0.0.1:8080/api and can be overridden
 * using VITE_API_BASE_URL in ui/.env.
 */

const DEFAULT_API_BASE_URL = 'http://127.0.0.1:8080/api';

export function getApiBaseUrl() {
  const configured = import.meta.env.VITE_API_BASE_URL;
  const base = configured && configured.trim() ? configured.trim() : DEFAULT_API_BASE_URL;
  return base.replace(/\/+$/, '');
}

export class ApiError extends Error {
  constructor(message, { status = 0, isNetworkError = false } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isNetworkError = isNetworkError;
  }
}

/**
 * Low-level fetch wrapper that parses JSON and extracts backend {"error": "..."} messages.
 */
async function requestJson(path, options = {}) {
  const url = `${getApiBaseUrl()}${path}`;
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.headers || {}),
      },
    });
  } catch (err) {
    throw new ApiError(
      `Cannot reach CacheScope backend at ${getApiBaseUrl()}. Make sure the Java server is running.`,
      { status: 0, isNetworkError: true }
    );
  }

  let data = null;
  try {
    const text = await response.text();
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }

  if (!response.ok) {
    const backendMessage = data && typeof data.error === 'string' ? data.error : null;
    const message = backendMessage || `Request failed with HTTP ${response.status}`;
    throw new ApiError(message, { status: response.status, isNetworkError: false });
  }

  return data;
}

/** GET /api/health — check whether the backend is reachable */
export function checkHealth() {
  return requestJson('/health');
}

/** GET /api/options — fetch policies, workload types, defaults, limits, and example request */
export function fetchOptions() {
  return requestJson('/options');
}

/** POST /api/validate — validate a benchmark request without executing it */
export function validateRequest(benchmarkRequest) {
  return requestJson('/validate', {
    method: 'POST',
    body: JSON.stringify(benchmarkRequest),
  });
}

/** POST /api/run — run a small benchmark synchronously (blocks until complete) */
export function runBenchmarkSync(benchmarkRequest) {
  return requestJson('/run', {
    method: 'POST',
    body: JSON.stringify(benchmarkRequest),
  });
}

/** POST /api/jobs — start a background benchmark job (returns 202 + Job object) */
export function submitJob(benchmarkRequest) {
  return requestJson('/jobs', {
    method: 'POST',
    body: JSON.stringify(benchmarkRequest),
  });
}

/** GET /api/jobs/{id} — poll current job status, progress (0..1), and currentRun */
export function getJobStatus(jobId) {
  return requestJson(`/jobs/${encodeURIComponent(jobId)}`);
}

/** GET /api/jobs/{id}/report — fetch the final report once status === 'COMPLETED' */
export function getJobReport(jobId) {
  return requestJson(`/jobs/${encodeURIComponent(jobId)}/report`);
}

/** DELETE /api/jobs/{id} — request cancellation of a queued or running job */
export function cancelJob(jobId) {
  return requestJson(`/jobs/${encodeURIComponent(jobId)}`, {
    method: 'DELETE',
  });
}


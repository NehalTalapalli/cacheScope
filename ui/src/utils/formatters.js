/**
 * Formatting helpers for percentages, counts, timings, and null-safe display.
 */

export function formatPercent(ratio, decimals = 2) {
  if (ratio === null || ratio === undefined || Number.isNaN(ratio)) {
    return '—';
  }
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatNumber(value, decimals = 0) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  return Number(value).toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function formatOpsPerSec(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)}M ops/s`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(1)}K ops/s`;
  }
  return `${value.toFixed(0)} ops/s`;
}

export function formatNanos(value) {
  if (value === null || value === undefined || Number.isNaN(value)) {
    return '—';
  }
  if (value >= 1_000_000) {
    return `${(value / 1_000_000).toFixed(2)} ms`;
  }
  if (value >= 1_000) {
    return `${(value / 1_000).toFixed(2)} µs`;
  }
  return `${value.toFixed(1)} ns`;
}

export function formatDurationMs(ms) {
  if (ms === null || ms === undefined || Number.isNaN(ms)) {
    return '—';
  }
  if (ms < 1000) {
    return `${ms} ms`;
  }
  return `${(ms / 1000).toFixed(2)} s`;
}


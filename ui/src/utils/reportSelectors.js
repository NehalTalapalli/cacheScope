/**
 * Pure selector functions that read from the backend Report JSON.
 *
 * IMPORTANT: Per INTEGRATION.md, comparison charts read directly from `report.aggregates`
 * (pre-averaged by the Java backend) rather than recalculating averages in React.
 * Null values are preserved as `null` so charts render missing data as gaps rather than 0.
 */

function isFiniteNumber(val) {
  return typeof val === 'number' && Number.isFinite(val);
}

function toPercentValue(ratio) {
  if (!isFiniteNumber(ratio)) return null;
  return Number((ratio * 100).toFixed(4));
}

function roundValue(val, decimals = 2) {
  if (!isFiniteNumber(val)) return null;
  return Number(val.toFixed(decimals));
}

/**
 * Computes top-level overview metrics from an active backend or sample report.
 */
export function getOverviewMetrics(report) {
  if (!report) return null;

  const aggregates = Array.isArray(report.aggregates) ? report.aggregates : [];
  const runs = Array.isArray(report.runs) ? report.runs : [];
  const workloads = Array.isArray(report.workloads) ? report.workloads : [];
  const winners = Array.isArray(report.winners) ? report.winners : [];

  const totalRequests = runs.reduce((sum, r) => sum + (r.requestCount || 0), 0);
  const totalGets = workloads.reduce((sum, w) => sum + (w.gets || 0), 0);
  const capacities = report.request?.capacities || [];
  const policies = report.request?.policies || [];

  const validHitRates = aggregates
    .map((a) => a.hitRate?.mean)
    .filter(isFiniteNumber);
  const avgHitRate =
    validHitRates.length > 0
      ? validHitRates.reduce((s, v) => s + v, 0) / validHitRates.length
      : null;

  const validMisses = runs.map((r) => r.misses).filter(isFiniteNumber);
  const avgMisses =
    validMisses.length > 0
      ? validMisses.reduce((s, v) => s + v, 0) / validMisses.length
      : null;

  const validEvictions = aggregates
    .map((a) => a.evictions?.mean)
    .filter(isFiniteNumber);
  const avgEvictions =
    validEvictions.length > 0
      ? validEvictions.reduce((s, v) => s + v, 0) / validEvictions.length
      : null;

  // Determine best-performing policy across all (workload, capacity) winners
  const winCounts = {};
  for (const w of winners) {
    for (const p of w.bestPolicies || []) {
      winCounts[p] = (winCounts[p] || 0) + 1;
    }
  }

  let bestPolicyLabel = '—';
  let bestPolicyDetail = '';
  const winEntries = Object.entries(winCounts).sort((a, b) => b[1] - a[1]);
  if (winEntries.length > 0 && totalGets > 0) {
    const topWins = winEntries[0][1];
    const tiedTop = winEntries.filter(([, count]) => count === topWins).map(([p]) => p);
    bestPolicyLabel = tiedTop.join(' / ');
    bestPolicyDetail = `Won ${topWins} of ${winners.length} benchmark cell${winners.length === 1 ? '' : 's'}`;
  } else if (totalGets === 0 && workloads.length > 0) {
    bestPolicyLabel = 'N/A';
    bestPolicyDetail = 'No GET requests (readRatio = 0)';
  }

  return {
    totalRequests,
    totalGets,
    capacities,
    policies,
    totalRuns: report.totalRuns ?? runs.length,
    repetitions: report.request?.repetitions ?? 1,
    workloadCount: workloads.length,
    bestPolicyLabel,
    bestPolicyDetail,
    avgHitRate,
    avgMisses,
    avgEvictions,
    hasNoGets: workloads.length > 0 && totalGets === 0,
  };
}

/**
 * Builds grouped bar chart rows for a single capacity across all workloads.
 * metricKey: 'hitRate' | 'evictions' | 'throughputOpsPerSec' | 'avgNanosPerRequest'
 * asPercent: true for hitRate (0..1 -> 0..100)
 */
export function buildGroupedByWorkloadData(
  report,
  selectedCapacity,
  metricKey,
  { asPercent = false } = {}
) {
  if (!report || !Array.isArray(report.aggregates)) return [];

  const rowsByWorkload = new Map();
  const filtered = report.aggregates.filter((a) => a.capacity === selectedCapacity);

  for (const agg of filtered) {
    if (!rowsByWorkload.has(agg.workloadLabel)) {
      rowsByWorkload.set(agg.workloadLabel, {
        workloadLabel: agg.workloadLabel,
        sweepValue: agg.sweepValue,
      });
    }
    const row = rowsByWorkload.get(agg.workloadLabel);
    const stat = agg[metricKey];
    const rawMean = stat?.mean;
    const rawStd = stat?.stddev;

    row[agg.policy] = asPercent ? toPercentValue(rawMean) : roundValue(rawMean, 2);
    row[`${agg.policy}_stddev`] = asPercent ? toPercentValue(rawStd) : roundValue(rawStd, 2);
    row[`${agg.policy}_min`] = asPercent ? toPercentValue(stat?.min) : roundValue(stat?.min, 2);
    row[`${agg.policy}_max`] = asPercent ? toPercentValue(stat?.max) : roundValue(stat?.max, 2);
  }

  return Array.from(rowsByWorkload.values());
}

/**
 * Builds line chart data for Hit Rate vs Cache Capacity for a given workload.
 */
export function buildCapacityCurveData(report, selectedWorkloadLabel) {
  if (!report || !Array.isArray(report.aggregates)) return [];

  const rowsByCapacity = new Map();
  const filtered = report.aggregates.filter(
    (a) => a.workloadLabel === selectedWorkloadLabel
  );

  for (const agg of filtered) {
    if (!rowsByCapacity.has(agg.capacity)) {
      rowsByCapacity.set(agg.capacity, { capacity: agg.capacity });
    }
    const row = rowsByCapacity.get(agg.capacity);
    row[agg.policy] = toPercentValue(agg.hitRate?.mean);
    row[`${agg.policy}_stddev`] = toPercentValue(agg.hitRate?.stddev);
  }

  return Array.from(rowsByCapacity.values()).sort((a, b) => a.capacity - b.capacity);
}

/**
 * Builds line chart data for Hit Rate vs Swept Setting (when report.request.sweep is present).
 */
export function buildSweepCurveData(report, selectedCapacity) {
  if (!report || !report.request?.sweep || !Array.isArray(report.aggregates)) {
    return [];
  }

  const rowsBySweep = new Map();
  const filtered = report.aggregates.filter(
    (a) => a.capacity === selectedCapacity && a.sweepValue !== null && a.sweepValue !== undefined
  );

  for (const agg of filtered) {
    if (!rowsBySweep.has(agg.sweepValue)) {
      rowsBySweep.set(agg.sweepValue, {
        sweepValue: agg.sweepValue,
        workloadLabel: agg.workloadLabel,
      });
    }
    const row = rowsBySweep.get(agg.sweepValue);
    row[agg.policy] = toPercentValue(agg.hitRate?.mean);
    row[`${agg.policy}_stddev`] = toPercentValue(agg.hitRate?.stddev);
  }

  return Array.from(rowsBySweep.values()).sort((a, b) => a.sweepValue - b.sweepValue);
}

/**
 * Builds Adaptation Over Time data from aggregate.meanTimeline.
 * Null points stay null so Recharts renders gaps rather than dropping to 0.
 */
export function buildAdaptationTimelineData(
  report,
  selectedWorkloadLabel,
  selectedCapacity,
  metricField = 'windowHitRate'
) {
  if (!report || !Array.isArray(report.aggregates)) return [];

  const matchingAggs = report.aggregates.filter(
    (a) => a.workloadLabel === selectedWorkloadLabel && a.capacity === selectedCapacity
  );

  const rowsByIndex = new Map();
  for (const agg of matchingAggs) {
    const timeline = Array.isArray(agg.meanTimeline) ? agg.meanTimeline : [];
    for (const pt of timeline) {
      if (!rowsByIndex.has(pt.requestIndex)) {
        rowsByIndex.set(pt.requestIndex, { requestIndex: pt.requestIndex });
      }
      const row = rowsByIndex.get(pt.requestIndex);
      row[agg.policy] = toPercentValue(pt[metricField]);
    }
  }

  return Array.from(rowsByIndex.values()).sort((a, b) => a.requestIndex - b.requestIndex);
}

/**
 * Returns the WorkloadSummary (including topKeys) for the selected workload label.
 */
export function getWorkloadSummary(report, selectedWorkloadLabel) {
  if (!report || !Array.isArray(report.workloads)) return null;
  return report.workloads.find((w) => w.label === selectedWorkloadLabel) || report.workloads[0] || null;
}


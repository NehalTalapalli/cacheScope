import React, { useEffect, useState } from 'react';
import { formatDurationMs, formatNumber } from '../utils/formatters';
import { getOverviewMetrics } from '../utils/reportSelectors';
import HitRateChart from './HitRateChart';
import CapacityCurveChart from './CapacityCurveChart';
import EvictionsChart from './EvictionsChart';
import ThroughputLatencyCharts from './ThroughputLatencyCharts';
import AdaptationTimelineChart from './AdaptationTimelineChart';
import WinnerSummary from './WinnerSummary';
import TopKeysChart from './TopKeysChart';
import RunDetailsModal from './RunDetailsModal';

/**
 * Main Radiology Cache Performance Analytics module:
 * - Shows report metadata labels (study workload, capacity, policy, repetitions)
 * - Offers JSON download, Rerun Benchmark, Load Config into Form, and View Run Details
 * - Provides capacity & study workload selectors for all visualizations
 */
export default function ResultsSection({
  report,
  isSampleMode,
  backendOnline,
  isRunning,
  onRerunRequest,
  onLoadRequestIntoForm,
}) {
  const workloads = report?.workloads || [];
  const capacities = report?.request?.capacities || [];
  const policies = report?.request?.policies || [];

  const [selectedCapacity, setSelectedCapacity] = useState(capacities[0] ?? 0);
  const [selectedWorkload, setSelectedWorkload] = useState(workloads[0]?.label ?? '');
  const [showDetails, setShowDetails] = useState(false);

  // Sync selectors whenever a new report arrives
  useEffect(() => {
    if (!report) return;
    const caps = report.request?.capacities || [];
    const wls = report.workloads || [];
    if (caps.length > 0) setSelectedCapacity(caps[0]);
    if (wls.length > 0) setSelectedWorkload(wls[0].label);
  }, [report]);

  if (!report) return null;

  const overview = getOverviewMetrics(report);

  function handleDownloadJson() {
    const jsonText = JSON.stringify(report, null, 2);
    const blob = new Blob([jsonText], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const stamp = (report.startedAt || 'report').replace(/[:.]/g, '-');
    link.href = url;
    link.download = `cachescope-report-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="card" aria-labelledby="results-heading">
      <div className="card-header">
        <div>
          <h2 id="results-heading" className="card-title">
            Cache Performance Analytics
          </h2>
          <p className="card-subtitle">
            Policies: <strong>{policies.join(', ')}</strong> · Cached Capacities:{' '}
            <strong>{capacities.join(', ')}</strong> · Study Workloads:{' '}
            <strong>{workloads.map((w) => w.label).join(', ')}</strong> · Repetitions:{' '}
            <strong>{report.request?.repetitions ?? 1}</strong> · Duration:{' '}
            <strong>{formatDurationMs(report.durationMillis)}</strong>
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => setShowDetails(true)}
          >
            View Details ({formatNumber(report.totalRuns)} runs)
          </button>
          <button type="button" className="btn btn-sm" onClick={handleDownloadJson}>
            Download Report JSON
          </button>
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => onLoadRequestIntoForm(report.request)}
            disabled={isRunning}
          >
            Load Config into Form
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary"
            onClick={() => onRerunRequest(report.request)}
            disabled={!backendOnline || isRunning}
            title={
              backendOnline
                ? 'Rerun this exact report.request against the live backend'
                : 'Backend must be online to rerun'
            }
          >
            Rerun Benchmark
          </button>
        </div>
      </div>

      {isSampleMode && (
        <div className="banner warning" style={{ marginBottom: 16 }}>
          <span>
            <strong>Sample Simulation Notice:</strong> You are currently inspecting bundled sample
            report data, not a live run from your Java simulator backend.
          </span>
        </div>
      )}

      {overview?.hasNoGets && (
        <div className="banner info" style={{ marginBottom: 16 }}>
          <span>
            <strong>Archive ingestion only (readRatio = 0):</strong> There were 0 study retrieval
            (GET) requests, so hit rate is 0% (no cache lookups occurred). Check Study Cache
            Evictions and Retrieval Throughput below.
          </span>
        </div>
      )}

      {/* Filter Controls for Diagnostic Charts */}
      <div className="controls-bar">
        <div className="controls-group">
          <div className="field" style={{ minWidth: 185 }}>
            <label htmlFor="chart-capacity-select">
              Cached Study Capacity (Comparison)
            </label>
            <select
              id="chart-capacity-select"
              value={selectedCapacity}
              onChange={(e) => setSelectedCapacity(Number(e.target.value))}
            >
              {capacities.map((c) => (
                <option key={c} value={c}>
                  Capacity {c} studies
                </option>
              ))}
            </select>
          </div>

          <div className="field" style={{ minWidth: 240 }}>
            <label htmlFor="chart-workload-select">
              Study Workload (Capacity Curve, Adaptation &amp; Top Studies)
            </label>
            <select
              id="chart-workload-select"
              value={selectedWorkload}
              onChange={(e) => setSelectedWorkload(e.target.value)}
            >
              {workloads.map((w) => (
                <option key={w.label} value={w.label}>
                  {w.label} ({w.config?.type})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          {policies.map((p) => (
            <span key={p} className={`policy-badge ${p}`}>
              {p}
            </span>
          ))}
        </div>
      </div>

      {/* All Visualizations */}
      <div className="charts-grid">
        <HitRateChart report={report} selectedCapacity={selectedCapacity} />
        <CapacityCurveChart
          report={report}
          selectedWorkload={selectedWorkload}
          selectedCapacity={selectedCapacity}
        />
        <EvictionsChart report={report} selectedCapacity={selectedCapacity} />
        <WinnerSummary report={report} />
        <ThroughputLatencyCharts report={report} selectedCapacity={selectedCapacity} />
        <AdaptationTimelineChart
          report={report}
          selectedWorkload={selectedWorkload}
          selectedCapacity={selectedCapacity}
        />
        <TopKeysChart report={report} selectedWorkload={selectedWorkload} />
      </div>

      {showDetails && (
        <RunDetailsModal report={report} onClose={() => setShowDetails(false)} />
      )}
    </section>
  );
}

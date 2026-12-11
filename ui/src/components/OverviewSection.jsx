import React from 'react';
import { getOverviewMetrics } from '../utils/reportSelectors';
import { formatNumber, formatPercent } from '../utils/formatters';

/**
 * Dashboard Overview module:
 * - Explains CacheScope in an e-commerce catalog context
 * - Shows the Cache Hit Rate formula
 * - Displays summary KPIs strictly from the active report (never invented)
 */
export default function OverviewSection({ report, isSampleMode }) {
  const metrics = getOverviewMetrics(report);

  return (
    <section className="card" aria-labelledby="overview-heading">
      <div className="card-header">
        <div>
          <h2 id="overview-heading" className="card-title">
            Dashboard Overview
          </h2>
          <p className="card-subtitle">
            Analyze how cache eviction policies behave under high-traffic e-commerce product requests.
          </p>
        </div>
        {report && (
          <span className={`policy-badge ${isSampleMode ? 'FIFO' : 'LFU'}`}>
            {isSampleMode ? 'Sample / Mock Data' : 'Live Backend Report'}
          </span>
        )}
      </div>

      <div className="overview-top">
        <div>
          <p style={{ marginTop: 0, color: 'var(--text-secondary)', fontSize: '0.92rem' }}>
            High-traffic storefronts like Amazon or Flipkart cannot keep every product record in fast
            in-memory cache. <strong>CacheScope</strong> benchmarks three eviction policies —{' '}
            <span className="policy-badge LRU">LRU</span>{' '}
            <span className="policy-badge LFU">LFU</span>{' '}
            <span className="policy-badge FIFO">FIFO</span> — on identical workloads so you can
            measure hit rates, evictions, adaptation to shifting trends, and runtime speed.
          </p>
        </div>

        <div className="formula-box">
          <div className="formula-label">Cache Hit Rate Formula</div>
          <div className="formula-text mono">
            Hit Rate = (Cache Hits / Total GET Requests) × 100
          </div>
          <p style={{ margin: '6px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Higher hit rates mean fewer expensive database or catalog origin lookups.
          </p>
        </div>
      </div>

      {!metrics ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text-primary)' }}>
            No benchmark report loaded yet
          </p>
          <p style={{ margin: 0, fontSize: '0.86rem' }}>
            Configure a benchmark below and click <strong>Run Benchmark</strong> against the Java API,
            or click <strong>Load Sample Report</strong> in the header to explore sample results.
          </p>
        </div>
      ) : (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Total Requests</div>
            <div className="kpi-value">{formatNumber(metrics.totalRequests)}</div>
            <div className="kpi-note">
              Across {metrics.workloadCount} workload{metrics.workloadCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cache Capacity</div>
            <div className="kpi-value">
              {metrics.capacities.length > 0 ? metrics.capacities.join(', ') : '—'}
            </div>
            <div className="kpi-note">
              {metrics.capacities.length} size{metrics.capacities.length === 1 ? '' : 's'} tested
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Benchmark Runs</div>
            <div className="kpi-value">{formatNumber(metrics.totalRuns)}</div>
            <div className="kpi-note">
              {metrics.repetitions} repetition{metrics.repetitions === 1 ? '' : 's'} per combo
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Best-Performing Policy</div>
            <div className="kpi-value" style={{ color: 'var(--accent)' }}>
              {metrics.bestPolicyLabel}
            </div>
            <div className="kpi-note">{metrics.bestPolicyDetail || 'From backend winners'}</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Average Hit Rate</div>
            <div className="kpi-value">{formatPercent(metrics.avgHitRate)}</div>
            <div className="kpi-note">Mean across all aggregates</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Average Misses</div>
            <div className="kpi-value">{formatNumber(metrics.avgMisses, 1)}</div>
            <div className="kpi-note">Mean misses per run</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Average Evictions</div>
            <div className="kpi-value">{formatNumber(metrics.avgEvictions, 1)}</div>
            <div className="kpi-note">Mean across all aggregates</div>
          </div>
        </div>
      )}
    </section>
  );
}


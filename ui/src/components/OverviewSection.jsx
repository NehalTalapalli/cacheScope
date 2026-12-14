import React from 'react';
import { getOverviewMetrics } from '../utils/reportSelectors';
import { formatNumber, formatPercent } from '../utils/formatters';

/**
 * Workstation Overview module:
 * - Explains CacheScope in a PACS medical radiology image retrieval context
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
            Radiology Cache Workstation Overview
          </h2>
          <p className="card-subtitle">
            Simulate PACS image retrieval traffic across synthetic CT, MRI, and X-ray studies.
          </p>
        </div>
        {report && (
          <span className={`policy-badge ${isSampleMode ? 'FIFO' : 'LFU'}`}>
            {isSampleMode ? 'Sample Simulation Data' : 'Live Backend Report'}
          </span>
        )}
      </div>

      <div className="overview-top">
        <div>
          <p style={{ marginTop: 0, color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
            Hospital Picture Archiving and Communication Systems (PACS) retrieve imaging studies —{' '}
            <span className="modality-badge ct">CT</span>{' '}
            <span className="modality-badge mri">MRI</span>{' '}
            <span className="modality-badge xray">X-Ray</span> — as radiologists review prior
            scans, revisit patient follow-ups, and switch between clinical departments.{' '}
            <strong>CacheScope</strong> benchmarks{' '}
            <span className="policy-badge LRU">LRU</span>{' '}
            <span className="policy-badge LFU">LFU</span>{' '}
            <span className="policy-badge FIFO">FIFO</span> on identical synthetic request streams
            to evaluate hit ratios, archive misses, study evictions, and retrieval latency.
          </p>
          <p className="workstation-note">
            <strong>Simulation Notice:</strong> CacheScope is a cache policy benchmarking simulator
            using synthetic workloads only. It is not a clinical PACS, DICOM viewer, or diagnostic
            application.
          </p>
        </div>

        <div className="formula-box">
          <div className="formula-label">PACS Cache Hit Rate Formula</div>
          <div className="formula-text mono">
            Hit Rate = (Cache Hits / Total GET Requests) × 100
          </div>
          <p style={{ margin: '8px 0 0', fontSize: '0.78rem', color: 'var(--text-secondary)' }}>
            Higher hit rates reduce slow archive storage fetches when radiologists re-open active
            patient studies.
          </p>
        </div>
      </div>

      {!metrics ? (
        <div className="empty-state">
          <p style={{ margin: '0 0 6px', fontWeight: 600, color: 'var(--text-primary)' }}>
            No radiology cache simulation loaded yet
          </p>
          <p style={{ margin: 0, fontSize: '0.85rem' }}>
            Configure a study retrieval benchmark below and click <strong>Run Benchmark</strong>{' '}
            against the Java backend, or click <strong>Load Sample Report</strong> in the header to
            inspect sample simulation metrics.
          </p>
        </div>
      ) : (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Image Retrieval Requests</div>
            <div className="kpi-value">{formatNumber(metrics.totalRequests)}</div>
            <div className="kpi-note">
              Across {metrics.workloadCount} study workload{metrics.workloadCount === 1 ? '' : 's'}
            </div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cache Capacity</div>
            <div className="kpi-value">
              {metrics.capacities.length > 0 ? metrics.capacities.join(', ') : '—'}
            </div>
            <div className="kpi-note">
              {metrics.capacities.length} cache size{metrics.capacities.length === 1 ? '' : 's'}{' '}
              tested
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
            <div className="kpi-label">Average Cache Hit Rate</div>
            <div className="kpi-value">{formatPercent(metrics.avgHitRate)}</div>
            <div className="kpi-note">Mean across all aggregates</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Cache Misses</div>
            <div className="kpi-value">{formatNumber(metrics.avgMisses, 1)}</div>
            <div className="kpi-note">Mean misses per run</div>
          </div>

          <div className="kpi-card">
            <div className="kpi-label">Study Evictions</div>
            <div className="kpi-value">{formatNumber(metrics.avgEvictions, 1)}</div>
            <div className="kpi-note">Mean evictions across aggregates</div>
          </div>
        </div>
      )}
    </section>
  );
}

import React from 'react';
import { formatNanos, formatNumber, formatOpsPerSec, formatPercent } from '../utils/formatters';

/**
 * Modal showing raw individual runs (report.runs[]) and the exact report.request JSON.
 */
export default function RunDetailsModal({ report, onClose }) {
  if (!report) return null;

  const runs = Array.isArray(report.runs) ? report.runs : [];

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="details-modal-title">
      <div className="modal-panel">
        <div className="card-header">
          <div>
            <h3 id="details-modal-title" className="card-title">
              Radiology Cache Benchmark Details
            </h3>
            <p className="card-subtitle">
              Schema v{report.schemaVersion} · Started {report.startedAt} · {report.totalRuns} raw
              simulation runs
            </p>
          </div>
          <button type="button" className="btn btn-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <h4 style={{ margin: '12px 0 8px', fontSize: '0.92rem' }}>
          Individual Study Simulation Runs (<code>report.runs[]</code>)
        </h4>
        <div className="table-wrap" style={{ maxHeight: 320, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Rep</th>
                <th>Seed</th>
                <th>Study Workload</th>
                <th>Capacity</th>
                <th>Policy</th>
                <th>Cache Hits</th>
                <th>Cache Misses</th>
                <th>Evictions</th>
                <th>Hit Rate</th>
                <th>Throughput</th>
                <th>Access Latency</th>
              </tr>
            </thead>
            <tbody>
              {runs.map((r, idx) => (
                <tr key={idx}>
                  <td className="mono">{r.repetition + 1}</td>
                  <td className="mono">{r.seed}</td>
                  <td className="mono">{r.workloadLabel}</td>
                  <td className="mono">{r.capacity}</td>
                  <td>
                    <span className={`policy-badge ${r.policy}`}>{r.policy}</span>
                  </td>
                  <td className="mono">{formatNumber(r.hits)}</td>
                  <td className="mono">{formatNumber(r.misses)}</td>
                  <td className="mono">{formatNumber(r.evictions)}</td>
                  <td className="mono">{formatPercent(r.hitRate)}</td>
                  <td className="mono">{formatOpsPerSec(r.throughputOpsPerSec)}</td>
                  <td className="mono">{formatNanos(r.avgNanosPerRequest)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h4 style={{ margin: '18px 0 8px', fontSize: '0.92rem' }}>
          Resolved Benchmark Request JSON (<code>report.request</code>)
        </h4>
        <pre className="json-pre">{JSON.stringify(report.request, null, 2)}</pre>
      </div>
    </div>
  );
}

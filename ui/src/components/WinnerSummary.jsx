import React from 'react';
import { formatPercent } from '../utils/formatters';

/**
 * 7. Winner Summary
 * Displays the best policy for each (workload, capacity) pair directly from report.winners.
 */
export default function WinnerSummary({ report }) {
  const winners = Array.isArray(report.winners) ? report.winners : [];

  return (
    <div className="chart-card">
      <h3 className="card-title">Winner Summary</h3>
      <p className="card-subtitle">
        Highest mean hit rate per workload and cache capacity (from <code>winners[]</code>).
      </p>

      {winners.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          No winner records in report.
        </div>
      ) : (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Workload</th>
                <th>Capacity</th>
                <th>Best Policy</th>
                <th>Mean Hit Rate</th>
              </tr>
            </thead>
            <tbody>
              {winners.map((w, idx) => (
                <tr key={`${w.workloadLabel}-${w.capacity}-${idx}`}>
                  <td>
                    <span className="mono">{w.workloadLabel}</span>
                  </td>
                  <td className="mono">{w.capacity}</td>
                  <td>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {(w.bestPolicies || []).map((policy) => (
                        <span key={policy} className={`policy-badge ${policy}`}>
                          {policy}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="mono" style={{ fontWeight: 600 }}>
                    {formatPercent(w.bestMeanHitRate)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}


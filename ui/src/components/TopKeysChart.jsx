import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import { getWorkloadSummary } from '../utils/reportSelectors';
import { formatNumber } from '../utils/formatters';
import ChartTooltip from './ChartTooltip';

/**
 * 8. Top Requested Products
 * Displays workloads[].topKeys for the selected workload.
 */
export default function TopKeysChart({ report, selectedWorkload }) {
  const summary = getWorkloadSummary(report, selectedWorkload);
  const topKeys = summary?.topKeys || [];

  return (
    <div className="chart-card full-width">
      <h3 className="card-title">Top Requested Products ({selectedWorkload})</h3>
      <p className="card-subtitle">
        {summary
          ? `${formatNumber(summary.distinctKeys)} distinct keys · ${formatNumber(
              summary.gets
            )} GETs · ${formatNumber(summary.puts)} initial PUTs`
          : 'Most frequently accessed product keys in the workload.'}
      </p>

      {topKeys.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          No top keys recorded (set <code>topKeys &gt; 0</code> in Benchmark Settings).
        </div>
      ) : (
        <div className="overview-top" style={{ marginTop: 12, marginBottom: 0 }}>
          <div className="chart-container" style={{ height: 270, marginTop: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topKeys} margin={{ top: 12, right: 16, left: 0, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
                <XAxis
                  dataKey="key"
                  stroke="#94a3b8"
                  tick={{ fontSize: 11 }}
                  angle={-25}
                  textAnchor="end"
                  height={50}
                />
                <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => `${formatNumber(val)} requests`}
                    />
                  }
                />
                <Bar dataKey="count" name="Requests" fill="#38bdf8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="table-wrap" style={{ maxHeight: 270, overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Product Key</th>
                  <th>Request Count</th>
                </tr>
              </thead>
              <tbody>
                {topKeys.map((item, idx) => (
                  <tr key={item.key}>
                    <td className="mono">#{idx + 1}</td>
                    <td className="mono">{item.key}</td>
                    <td className="mono">{formatNumber(item.count)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

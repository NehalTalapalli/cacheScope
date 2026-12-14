import React from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { POLICY_COLORS } from '../utils/constants';
import { buildGroupedByWorkloadData } from '../utils/reportSelectors';
import { formatNumber } from '../utils/formatters';
import ChartTooltip from './ChartTooltip';

/**
 * 3. Study Cache Evictions (Grouped Bar Chart)
 * Compares average evictions from aggregates[].evictions.mean.
 */
export default function EvictionsChart({ report, selectedCapacity }) {
  const policies = report.request?.policies || [];
  const data = buildGroupedByWorkloadData(report, selectedCapacity, 'evictions');

  return (
    <div className="chart-card">
      <h3 className="card-title">Study Cache Evictions (Capacity {selectedCapacity})</h3>
      <p className="card-subtitle">
        Average synthetic study evictions per simulation run (lower reduces archive re-fetches).
      </p>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3b" />
            <XAxis dataKey="workloadLabel" stroke="#95a5bd" tick={{ fontSize: 12 }} />
            <YAxis stroke="#95a5bd" tick={{ fontSize: 12 }} tickFormatter={(v) => formatNumber(v)} />
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(val, std) =>
                    val === null || val === undefined
                      ? 'No data'
                      : std > 0
                        ? `${formatNumber(val, 1)} ± ${formatNumber(std, 1)} evictions`
                        : `${formatNumber(val, 1)} evictions`
                  }
                />
              }
            />
            <Legend />
            {policies.map((policy) => (
              <Bar
                key={policy}
                dataKey={policy}
                name={policy}
                fill={POLICY_COLORS[policy] || '#22d3ee'}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

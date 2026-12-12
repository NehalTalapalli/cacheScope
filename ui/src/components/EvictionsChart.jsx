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
 * 3. Eviction Comparison (Grouped Bar Chart)
 * Compares average evictions from aggregates[].evictions.mean.
 */
export default function EvictionsChart({ report, selectedCapacity }) {
  const policies = report.request?.policies || [];
  const data = buildGroupedByWorkloadData(report, selectedCapacity, 'evictions');

  return (
    <div className="chart-card">
      <h3 className="card-title">Eviction Comparison (Capacity {selectedCapacity})</h3>
      <p className="card-subtitle">
        Average number of cache evictions per run (lower is usually better).
      </p>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 16, left: 6, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
            <XAxis dataKey="workloadLabel" stroke="#94a3b8" tick={{ fontSize: 12 }} />
            <YAxis stroke="#94a3b8" tick={{ fontSize: 12 }} tickFormatter={(v) => formatNumber(v)} />
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(val, std) =>
                    val === null || val === undefined
                      ? 'No data'
                      : std > 0
                        ? `${formatNumber(val, 1)} ± ${formatNumber(std, 1)}`
                        : formatNumber(val, 1)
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
                fill={POLICY_COLORS[policy] || '#38bdf8'}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}


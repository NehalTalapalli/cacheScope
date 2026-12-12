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
  ErrorBar,
} from 'recharts';
import { POLICY_COLORS } from '../utils/constants';
import { buildGroupedByWorkloadData } from '../utils/reportSelectors';
import ChartTooltip from './ChartTooltip';

/**
 * 1. Hit Rate Comparison (Grouped Bar Chart)
 * Reads directly from report.aggregates at the selected cache capacity.
 */
export default function HitRateChart({ report, selectedCapacity }) {
  const policies = report.request?.policies || [];
  const data = buildGroupedByWorkloadData(report, selectedCapacity, 'hitRate', {
    asPercent: true,
  });

  return (
    <div className="chart-card">
      <h3 className="card-title">Hit Rate Comparison (Capacity {selectedCapacity})</h3>
      <p className="card-subtitle">
        Mean hit rate (%) ± standard deviation across repetitions.
      </p>

      <div className="chart-container">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 12, right: 16, left: 0, bottom: 8 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
            <XAxis dataKey="workloadLabel" stroke="#94a3b8" tick={{ fontSize: 12 }} />
            <YAxis
              domain={[0, 100]}
              stroke="#94a3b8"
              tick={{ fontSize: 12 }}
              tickFormatter={(v) => `${v}%`}
            />
            <Tooltip
              content={
                <ChartTooltip
                  valueFormatter={(val, std) =>
                    val === null || val === undefined
                      ? 'No data'
                      : std > 0
                        ? `${val.toFixed(2)}% ± ${std.toFixed(2)}%`
                        : `${val.toFixed(2)}%`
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
              >
                <ErrorBar
                  dataKey={`${policy}_stddev`}
                  width={4}
                  strokeWidth={1.5}
                  stroke="#e2e8f0"
                />
              </Bar>
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}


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
import { formatNanos, formatOpsPerSec } from '../utils/formatters';
import ChartTooltip from './ChartTooltip';

/**
 * 4 & 5. Throughput Comparison & Latency Comparison
 * Clearly labeled as machine-dependent measurements per INTEGRATION.md.
 */
export default function ThroughputLatencyCharts({ report, selectedCapacity }) {
  const policies = report.request?.policies || [];
  const throughputData = buildGroupedByWorkloadData(
    report,
    selectedCapacity,
    'throughputOpsPerSec'
  );
  const latencyData = buildGroupedByWorkloadData(
    report,
    selectedCapacity,
    'avgNanosPerRequest'
  );

  const machineContext = `Measured on Java ${report.javaVersion || '—'} (${
    report.availableProcessors || '—'
  } CPU cores) — timing is machine-dependent and noisy.`;

  return (
    <>
      <div className="chart-card">
        <h3 className="card-title">Throughput Comparison (Capacity {selectedCapacity})</h3>
        <p className="card-subtitle">
          Average operations per second (higher is faster).
        </p>

        <div className="chart-container">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={throughputData} margin={{ top: 12, right: 16, left: 8, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
              <XAxis dataKey="workloadLabel" stroke="#94a3b8" tick={{ fontSize: 12 }} />
              <YAxis
                stroke="#94a3b8"
                tick={{ fontSize: 11 }}
                tickFormatter={(v) =>
                  v >= 1_000_000 ? `${(v / 1_000_000).toFixed(1)}M` : `${Math.round(v / 1_000)}K`
                }
              />
              <Tooltip
                content={
                  <ChartTooltip
                    valueFormatter={(val) =>
                      val === null || val === undefined ? 'No data' : formatOpsPerSec(val)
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
        <div className="chart-note">Note: {machineContext}</div>
      </div>

      <div className="chart-card">
        <h3 className="card-title">Latency Comparison (Capacity {selectedCapacity})</h3>
        <p className="card-subtitle">
          Average nanoseconds per request (lower is faster).
        </p>

        <div className="chart-container">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={latencyData} margin={{ top: 12, right: 16, left: 6, bottom: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
              <XAxis dataKey="workloadLabel" stroke="#94a3b8" tick={{ fontSize: 12 }} />
              <YAxis
                stroke="#94a3b8"
                tick={{ fontSize: 12 }}
                tickFormatter={(v) => `${Math.round(v)} ns`}
              />
              <Tooltip
                content={
                  <ChartTooltip
                    valueFormatter={(val) =>
                      val === null || val === undefined ? 'No data' : formatNanos(val)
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
        <div className="chart-note">Note: {machineContext}</div>
      </div>
    </>
  );
}


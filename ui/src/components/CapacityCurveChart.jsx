import React from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';
import { POLICY_COLORS } from '../utils/constants';
import { buildCapacityCurveData, buildSweepCurveData } from '../utils/reportSelectors';
import ChartTooltip from './ChartTooltip';

/**
 * 2. Hit Rate vs Cache Capacity (Line Chart)
 * Also renders a Hit Rate vs Swept Setting line chart when report.request.sweep is present.
 */
export default function CapacityCurveChart({
  report,
  selectedWorkload,
  selectedCapacity,
}) {
  const policies = report.request?.policies || [];
  const capacityData = buildCapacityCurveData(report, selectedWorkload);
  const sweepParam = report.request?.sweep?.parameter || null;
  const sweepData = sweepParam ? buildSweepCurveData(report, selectedCapacity) : [];

  return (
    <>
      <div className="chart-card">
        <h3 className="card-title">
          Hit Rate vs Cache Capacity ({selectedWorkload})
        </h3>
        <p className="card-subtitle">
          How hit rate improves as cache capacity increases.
        </p>

        {capacityData.length <= 1 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            Only one cache capacity ({capacityData[0]?.capacity ?? '—'}) was tested.
            Add 2+ capacities (e.g. 50, 100, 200) to view a capacity curve.
          </div>
        ) : (
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={capacityData} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
                <XAxis
                  dataKey="capacity"
                  stroke="#94a3b8"
                  tick={{ fontSize: 12 }}
                  label={{ value: 'Cache Capacity', position: 'insideBottom', offset: -4, fill: '#94a3b8', fontSize: 12 }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#94a3b8"
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      labelFormatter={(cap) => `Capacity: ${cap}`}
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
                  <Line
                    key={policy}
                    type="monotone"
                    dataKey={policy}
                    name={policy}
                    stroke={POLICY_COLORS[policy] || '#38bdf8'}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    activeDot={{ r: 6 }}
                    connectNulls={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {sweepParam && sweepData.length > 0 && (
        <div className="chart-card full-width">
          <h3 className="card-title">
            Parameter Sweep: Hit Rate vs {sweepParam} (Capacity {selectedCapacity})
          </h3>
          <p className="card-subtitle">
            Mean hit rate across swept values of <code>{sweepParam}</code>.
          </p>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sweepData} margin={{ top: 12, right: 20, left: 0, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#24324a" />
                <XAxis
                  dataKey="sweepValue"
                  stroke="#94a3b8"
                  tick={{ fontSize: 12 }}
                  label={{ value: sweepParam, position: 'insideBottom', offset: -6, fill: '#94a3b8', fontSize: 12 }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#94a3b8"
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      labelFormatter={(v) => `${sweepParam} = ${v}`}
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
                  <Line
                    key={policy}
                    type="monotone"
                    dataKey={policy}
                    name={policy}
                    stroke={POLICY_COLORS[policy] || '#38bdf8'}
                    strokeWidth={2.5}
                    dot={{ r: 4 }}
                    connectNulls={false}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  );
}


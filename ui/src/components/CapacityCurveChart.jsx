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
 * 2. Cached Study Capacity vs. Image Retrieval Hit Rate (Line Chart)
 * Also renders a Parameter Sweep line chart when report.request.sweep is present.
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
          Cached Study Capacity vs. Hit Rate ({selectedWorkload})
        </h3>
        <p className="card-subtitle">
          How image retrieval hit rate scales as workstation cache holds more synthetic studies.
        </p>

        {capacityData.length <= 1 ? (
          <div className="empty-state" style={{ marginTop: 14 }}>
            Only one cached study capacity ({capacityData[0]?.capacity ?? '—'}) was tested.
            Add 2+ capacities (e.g. 50, 100, 200) to view a capacity curve.
          </div>
        ) : (
          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={capacityData} margin={{ top: 12, right: 20, left: 0, bottom: 8 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3b" />
                <XAxis
                  dataKey="capacity"
                  stroke="#95a5bd"
                  tick={{ fontSize: 12 }}
                  label={{
                    value: 'Cached Study Capacity',
                    position: 'insideBottom',
                    offset: -4,
                    fill: '#95a5bd',
                    fontSize: 12,
                  }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#95a5bd"
                  tick={{ fontSize: 12 }}
                  tickFormatter={(v) => `${v}%`}
                />
                <Tooltip
                  content={
                    <ChartTooltip
                      labelFormatter={(cap) => `Cached Study Capacity: ${cap}`}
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
                    stroke={POLICY_COLORS[policy] || '#22d3ee'}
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
            Parameter Sweep: Image Retrieval Hit Rate vs. {sweepParam} (Capacity {selectedCapacity})
          </h3>
          <p className="card-subtitle">
            Mean study hit rate across swept values of <code>{sweepParam}</code>.
          </p>

          <div className="chart-container">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={sweepData} margin={{ top: 12, right: 20, left: 0, bottom: 12 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3b" />
                <XAxis
                  dataKey="sweepValue"
                  stroke="#95a5bd"
                  tick={{ fontSize: 12 }}
                  label={{
                    value: sweepParam,
                    position: 'insideBottom',
                    offset: -6,
                    fill: '#95a5bd',
                    fontSize: 12,
                  }}
                />
                <YAxis
                  domain={[0, 100]}
                  stroke="#95a5bd"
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
                    stroke={POLICY_COLORS[policy] || '#22d3ee'}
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

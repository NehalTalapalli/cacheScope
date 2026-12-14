import React, { useState } from 'react';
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
import { buildAdaptationTimelineData } from '../utils/reportSelectors';
import { formatNumber } from '../utils/formatters';
import ChartTooltip from './ChartTooltip';

/**
 * 6. Cache Adaptation During Department & Workload Shifts (Line Chart)
 * Uses aggregates[].meanTimeline with windowHitRate (default) or cumulativeHitRate.
 * connectNulls={false} ensures null points render as gaps rather than 0.
 */
export default function AdaptationTimelineChart({
  report,
  selectedWorkload,
  selectedCapacity,
}) {
  const [metricField, setMetricField] = useState('windowHitRate');
  const policies = report.request?.policies || [];
  const data = buildAdaptationTimelineData(
    report,
    selectedWorkload,
    selectedCapacity,
    metricField
  );

  return (
    <div className="chart-card full-width">
      <div className="card-header" style={{ marginBottom: 8 }}>
        <div>
          <h3 className="card-title">
            Cache Adaptation During Department Switching — {selectedWorkload} (Capacity{' '}
            {selectedCapacity})
          </h3>
          <p className="card-subtitle">
            Window hit rate tracks how rapidly LRU, LFU, and FIFO recover when study access shifts
            across departments or hot sets (e.g. HOTSET_SHIFT).
          </p>
        </div>

        <div style={{ display: 'flex', gap: 6 }}>
          <button
            type="button"
            className={`btn btn-sm ${metricField === 'windowHitRate' ? 'btn-primary' : ''}`}
            onClick={() => setMetricField('windowHitRate')}
          >
            Window Hit Rate
          </button>
          <button
            type="button"
            className={`btn btn-sm ${metricField === 'cumulativeHitRate' ? 'btn-primary' : ''}`}
            onClick={() => setMetricField('cumulativeHitRate')}
          >
            Cumulative Hit Rate
          </button>
        </div>
      </div>

      {data.length === 0 ? (
        <div className="empty-state">
          No timeline points in this report (set <code>timelinePoints &gt; 0</code> to capture
          cache adaptation over time).
        </div>
      ) : (
        <div className="chart-container" style={{ height: 340 }}>
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data} margin={{ top: 12, right: 20, left: 0, bottom: 12 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3b" />
              <XAxis
                dataKey="requestIndex"
                stroke="#95a5bd"
                tick={{ fontSize: 12 }}
                tickFormatter={(v) => formatNumber(v)}
                label={{
                  value: 'Study Retrieval Request Index',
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
                    labelFormatter={(idx) => `Retrieval Request #${formatNumber(idx)}`}
                    valueFormatter={(val) =>
                      val === null || val === undefined ? 'No GETs (gap)' : `${val.toFixed(2)}%`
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
                  strokeWidth={2.3}
                  dot={{ r: 3 }}
                  activeDot={{ r: 5 }}
                  connectNulls={false}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

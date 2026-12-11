import React from 'react';
import { POLICY_COLORS } from '../utils/constants';

/**
 * Reusable Recharts tooltip styled for the dark CacheScope theme.
 */
export default function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      style={{
        background: '#0f172a',
        border: '1px solid #334155',
        borderRadius: 8,
        padding: '10px 12px',
        boxShadow: '0 8px 20px rgba(0,0,0,0.45)',
        fontSize: '0.82rem',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#f1f5f9' }}>
        {labelFormatter ? labelFormatter(label) : label}
      </div>
      {payload.map((entry) => {
        const policy = entry.dataKey;
        const stdKey = `${policy}_stddev`;
        const stddev = entry.payload && entry.payload[stdKey];
        const color = entry.color || POLICY_COLORS[policy] || '#38bdf8';

        return (
          <div
            key={entry.dataKey}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              marginBottom: 3,
              color: '#e2e8f0',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: '50%',
                  background: color,
                  display: 'inline-block',
                }}
              />
              <span>{entry.name || policy}</span>
            </span>
            <span className="mono" style={{ fontWeight: 600 }}>
              {valueFormatter
                ? valueFormatter(entry.value, stddev, entry)
                : entry.value ?? '—'}
            </span>
          </div>
        );
      })}
    </div>
  );
}


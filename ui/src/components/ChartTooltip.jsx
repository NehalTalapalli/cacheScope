import React from 'react';
import { POLICY_COLORS } from '../utils/constants';

/**
 * Reusable Recharts tooltip styled for the dark CacheScope radiology workstation theme.
 */
export default function ChartTooltip({ active, payload, label, labelFormatter, valueFormatter }) {
  if (!active || !payload || payload.length === 0) return null;

  return (
    <div
      style={{
        background: '#0a1019',
        border: '1px solid #2e405b',
        borderRadius: 6,
        padding: '9px 12px',
        boxShadow: '0 6px 18px rgba(0, 0, 0, 0.5)',
        fontSize: '0.8rem',
      }}
    >
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#e6edf6' }}>
        {labelFormatter ? labelFormatter(label) : label}
      </div>
      {payload.map((entry) => {
        const policy = entry.dataKey;
        const stdKey = `${policy}_stddev`;
        const stddev = entry.payload && entry.payload[stdKey];
        const color = entry.color || POLICY_COLORS[policy] || '#22d3ee';

        return (
          <div
            key={entry.dataKey}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 14,
              marginBottom: 3,
              color: '#cbd5e1',
            }}
          >
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: color,
                  display: 'inline-block',
                }}
              />
              <span>{entry.name || policy}</span>
            </span>
            <span className="mono" style={{ fontWeight: 600, color: '#e6edf6' }}>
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

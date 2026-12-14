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

const SYNTHETIC_MODALITIES = [
  { modality: 'CT', cls: 'ct', studies: ['Chest CT', 'Abdomen CT', 'Head Trauma CT'] },
  { modality: 'MRI', cls: 'mri', studies: ['Brain MRI', 'Spine MRI', 'Pelvic Oncology MRI'] },
  { modality: 'X-Ray', cls: 'xray', studies: ['Chest PA X-Ray', 'Pelvis X-Ray', 'Extremity X-Ray'] },
];

/**
 * Deterministically maps a backend cache key into clearly labeled synthetic patient/study
 * demonstration metadata while always keeping the original backend key intact.
 */
function deriveSyntheticStudyMeta(key = '', workloadLabel = '') {
  let hash = 0;
  for (let i = 0; i < key.length; i += 1) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }

  const combined = `${key} ${workloadLabel}`.toUpperCase();
  let modalityIdx = hash % SYNTHETIC_MODALITIES.length;
  if (combined.includes('MRI') || combined.includes('ONC') || combined.includes('NEURO')) {
    modalityIdx = 1;
  } else if (combined.includes('XRAY') || combined.includes('XR')) {
    modalityIdx = 2;
  } else if (combined.includes('CT')) {
    modalityIdx = 0;
  }

  const bucket = SYNTHETIC_MODALITIES[modalityIdx];
  const studyLabel = bucket.studies[hash % bucket.studies.length];
  const patientNum = 1000 + (hash % 9000);

  return {
    modality: bucket.modality,
    modalityClass: bucket.cls,
    patientId: `SYN-PT-${patientNum}`,
    studyLabel,
  };
}

/**
 * 8. Most Accessed Synthetic Studies
 * Displays workloads[].topKeys for the selected workload alongside deterministic synthetic labels.
 */
export default function TopKeysChart({ report, selectedWorkload }) {
  const summary = getWorkloadSummary(report, selectedWorkload);
  const topKeys = summary?.topKeys || [];

  return (
    <div className="chart-card full-width">
      <h3 className="card-title">Most Accessed Synthetic Studies ({selectedWorkload})</h3>
      <p className="card-subtitle">
        {summary
          ? `${formatNumber(summary.distinctKeys)} distinct synthetic studies · ${formatNumber(
              summary.gets
            )} retrievals (GETs) · ${formatNumber(summary.puts)} initial ingestions (PUTs)`
          : 'Most frequently retrieved synthetic patient study keys in the workload.'}
      </p>

      {topKeys.length === 0 ? (
        <div className="empty-state" style={{ marginTop: 12 }}>
          No top studies recorded (set <code>topKeys &gt; 0</code> in Benchmark Settings).
        </div>
      ) : (
        <div className="overview-top" style={{ marginTop: 12, marginBottom: 0 }}>
          <div className="chart-container" style={{ height: 270, marginTop: 0 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={topKeys} margin={{ top: 12, right: 16, left: 0, bottom: 24 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1e2a3b" />
                <XAxis
                  dataKey="key"
                  stroke="#95a5bd"
                  tick={{ fontSize: 11 }}
                  angle={-25}
                  textAnchor="end"
                  height={50}
                />
                <YAxis stroke="#95a5bd" tick={{ fontSize: 12 }} />
                <Tooltip
                  content={
                    <ChartTooltip
                      valueFormatter={(val) => `${formatNumber(val)} retrievals`}
                    />
                  }
                />
                <Bar
                  dataKey="count"
                  name="Study Retrievals"
                  fill="#22d3ee"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="table-wrap" style={{ maxHeight: 270, overflowY: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Backend Cache Key</th>
                  <th>Synthetic Study (Demo Label)</th>
                  <th>Retrievals</th>
                </tr>
              </thead>
              <tbody>
                {topKeys.map((item, idx) => {
                  const meta = deriveSyntheticStudyMeta(item.key, selectedWorkload);
                  return (
                    <tr key={item.key}>
                      <td className="mono">#{idx + 1}</td>
                      <td className="mono">{item.key}</td>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                          <span className={`modality-badge ${meta.modalityClass}`}>
                            {meta.modality}
                          </span>
                          <span style={{ fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                            {meta.studyLabel}
                          </span>
                          <span className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            ({meta.patientId})
                          </span>
                        </div>
                      </td>
                      <td className="mono">{formatNumber(item.count)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

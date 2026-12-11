import React from 'react';
import { formatPercent } from '../utils/formatters';

/**
 * Displays live background benchmark execution status from GET /api/jobs/{id}:
 * - status badge (QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED)
 * - progress bar using job.progress (0..1)
 * - currentRun description
 * - Cancel button calling DELETE /api/jobs/{id}
 */
export default function JobProgress({ job, onCancel }) {
  if (!job) return null;

  const isActive = job.status === 'QUEUED' || job.status === 'RUNNING';
  const progressPercent = Math.min(100, Math.max(0, (job.progress || 0) * 100));

  const bannerClass =
    job.status === 'FAILED'
      ? 'error'
      : job.status === 'CANCELLED'
        ? 'warning'
        : job.status === 'COMPLETED'
          ? 'success'
          : 'info';

  return (
    <section className="card" aria-live="polite" aria-labelledby="job-status-heading">
      <div className="card-header" style={{ marginBottom: 10 }}>
        <div>
          <h2 id="job-status-heading" className="card-title">
            Benchmark Execution
          </h2>
          <p className="card-subtitle mono" style={{ fontSize: '0.78rem' }}>
            Job ID: {job.jobId}
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <span className={`policy-badge ${job.status === 'COMPLETED' ? 'LFU' : job.status === 'FAILED' || job.status === 'CANCELLED' ? 'FIFO' : 'LRU'}`}>
            {job.status}
          </span>
          {isActive && (
            <button
              type="button"
              className="btn btn-sm btn-danger"
              onClick={() => onCancel(job.jobId)}
            >
              Cancel Benchmark
            </button>
          )}
        </div>
      </div>

      <div className="progress-track" role="progressbar" aria-valuenow={Math.round(progressPercent)} aria-valuemin={0} aria-valuemax={100}>
        <div className="progress-fill" style={{ width: `${progressPercent}%` }} />
      </div>

      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', fontSize: '0.86rem' }}>
        <span>
          {job.currentRun ? (
            <>
              <strong>Current:</strong> {job.currentRun}
            </>
          ) : job.status === 'QUEUED' ? (
            'Waiting in backend job queue...'
          ) : (
            'Benchmark finished.'
          )}
        </span>
        <span className="mono" style={{ color: 'var(--text-secondary)' }}>
          {job.completedRuns ?? 0} / {job.totalRuns ?? 0} runs ({formatPercent(job.progress || 0, 1)})
        </span>
      </div>

      {job.status === 'FAILED' && job.error && (
        <div className={`banner ${bannerClass}`} style={{ marginTop: 12 }}>
          <span>
            <strong>Job Failed:</strong> {job.error}
          </span>
        </div>
      )}

      {job.status === 'CANCELLED' && (
        <div className={`banner ${bannerClass}`} style={{ marginTop: 12 }}>
          <span>Benchmark was cancelled before completion.</span>
        </div>
      )}
    </section>
  );
}


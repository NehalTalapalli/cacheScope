import React from 'react';
import { getApiBaseUrl } from '../services/api';

/**
 * Top navigation bar showing product branding, backend health status,
 * and quick actions to retry the connection or load the bundled sample report.
 */
export default function Header({
  backendStatus,
  onRetryConnection,
  onLoadSampleReport,
  isSampleMode,
}) {
  const statusLabel =
    backendStatus === 'online'
      ? 'Backend Connected'
      : backendStatus === 'checking'
        ? 'Checking Backend...'
        : 'Backend Offline';

  return (
    <header className="app-header">
      <div className="container header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            CS
          </div>
          <div>
            <h1 className="brand-title">CacheScope</h1>
            <p className="brand-subtitle">
              E-Commerce Product Catalog Cache Policy Analyzer (LRU · LFU · FIFO)
            </p>
          </div>
        </div>

        <div className="header-actions">
          <span
            className={`status-pill ${backendStatus}`}
            title={`API Base URL: ${getApiBaseUrl()}`}
          >
            <span className="status-dot" />
            <span>{statusLabel}</span>
          </span>

          {backendStatus !== 'online' && (
            <button
              type="button"
              className="btn btn-sm"
              onClick={onRetryConnection}
              disabled={backendStatus === 'checking'}
            >
              Retry Connection
            </button>
          )}

          <button
            type="button"
            className="btn btn-sm"
            onClick={onLoadSampleReport}
            title="Load examples/sample-report.json as sample/mock data"
          >
            {isSampleMode ? 'Viewing Sample Report' : 'Load Sample Report'}
          </button>
        </div>
      </div>
    </header>
  );
}


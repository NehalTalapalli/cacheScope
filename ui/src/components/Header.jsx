import React from 'react';
import { getApiBaseUrl } from '../services/api';

/**
 * Top radiology workstation header showing CacheScope branding, modality context,
 * backend health status, and quick actions to retry connection or load sample data.
 */
export default function Header({
  backendStatus,
  onRetryConnection,
  onLoadSampleReport,
  isSampleMode,
}) {
  const statusLabel =
    backendStatus === 'online'
      ? 'Simulator Backend Online'
      : backendStatus === 'checking'
        ? 'Checking Backend...'
        : 'Backend Offline';

  return (
    <header className="app-header">
      <div className="container header-inner">
        <div className="brand">
          <div className="brand-mark" aria-hidden="true">
            RX
          </div>
          <div>
            <div className="brand-title-row">
              <h1 className="brand-title">CacheScope</h1>
              <span className="station-tag">PACS Cache Workstation</span>
            </div>
            <p className="brand-subtitle">
              Medical Radiology Image Retrieval Cache Analyzer (LRU · LFU · FIFO)
            </p>
          </div>
        </div>

        <div className="header-actions">
          <div className="modality-strip" aria-label="Supported synthetic study modalities">
            <span className="modality-badge ct">CT</span>
            <span className="modality-badge mri">MRI</span>
            <span className="modality-badge xray">X-Ray</span>
          </div>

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
            title="Load bundled sample benchmark report for offline inspection"
          >
            {isSampleMode ? 'Viewing Sample Report' : 'Load Sample Report'}
          </button>
        </div>
      </div>
    </header>
  );
}

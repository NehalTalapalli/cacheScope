import React, { useCallback, useEffect, useRef, useState } from 'react';
import Header from './components/Header';
import OverviewSection from './components/OverviewSection';
import BenchmarkForm from './components/BenchmarkForm';
import JobProgress from './components/JobProgress';
import ResultsSection from './components/ResultsSection';
import WorkloadGuide from './components/WorkloadGuide';
import {
  cancelJob,
  checkHealth,
  fetchOptions,
  getApiBaseUrl,
  getJobReport,
  getJobStatus,
  runBenchmarkSync,
  submitJob,
} from './services/api';
import { FALLBACK_OPTIONS } from './utils/constants';
import sampleReportData from './data/sample-report.json';

/**
 * Converts a Benchmark.Request object (from /api/options exampleRequest or report.request)
 * into editable React form state, filling any omitted config fields from workloadDefaults.
 */
function requestToEditorState(req, workloadDefaults) {
  const source = req || FALLBACK_OPTIONS.exampleRequest;
  const defaults = workloadDefaults || FALLBACK_OPTIONS.workloadDefaults;

  const formState = {
    policies: Array.isArray(source.policies) ? [...source.policies] : ['LRU', 'LFU', 'FIFO'],
    capacitiesText: Array.isArray(source.capacities) ? source.capacities.join(', ') : '50, 100, 200',
    repetitions: source.repetitions ?? 3,
    timelinePoints: source.timelinePoints ?? 20,
    topKeys: source.topKeys ?? 20,
    readThrough: source.readThrough ?? true,
    workloads: (source.workloads || []).map((w) => ({
      label: w.label,
      config: {
        ...defaults,
        ...(w.config || {}),
      },
    })),
  };

  const sweepState = source.sweep
    ? {
        enabled: true,
        parameter: source.sweep.parameter,
        valuesText: (source.sweep.values || []).join(', '),
      }
    : {
        enabled: false,
        parameter: 'zipfExponent',
        valuesText: '0.6, 0.8, 1.0, 1.2',
      };

  return { formState, sweepState };
}

export default function App() {
  const [backendStatus, setBackendStatus] = useState('checking'); // 'checking' | 'online' | 'offline'
  const [options, setOptions] = useState(FALLBACK_OPTIONS);

  const initialEditor = requestToEditorState(
    FALLBACK_OPTIONS.exampleRequest,
    FALLBACK_OPTIONS.workloadDefaults
  );
  const [formState, setFormState] = useState(initialEditor.formState);
  const [sweepState, setSweepState] = useState(initialEditor.sweepState);

  const [activeJob, setActiveJob] = useState(null);
  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState(null);

  const [report, setReport] = useState(null);
  const [isSampleMode, setIsSampleMode] = useState(false);

  const pollTimeoutRef = useRef(null);
  const unmountedRef = useRef(false);

  const stopPolling = useCallback(() => {
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
  }, []);

  /**
   * Connects to GET /api/health and GET /api/options on startup or when retrying.
   */
  const connectToBackend = useCallback(async ({ resetFormFromOptions = false } = {}) => {
    setBackendStatus('checking');
    try {
      await checkHealth();
      const opts = await fetchOptions();
      if (unmountedRef.current) return;

      setOptions(opts);
      setBackendStatus('online');

      if (resetFormFromOptions && opts.exampleRequest) {
        const nextEditor = requestToEditorState(opts.exampleRequest, opts.workloadDefaults);
        setFormState(nextEditor.formState);
        setSweepState(nextEditor.sweepState);
      }
    } catch {
      if (unmountedRef.current) return;
      setBackendStatus('offline');
    }
  }, []);

  useEffect(() => {
    unmountedRef.current = false;
    connectToBackend({ resetFormFromOptions: true });
    return () => {
      unmountedRef.current = true;
      stopPolling();
    };
  }, [connectToBackend, stopPolling]);

  /**
   * Polls GET /api/jobs/{id} every ~300ms until COMPLETED, FAILED, or CANCELLED.
   */
  const pollJobUntilDone = useCallback(
    async (jobId) => {
      if (unmountedRef.current) return;

      try {
        const job = await getJobStatus(jobId);
        if (unmountedRef.current) return;
        setActiveJob(job);

        if (job.status === 'COMPLETED') {
          const completedReport = await getJobReport(jobId);
          if (unmountedRef.current) return;
          setReport(completedReport);
          setIsSampleMode(false);
          setIsRunning(false);
          stopPolling();
          return;
        }

        if (job.status === 'FAILED' || job.status === 'CANCELLED') {
          setIsRunning(false);
          stopPolling();
          return;
        }

        // Still QUEUED or RUNNING — schedule next poll in 300ms
        pollTimeoutRef.current = setTimeout(() => {
          pollJobUntilDone(jobId);
        }, 300);
      } catch (err) {
        if (unmountedRef.current) return;
        setRunError(err.message);
        setIsRunning(false);
        stopPolling();
      }
    },
    [stopPolling]
  );

  /**
   * Starts a background benchmark via POST /api/jobs and begins 300ms polling.
   */
  async function handleRunJob(requestPayload) {
    stopPolling();
    setRunError(null);
    setIsRunning(true);

    try {
      const createdJob = await submitJob(requestPayload);
      setActiveJob(createdJob);
      pollTimeoutRef.current = setTimeout(() => {
        pollJobUntilDone(createdJob.jobId);
      }, 300);
    } catch (err) {
      setRunError(err.message);
      setIsRunning(false);
    }
  }

  /**
   * Runs a small benchmark synchronously via POST /api/run.
   */
  async function handleRunSync(requestPayload) {
    stopPolling();
    setRunError(null);
    setActiveJob(null);
    setIsRunning(true);

    try {
      const result = await runBenchmarkSync(requestPayload);
      setReport(result);
      setIsSampleMode(false);
    } catch (err) {
      setRunError(err.message);
    } finally {
      setIsRunning(false);
    }
  }

  /**
   * Cancels the currently active background job via DELETE /api/jobs/{id}.
   */
  async function handleCancelJob(jobId) {
    try {
      const cancelledJob = await cancelJob(jobId);
      setActiveJob(cancelledJob);
    } catch (err) {
      setRunError(err.message);
    }
  }

  function handleLoadSampleReport() {
    setRunError(null);
    setReport(sampleReportData);
    setIsSampleMode(true);
  }

  function handleLoadRequestIntoForm(req) {
    const nextEditor = requestToEditorState(req, options.workloadDefaults);
    setFormState(nextEditor.formState);
    setSweepState(nextEditor.sweepState);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleRerunRequest(req) {
    handleLoadRequestIntoForm(req);
    handleRunJob(req);
  }

  function handleResetExample() {
    const nextEditor = requestToEditorState(
      options.exampleRequest || FALLBACK_OPTIONS.exampleRequest,
      options.workloadDefaults
    );
    setFormState(nextEditor.formState);
    setSweepState(nextEditor.sweepState);
  }

  return (
    <div className="app-shell">
      <Header
        backendStatus={backendStatus}
        onRetryConnection={() => connectToBackend({ resetFormFromOptions: false })}
        onLoadSampleReport={handleLoadSampleReport}
        isSampleMode={isSampleMode}
      />

      <main className="container main-content">
        {backendStatus === 'offline' && (
          <div className="banner warning" role="status">
            <div>
              <strong>Backend unavailable:</strong> Could not reach{' '}
              <code>{getApiBaseUrl()}</code>. Start the Java server to run live benchmarks, or
              load the bundled sample report to inspect the dashboard.
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => connectToBackend({ resetFormFromOptions: false })}
              >
                Retry Connection
              </button>
              <button
                type="button"
                className="btn btn-sm btn-primary"
                onClick={handleLoadSampleReport}
              >
                View Sample Report
              </button>
            </div>
          </div>
        )}

        {runError && (
          <div className="banner error" role="alert">
            <span>
              <strong>Execution Error:</strong> {runError}
            </span>
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => setRunError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        <OverviewSection report={report} isSampleMode={isSampleMode} />

        <BenchmarkForm
          options={options}
          formState={formState}
          setFormState={setFormState}
          sweepState={sweepState}
          setSweepState={setSweepState}
          backendOnline={backendStatus === 'online'}
          isRunning={isRunning}
          onRunJob={handleRunJob}
          onRunSync={handleRunSync}
          onResetExample={handleResetExample}
        />

        <JobProgress job={activeJob} onCancel={handleCancelJob} />

        <ResultsSection
          report={report}
          isSampleMode={isSampleMode}
          backendOnline={backendStatus === 'online'}
          isRunning={isRunning}
          onRerunRequest={handleRerunRequest}
          onLoadRequestIntoForm={handleLoadRequestIntoForm}
        />

        <WorkloadGuide />
      </main>
    </div>
  );
}


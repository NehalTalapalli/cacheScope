import React, { useEffect, useState } from 'react';
import { validateRequest } from '../services/api';
import { formatNumber } from '../utils/formatters';

const RADIOLOGY_POLICY_DESCRIPTIONS = {
  LRU: 'Least Recently Used — keeps recently opened patient scans and follow-up studies in workstation cache.',
  LFU: 'Least Frequently Used — retains high-frequency triage and reference studies (ties broken by LRU).',
  FIFO: 'First In, First Out — evicts the oldest cached study regardless of recent radiologist revisits.',
};

const RADIOLOGY_SCENARIO_PRESETS = [
  {
    id: 'er-ct-triage',
    buttonLabel: '+ ER CT Triage (ZIPFIAN)',
    modality: 'CT',
    modalityClass: 'ct',
    label: 'er-ct-triage',
    config: {
      type: 'ZIPFIAN',
      requestCount: 5000,
      keySpaceSize: 500,
      keyPrefix: 'CT_STUDY_',
      zipfExponent: 1.0,
    },
  },
  {
    id: 'repeated-study-review',
    buttonLabel: '+ Repeated Study Review (RECENCY_BIASED)',
    modality: 'MRI',
    modalityClass: 'mri',
    label: 'repeated-study-review',
    config: {
      type: 'RECENCY_BIASED',
      requestCount: 5000,
      keySpaceSize: 500,
      keyPrefix: 'MRI_STUDY_',
      recencyBias: 0.85,
      recencyWindowSize: 25,
    },
  },
  {
    id: 'er-to-oncology-shift',
    buttonLabel: '+ Dept Shift: ER → Oncology (HOTSET_SHIFT)',
    modality: 'CT / MRI',
    modalityClass: 'mri',
    label: 'er-to-oncology-shift',
    config: {
      type: 'HOTSET_SHIFT',
      requestCount: 5000,
      keySpaceSize: 500,
      keyPrefix: 'ONC_STUDY_',
      phaseCount: 3,
      hotSetSize: 35,
      hotSetProbability: 0.9,
    },
  },
  {
    id: 'pacs-archive-loop',
    buttonLabel: '+ PACS Archive Loop (LOOP)',
    modality: 'X-Ray',
    modalityClass: 'xray',
    label: 'pacs-archive-loop',
    config: {
      type: 'LOOP',
      requestCount: 5000,
      keySpaceSize: 250,
      keyPrefix: 'XRAY_STUDY_',
      scanStep: 1,
    },
  },
  {
    id: 'multi-modality-baseline',
    buttonLabel: '+ Multi-Modality Baseline (RANDOM)',
    modality: 'CT / MRI / X-Ray',
    modalityClass: 'ct',
    label: 'multi-modality-baseline',
    config: {
      type: 'RANDOM',
      requestCount: 5000,
      keySpaceSize: 500,
      keyPrefix: 'RAD_STUDY_',
    },
  },
];

function inferModalityBadge(label = '', keyPrefix = '') {
  const token = `${label} ${keyPrefix}`.toUpperCase();
  if (token.includes('MRI') || token.includes('ONC') || token.includes('NEURO')) {
    return { text: 'MRI', cls: 'mri' };
  }
  if (token.includes('XRAY') || token.includes('XR')) {
    return { text: 'X-Ray', cls: 'xray' };
  }
  if (token.includes('CT')) {
    return { text: 'CT', cls: 'ct' };
  }
  return { text: 'Synthetic', cls: 'xray' };
}

/**
 * Converts form state into the exact Benchmark.Request JSON expected by the Java API.
 * Only includes workload-specific config fields relevant to the selected workload type
 * (plus any swept parameter) so the payload stays clean and matches INTEGRATION.md.
 */
export function buildRequestPayload(formState, sweepState) {
  const capacities = formState.capacitiesText
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => Number(s));

  const workloads = formState.workloads.map((w) => {
    const cfg = w.config;
    const cleanConfig = {
      type: cfg.type,
      requestCount: Number(cfg.requestCount),
      keySpaceSize: Number(cfg.keySpaceSize),
      seed: Number(cfg.seed),
      keyPrefix: cfg.keyPrefix,
      readRatio: Number(cfg.readRatio),
      updateExistingRatio: Number(cfg.updateExistingRatio),
    };

    if (cfg.type === 'RECENCY_BIASED') {
      cleanConfig.recencyBias = Number(cfg.recencyBias);
      cleanConfig.recencyWindowSize = Number(cfg.recencyWindowSize);
    } else if (cfg.type === 'ZIPFIAN') {
      cleanConfig.zipfExponent = Number(cfg.zipfExponent);
    } else if (cfg.type === 'HOTSET_SHIFT') {
      cleanConfig.phaseCount = Number(cfg.phaseCount);
      cleanConfig.hotSetSize = Number(cfg.hotSetSize);
      cleanConfig.hotSetProbability = Number(cfg.hotSetProbability);
    } else if (cfg.type === 'LOOP') {
      cleanConfig.scanStep = Number(cfg.scanStep);
    }

    return {
      label: w.label,
      config: cleanConfig,
    };
  });

  let sweep = null;
  if (sweepState.enabled) {
    const values = sweepState.valuesText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map((s) => Number(s));
    sweep = {
      parameter: sweepState.parameter,
      values,
    };
  }

  return {
    policies: formState.policies,
    capacities,
    workloads,
    sweep,
    repetitions: Number(formState.repetitions),
    timelinePoints: Number(formState.timelinePoints),
    topKeys: Number(formState.topKeys),
    readThrough: Boolean(formState.readThrough),
  };
}

/**
 * Checks for non-numeric tokens before JSON serialization (since NaN becomes null in JSON).
 */
function checkLocalNumberParsing(formState, sweepState) {
  const capTokens = formState.capacitiesText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (capTokens.length === 0) {
    return 'Please enter at least one cached study capacity (e.g. 50, 100, 200).';
  }
  for (const token of capTokens) {
    const num = Number(token);
    if (!Number.isInteger(num)) {
      return `Invalid cache capacity "${token}": capacities must be whole numbers.`;
    }
  }

  if (sweepState.enabled) {
    const valTokens = sweepState.valuesText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (valTokens.length === 0) {
      return 'Please enter at least one sweep value (e.g. 0.6, 0.8, 1.0, 1.2).';
    }
    for (const token of valTokens) {
      if (!Number.isFinite(Number(token))) {
        return `Invalid sweep value "${token}": values must be numbers.`;
      }
    }
  }

  return null;
}

/**
 * Clinical Workload & Benchmark Configuration Form:
 * - Driven by GET /api/options (policies, workloadTypes, workloadDefaults, limits)
 * - Offers synthetic CT, MRI, and X-ray scenario presets mapped to supported backend workload types
 * - Shows workload-specific fields only for the active workload type
 * - Validates live against POST /api/validate and displays backend errors verbatim
 */
export default function BenchmarkForm({
  options,
  formState,
  setFormState,
  sweepState,
  setSweepState,
  backendOnline,
  isRunning,
  onRunJob,
  onRunSync,
  onResetExample,
}) {
  const [validationInfo, setValidationInfo] = useState(null);
  const [validationError, setValidationError] = useState(null);
  const [isValidating, setIsValidating] = useState(false);

  const limits = options.limits || {};
  const defaults = options.workloadDefaults || {};
  const integerSweepParams = new Set(options.integerSweepParameters || []);

  // Debounced live validation with POST /api/validate whenever inputs change
  useEffect(() => {
    const parseError = checkLocalNumberParsing(formState, sweepState);
    if (parseError) {
      setValidationInfo(null);
      setValidationError(parseError);
      return;
    }

    if (!backendOnline) {
      setValidationInfo(null);
      setValidationError(null);
      return;
    }

    let cancelled = false;
    setIsValidating(true);

    const timer = setTimeout(async () => {
      try {
        const payload = buildRequestPayload(formState, sweepState);
        const res = await validateRequest(payload);
        if (!cancelled) {
          setValidationInfo(res);
          setValidationError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setValidationInfo(null);
          setValidationError(err.message);
        }
      } finally {
        if (!cancelled) {
          setIsValidating(false);
        }
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [formState, sweepState, backendOnline]);

  function togglePolicy(policy) {
    setFormState((prev) => {
      const exists = prev.policies.includes(policy);
      const nextPolicies = exists
        ? prev.policies.filter((p) => p !== policy)
        : [...prev.policies, policy];
      return { ...prev, policies: nextPolicies };
    });
  }

  function updateWorkloadField(index, field, value) {
    setFormState((prev) => {
      const next = prev.workloads.map((w, idx) =>
        idx === index ? { ...w, [field]: value } : w
      );
      return { ...prev, workloads: next };
    });
  }

  function updateWorkloadConfig(index, field, value) {
    setFormState((prev) => {
      const next = prev.workloads.map((w, idx) =>
        idx === index ? { ...w, config: { ...w.config, [field]: value } } : w
      );
      return { ...prev, workloads: next };
    });
  }

  function addWorkload() {
    setFormState((prev) => {
      const nextNum = prev.workloads.length + 1;
      const newWorkload = {
        label: `rad-study-stream-${nextNum}`,
        config: {
          ...defaults,
          keyPrefix: 'RAD_STUDY_',
        },
      };
      return { ...prev, workloads: [...prev.workloads, newWorkload] };
    });
  }

  function addPresetWorkload(preset) {
    setFormState((prev) => {
      const existingLabels = new Set(prev.workloads.map((w) => w.label));
      let nextLabel = preset.label;
      let suffix = 2;
      while (existingLabels.has(nextLabel)) {
        nextLabel = `${preset.label}-${suffix}`;
        suffix += 1;
      }

      const newWorkload = {
        label: nextLabel,
        config: {
          ...defaults,
          ...preset.config,
        },
      };
      return { ...prev, workloads: [...prev.workloads, newWorkload] };
    });
  }

  function removeWorkload(index) {
    setFormState((prev) => {
      if (prev.workloads.length <= 1) return prev;
      return {
        ...prev,
        workloads: prev.workloads.filter((_, idx) => idx !== index),
      };
    });
  }

  async function handleSubmit(mode) {
    const parseError = checkLocalNumberParsing(formState, sweepState);
    if (parseError) {
      setValidationError(parseError);
      return;
    }

    const payload = buildRequestPayload(formState, sweepState);
    // Validate with POST /api/validate right before running as specified in Section 6C
    try {
      const check = await validateRequest(payload);
      setValidationInfo(check);
      setValidationError(null);
      if (mode === 'sync') {
        await onRunSync(payload);
      } else {
        await onRunJob(payload);
      }
    } catch (err) {
      setValidationError(err.message);
    }
  }

  const canQuickSync =
    validationInfo &&
    typeof validationInfo.totalRequests === 'number' &&
    validationInfo.totalRequests <= 250000;

  return (
    <section className="card" aria-labelledby="config-heading">
      <div className="card-header">
        <div>
          <h2 id="config-heading" className="card-title">
            Clinical Workload &amp; Benchmark Configuration
          </h2>
          <p className="card-subtitle">
            Configure cache eviction policies, cached study capacities, synthetic CT/MRI/X-ray
            retrieval streams, and optional parameter sweeps.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={onResetExample}
          disabled={isRunning}
        >
          Reset to Default Preset
        </button>
      </div>

      {/* 1. Cache Policies & Cached Study Capacities */}
      <div className="form-grid">
        <div className="field">
          <label>Cache Eviction Policies</label>
          <div className="checkbox-row">
            {options.policies.map((policy) => (
              <label
                key={policy}
                className="check-pill"
                title={RADIOLOGY_POLICY_DESCRIPTIONS[policy] || policy}
              >
                <input
                  type="checkbox"
                  checked={formState.policies.includes(policy)}
                  onChange={() => togglePolicy(policy)}
                  disabled={isRunning}
                />
                <span className={`policy-badge ${policy}`}>{policy}</span>
              </label>
            ))}
          </div>
          <span className="field-hint">
            Select one or more replacement policies to benchmark on identical study streams.
          </span>
        </div>

        <div className="field">
          <label htmlFor="capacities-input">Cached Study Capacity (comma-separated)</label>
          <input
            id="capacities-input"
            type="text"
            value={formState.capacitiesText}
            onChange={(e) =>
              setFormState((prev) => ({ ...prev, capacitiesText: e.target.value }))
            }
            placeholder="50, 100, 200"
            disabled={isRunning}
          />
          <span className="field-hint">
            Number of synthetic patient study entries held in fast workstation cache (e.g. 50, 100, 200).
          </span>
        </div>
      </div>

      <hr className="divider" />

      {/* 2. Clinical Study Workloads List */}
      <div className="workload-card-header" style={{ marginBottom: 6 }}>
        <div>
          <h3 className="card-title" style={{ fontSize: '0.96rem' }}>
            Synthetic Study Retrieval Workloads ({formState.workloads.length})
          </h3>
          <p className="card-subtitle" style={{ marginTop: 2 }}>
            Each repetition generates the retrieval stream once and evaluates every policy on the
            exact same sequence of patient study lookups.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-sm"
          onClick={addWorkload}
          disabled={isRunning}
        >
          + Add Custom Workload
        </button>
      </div>

      {/* Clinical Scenario Presets */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 8,
          flexWrap: 'wrap',
          marginBottom: 10,
          padding: '10px 12px',
          borderRadius: 6,
          background: 'var(--bg-input)',
          border: '1px solid var(--border)',
        }}
      >
        <span className="field-hint" style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>
          Clinical Scenario Presets:
        </span>
        {RADIOLOGY_SCENARIO_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="btn btn-sm"
            onClick={() => addPresetWorkload(preset)}
            disabled={isRunning}
            title={`Append ${preset.label} (${preset.config.type}) using ${preset.modality} study keys`}
          >
            <span className={`modality-badge ${preset.modalityClass}`}>{preset.modality}</span>
            <span>{preset.buttonLabel}</span>
          </button>
        ))}
      </div>

      {formState.workloads.map((w, index) => {
        const cfg = w.config;
        const badge = inferModalityBadge(w.label, cfg.keyPrefix);
        return (
          <div key={index} className="workload-card">
            <div className="workload-card-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <strong style={{ fontSize: '0.9rem' }}>Study Workload #{index + 1}</strong>
                <span className={`modality-badge ${badge.cls}`}>{badge.text}</span>
              </div>
              {formState.workloads.length > 1 && (
                <button
                  type="button"
                  className="btn btn-sm btn-danger"
                  onClick={() => removeWorkload(index)}
                  disabled={isRunning}
                >
                  Remove
                </button>
              )}
            </div>

            <div className="form-grid">
              <div className="field">
                <label htmlFor={`wl-label-${index}`}>Study Stream Label</label>
                <input
                  id={`wl-label-${index}`}
                  type="text"
                  value={w.label}
                  onChange={(e) => updateWorkloadField(index, 'label', e.target.value)}
                  disabled={isRunning}
                />
              </div>

              <div className="field">
                <label htmlFor={`wl-type-${index}`}>Retrieval Pattern (Workload Type)</label>
                <select
                  id={`wl-type-${index}`}
                  value={cfg.type}
                  onChange={(e) => updateWorkloadConfig(index, 'type', e.target.value)}
                  disabled={isRunning}
                >
                  {options.workloadTypes.map((type) => (
                    <option key={type} value={type}>
                      {type}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor={`wl-req-${index}`}>Image Retrieval Requests</label>
                <input
                  id={`wl-req-${index}`}
                  type="number"
                  min={0}
                  max={limits.maxRequestsPerWorkload || 20000000}
                  value={cfg.requestCount}
                  onChange={(e) =>
                    updateWorkloadConfig(index, 'requestCount', e.target.value)
                  }
                  disabled={isRunning}
                />
              </div>

              <div className="field">
                <label htmlFor={`wl-keys-${index}`}>Unique Synthetic Studies</label>
                <input
                  id={`wl-keys-${index}`}
                  type="number"
                  min={1}
                  value={cfg.keySpaceSize}
                  onChange={(e) =>
                    updateWorkloadConfig(index, 'keySpaceSize', e.target.value)
                  }
                  disabled={isRunning}
                />
              </div>

              <div className="field">
                <label htmlFor={`wl-seed-${index}`}>Simulation Seed</label>
                <input
                  id={`wl-seed-${index}`}
                  type="number"
                  value={cfg.seed}
                  onChange={(e) => updateWorkloadConfig(index, 'seed', e.target.value)}
                  disabled={isRunning}
                />
              </div>

              <div className="field">
                <label htmlFor={`wl-prefix-${index}`}>Study Key Prefix</label>
                <input
                  id={`wl-prefix-${index}`}
                  type="text"
                  value={cfg.keyPrefix}
                  onChange={(e) =>
                    updateWorkloadConfig(index, 'keyPrefix', e.target.value)
                  }
                  placeholder="CT_STUDY_"
                  disabled={isRunning}
                />
                <span className="field-hint">e.g. CT_STUDY_, MRI_STUDY_, XRAY_STUDY_</span>
              </div>

              <div className="field">
                <label htmlFor={`wl-read-${index}`}>Study Retrieval Ratio (0–1)</label>
                <input
                  id={`wl-read-${index}`}
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  value={cfg.readRatio}
                  onChange={(e) =>
                    updateWorkloadConfig(index, 'readRatio', e.target.value)
                  }
                  disabled={isRunning}
                />
                <span className="field-hint">1.0 = read-only study viewing; &lt; 1.0 adds archive writes.</span>
              </div>

              <div className="field">
                <label htmlFor={`wl-upd-${index}`}>Study Update Ratio (0–1)</label>
                <input
                  id={`wl-upd-${index}`}
                  type="number"
                  step="0.05"
                  min={0}
                  max={1}
                  value={cfg.updateExistingRatio}
                  onChange={(e) =>
                    updateWorkloadConfig(index, 'updateExistingRatio', e.target.value)
                  }
                  disabled={isRunning}
                />
                <span className="field-hint">Probability that a write updates an existing cached study.</span>
              </div>

              {/* Workload-specific fields shown ONLY for the active workload type */}
              {cfg.type === 'RECENCY_BIASED' && (
                <>
                  <div className="field">
                    <label htmlFor={`wl-rbias-${index}`}>Repeat Study Bias (0–1)</label>
                    <input
                      id={`wl-rbias-${index}`}
                      type="number"
                      step="0.05"
                      min={0}
                      max={1}
                      value={cfg.recencyBias}
                      onChange={(e) =>
                        updateWorkloadConfig(index, 'recencyBias', e.target.value)
                      }
                      disabled={isRunning}
                    />
                    <span className="field-hint">Likelihood of revisiting a recently opened scan.</span>
                  </div>
                  <div className="field">
                    <label htmlFor={`wl-rwin-${index}`}>Recent Study Window Size</label>
                    <input
                      id={`wl-rwin-${index}`}
                      type="number"
                      min={1}
                      value={cfg.recencyWindowSize}
                      onChange={(e) =>
                        updateWorkloadConfig(index, 'recencyWindowSize', e.target.value)
                      }
                      disabled={isRunning}
                    />
                  </div>
                </>
              )}

              {cfg.type === 'ZIPFIAN' && (
                <div className="field">
                  <label htmlFor={`wl-zipf-${index}`}>Zipf Access Skew Exponent (&gt; 0)</label>
                  <input
                    id={`wl-zipf-${index}`}
                    type="number"
                    step="0.1"
                    min={0.01}
                    value={cfg.zipfExponent}
                    onChange={(e) =>
                      updateWorkloadConfig(index, 'zipfExponent', e.target.value)
                    }
                    disabled={isRunning}
                  />
                  <span className="field-hint">
                    Higher skew concentrates requests on high-priority triage studies.
                  </span>
                </div>
              )}

              {cfg.type === 'HOTSET_SHIFT' && (
                <>
                  <div className="field">
                    <label htmlFor={`wl-phases-${index}`}>Department Shift Phases</label>
                    <input
                      id={`wl-phases-${index}`}
                      type="number"
                      min={1}
                      value={cfg.phaseCount}
                      onChange={(e) =>
                        updateWorkloadConfig(index, 'phaseCount', e.target.value)
                      }
                      disabled={isRunning}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`wl-hotsize-${index}`}>Active Department Hot-Set Size</label>
                    <input
                      id={`wl-hotsize-${index}`}
                      type="number"
                      min={1}
                      value={cfg.hotSetSize}
                      onChange={(e) =>
                        updateWorkloadConfig(index, 'hotSetSize', e.target.value)
                      }
                      disabled={isRunning}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor={`wl-hotprob-${index}`}>Hot-Set Study Probability (0–1)</label>
                    <input
                      id={`wl-hotprob-${index}`}
                      type="number"
                      step="0.05"
                      min={0}
                      max={1}
                      value={cfg.hotSetProbability}
                      onChange={(e) =>
                        updateWorkloadConfig(index, 'hotSetProbability', e.target.value)
                      }
                      disabled={isRunning}
                    />
                  </div>
                </>
              )}

              {cfg.type === 'LOOP' && (
                <div className="field">
                  <label htmlFor={`wl-step-${index}`}>Archive Scan Step</label>
                  <input
                    id={`wl-step-${index}`}
                    type="number"
                    min={1}
                    value={cfg.scanStep}
                    onChange={(e) =>
                      updateWorkloadConfig(index, 'scanStep', e.target.value)
                    }
                    disabled={isRunning}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })}

      <hr className="divider" />

      {/* 3. Benchmark Settings & Optional Sweep */}
      <div className="form-grid">
        <div className="field">
          <label htmlFor="repetitions-input">
            Repetitions (1–{limits.maxRepetitions || 100})
          </label>
          <input
            id="repetitions-input"
            type="number"
            min={1}
            max={limits.maxRepetitions || 100}
            value={formState.repetitions}
            onChange={(e) =>
              setFormState((prev) => ({ ...prev, repetitions: e.target.value }))
            }
            disabled={isRunning}
          />
          <span className="field-hint">Use 3+ repetitions for standard deviation across seeds.</span>
        </div>

        <div className="field">
          <label htmlFor="timeline-input">
            Timeline Points (0–{limits.maxTimelinePoints || 1000})
          </label>
          <input
            id="timeline-input"
            type="number"
            min={0}
            max={limits.maxTimelinePoints || 1000}
            value={formState.timelinePoints}
            onChange={(e) =>
              setFormState((prev) => ({ ...prev, timelinePoints: e.target.value }))
            }
            disabled={isRunning}
          />
          <span className="field-hint">0 disables hit-rate adaptation timeline sampling.</span>
        </div>

        <div className="field">
          <label htmlFor="topkeys-input">
            Top Accessed Studies (0–{limits.maxTopKeys || 1000})
          </label>
          <input
            id="topkeys-input"
            type="number"
            min={0}
            max={limits.maxTopKeys || 1000}
            value={formState.topKeys}
            onChange={(e) =>
              setFormState((prev) => ({ ...prev, topKeys: e.target.value }))
            }
            disabled={isRunning}
          />
          <span className="field-hint">Most frequently retrieved synthetic patient study keys.</span>
        </div>

        <div className="field">
          <label>Read-Through PACS Cache</label>
          <label className="check-pill" style={{ width: 'fit-content' }}>
            <input
              type="checkbox"
              checked={formState.readThrough}
              onChange={(e) =>
                setFormState((prev) => ({ ...prev, readThrough: e.target.checked }))
              }
              disabled={isRunning}
            />
            <span>Cache study on retrieval miss</span>
          </label>
        </div>
      </div>

      {/* Optional Parameter Sweep */}
      <div className="workload-card" style={{ marginTop: 16 }}>
        <div className="workload-card-header" style={{ marginBottom: sweepState.enabled ? 12 : 0 }}>
          <label className="check-pill">
            <input
              type="checkbox"
              checked={sweepState.enabled}
              onChange={(e) =>
                setSweepState((prev) => ({ ...prev, enabled: e.target.checked }))
              }
              disabled={isRunning}
            />
            <span>Enable Optional Parameter Sweep</span>
          </label>
          <span className="field-hint">
            Sweeps one workload parameter over multiple values (requires exactly 1 study workload).
          </span>
        </div>

        {sweepState.enabled && (
          <div className="form-grid">
            <div className="field">
              <label htmlFor="sweep-param">Sweep Parameter</label>
              <select
                id="sweep-param"
                value={sweepState.parameter}
                onChange={(e) =>
                  setSweepState((prev) => ({ ...prev, parameter: e.target.value }))
                }
                disabled={isRunning}
              >
                {options.sweepParameters.map((param) => (
                  <option key={param} value={param}>
                    {param}
                    {integerSweepParams.has(param) ? ' (integer)' : ''}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="sweep-values">Sweep Values (comma-separated)</label>
              <input
                id="sweep-values"
                type="text"
                value={sweepState.valuesText}
                onChange={(e) =>
                  setSweepState((prev) => ({ ...prev, valuesText: e.target.value }))
                }
                placeholder="0.6, 0.8, 1.0, 1.2"
                disabled={isRunning}
              />
              <span className="field-hint">
                Up to {limits.maxSweepValues || 100} distinct numbers.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Validation Status & Action Buttons */}
      <div style={{ marginTop: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
        {validationError && (
          <div className="banner error" role="alert">
            <span>
              <strong>Validation Error:</strong> {validationError}
            </span>
          </div>
        )}

        {!validationError && validationInfo && (
          <div className="banner info">
            <span>
              Valid benchmark configuration: <strong>{formatNumber(validationInfo.totalRuns)}</strong>{' '}
              run{validationInfo.totalRuns === 1 ? '' : 's'} (
              <strong>{formatNumber(validationInfo.totalRequests)}</strong> image retrieval requests)
              across {validationInfo.workloads?.length || 0} resolved workload
              {validationInfo.workloads?.length === 1 ? '' : 's'}.
            </span>
            {isValidating && <span className="field-hint">Validating...</span>}
          </div>
        )}

        {!backendOnline && (
          <div className="banner warning">
            <span>
              Java simulator backend is currently offline. Start the server on{' '}
              <code>http://127.0.0.1:8080/api</code> to validate and run live benchmarks.
            </span>
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={!backendOnline || isRunning || Boolean(validationError)}
            onClick={() => handleSubmit('job')}
          >
            {isRunning ? 'Simulation Running...' : 'Run Benchmark'}
          </button>

          {canQuickSync && (
            <button
              type="button"
              className="btn"
              disabled={!backendOnline || isRunning || Boolean(validationError)}
              onClick={() => handleSubmit('sync')}
              title="Uses POST /api/run directly for small benchmarks (<= 250,000 total requests)"
            >
              Quick Sync Run (/api/run)
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

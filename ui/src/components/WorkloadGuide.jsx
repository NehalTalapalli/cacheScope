import React from 'react';

const RADIOLOGY_WORKLOAD_GUIDE = [
  {
    type: 'RANDOM',
    title: 'RANDOM',
    modality: 'CT / MRI / X-Ray',
    modalityClass: 'ct',
    summary:
      'Retrieval requests select synthetic patient studies uniformly at random across the archive.',
    clinicalScenario:
      'Unpredictable ad-hoc lookups across disparate outpatient CT, MRI, and X-ray records with no temporal clustering.',
    policyBehavior:
      'LRU, LFU, and FIFO achieve nearly identical hit rates (~ capacity / unique studies) because prior study accesses provide no predictive signal.',
  },
  {
    type: 'RECENCY_BIASED',
    title: 'RECENCY_BIASED',
    modality: 'MRI / CT',
    modalityClass: 'mri',
    summary:
      'Recently viewed imaging studies are far more likely to be requested again within a short review window.',
    clinicalScenario:
      'Radiologists reopening recent brain MRI or chest CT scans during active reporting, follow-up comparisons, and multidisciplinary consults.',
    policyBehavior:
      'LRU typically leads because it retains the most recently reviewed patient studies at the front of the workstation cache.',
  },
  {
    type: 'ZIPFIAN',
    title: 'ZIPFIAN',
    modality: 'CT / X-Ray',
    modalityClass: 'ct',
    summary:
      'A small subset of synthetic studies receives the majority of retrieval traffic following a power-law distribution.',
    clinicalScenario:
      'Emergency trauma triage or high-priority reference CT/X-ray cases repeatedly queried by multiple clinicians while older archive studies stay cold.',
    policyBehavior:
      'LFU usually wins because it locks high-frequency studies in cache and prevents occasional one-off archive fetches from evicting them.',
  },
  {
    type: 'HOTSET_SHIFT',
    title: 'HOTSET_SHIFT',
    modality: 'CT → MRI',
    modalityClass: 'mri',
    summary:
      'The active set of frequently accessed studies shifts abruptly across sequential clinical phases.',
    clinicalScenario:
      'Department switching and shift handoffs—such as workstation focus moving from Emergency CT trauma cases to Oncology or Neurology MRI studies.',
    policyBehavior:
      'LRU adapts rapidly after each shift by evicting stale department scans. Classic LFU lags because legacy study frequency counts block newly active studies.',
  },
  {
    type: 'LOOP',
    title: 'LOOP',
    modality: 'X-Ray',
    modalityClass: 'xray',
    summary:
      'Synthetic studies are retrieved sequentially in a repeating cyclic pass across the study key space.',
    clinicalScenario:
      'Scheduled PACS archive verification, batch quality-assurance sweeps, or automated prefetch jobs scanning X-ray study records in order.',
    policyBehavior:
      'When the study loop exceeds cache capacity, LRU, LFU, and FIFO all thrash (hit rate drops near 0%) because each study is evicted before the cycle returns.',
  },
];

/**
 * Clinical Workload Reference Guide:
 * Explains all five supported CacheScope workload patterns in synthetic radiology scenarios
 * and compares how LRU, LFU, and FIFO respond to each retrieval pattern.
 */
export default function WorkloadGuide() {
  return (
    <section className="card" aria-labelledby="workload-guide-heading">
      <div className="card-header">
        <div>
          <h2 id="workload-guide-heading" className="card-title">
            Clinical Workload Reference Guide
          </h2>
          <p className="card-subtitle">
            How synthetic CT, MRI, and X-ray retrieval patterns influence LRU, LFU, and FIFO cache
            behavior.
          </p>
        </div>
      </div>

      <div className="guide-grid">
        {RADIOLOGY_WORKLOAD_GUIDE.map((item) => (
          <article key={item.type} className="guide-card">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                marginBottom: 6,
              }}
            >
              <h4 className="mono" style={{ margin: 0 }}>
                {item.title}
              </h4>
              <span className={`modality-badge ${item.modalityClass}`}>{item.modality}</span>
            </div>
            <p>{item.summary}</p>
            <p>
              <strong>Radiology scenario:</strong> {item.clinicalScenario}
            </p>
            <p>
              <strong>Policy response (LRU · LFU · FIFO):</strong> {item.policyBehavior}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

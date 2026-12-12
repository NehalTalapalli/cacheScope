import React from 'react';
import { WORKLOAD_INFO } from '../utils/constants';

/**
 * Educational section explaining the five CacheScope workload patterns
 * and why LRU, LFU, and FIFO behave differently on each.
 */
export default function WorkloadGuide() {
  return (
    <section className="card" aria-labelledby="workload-guide-heading">
      <div className="card-header">
        <div>
          <h2 id="workload-guide-heading" className="card-title">
            Understanding E-Commerce Workload Patterns
          </h2>
          <p className="card-subtitle">
            Different shopping traffic patterns favor different eviction policies.
          </p>
        </div>
      </div>

      <div className="guide-grid">
        {WORKLOAD_INFO.map((item) => (
          <article key={item.type} className="guide-card">
            <h4 className="mono">{item.title}</h4>
            <p>{item.summary}</p>
            <p>
              <strong>Storefront analogy:</strong> {item.ecommerceExample}
            </p>
            <p>
              <strong>Policy impact:</strong> {item.policyBehavior}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}


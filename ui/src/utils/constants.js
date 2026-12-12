/**
 * Shared constants used across CacheScope components and charts.
 * Keeping policy colors in one place guarantees every chart and badge matches.
 */

export const POLICY_COLORS = {
  LRU: '#38bdf8', // Sky Blue
  LFU: '#34d399', // Emerald Green
  FIFO: '#fb923c', // Amber Orange
};

export const POLICY_DESCRIPTIONS = {
  LRU: 'Least Recently Used — evicts the item not accessed for the longest time.',
  LFU: 'Least Frequently Used — evicts the item accessed the fewest times (ties broken by LRU).',
  FIFO: 'First In, First Out — evicts the item that entered the cache earliest.',
};

/**
 * Fallback options used only when GET /api/options cannot be reached (offline mode).
 * Matches Benchmark.java / Main.java defaults in INTEGRATION.md.
 */
export const FALLBACK_OPTIONS = {
  schemaVersion: '1.0',
  policies: ['LRU', 'LFU', 'FIFO'],
  workloadTypes: ['RANDOM', 'RECENCY_BIASED', 'ZIPFIAN', 'HOTSET_SHIFT', 'LOOP'],
  sweepParameters: [
    'requestCount',
    'keySpaceSize',
    'readRatio',
    'updateExistingRatio',
    'recencyBias',
    'recencyWindowSize',
    'zipfExponent',
    'phaseCount',
    'hotSetSize',
    'hotSetProbability',
    'scanStep',
  ],
  integerSweepParameters: [
    'hotSetSize',
    'keySpaceSize',
    'phaseCount',
    'recencyWindowSize',
    'requestCount',
    'scanStep',
  ],
  workloadDefaults: {
    type: 'RANDOM',
    requestCount: 1000,
    keySpaceSize: 100,
    seed: 42,
    keyPrefix: 'KEY_',
    readRatio: 1.0,
    updateExistingRatio: 0.0,
    recencyBias: 0.8,
    recencyWindowSize: 10,
    zipfExponent: 1.0,
    phaseCount: 4,
    hotSetSize: 10,
    hotSetProbability: 0.9,
    scanStep: 1,
  },
  limits: {
    maxRepetitions: 100,
    maxTimelinePoints: 1000,
    maxTopKeys: 1000,
    maxTotalRuns: 10000,
    maxRequestsPerWorkload: 20000000,
    maxTotalRequests: 2000000000,
    maxSweepValues: 100,
  },
  exampleRequest: {
    policies: ['LRU', 'LFU', 'FIFO'],
    capacities: [50, 100, 200],
    repetitions: 3,
    timelinePoints: 20,
    topKeys: 20,
    readThrough: true,
    workloads: [
      {
        label: 'zipfian',
        config: {
          type: 'ZIPFIAN',
          requestCount: 5000,
          keySpaceSize: 500,
          zipfExponent: 1.0,
        },
      },
      {
        label: 'hotset-shift',
        config: {
          type: 'HOTSET_SHIFT',
          requestCount: 5000,
          keySpaceSize: 500,
          phaseCount: 2,
          hotSetSize: 40,
        },
      },
    ],
    sweep: null,
  },
};

export const WORKLOAD_INFO = [
  {
    type: 'RANDOM',
    title: 'RANDOM',
    summary: 'Requests pick product keys uniformly at random across the catalog.',
    ecommerceExample: 'A steady baseline where every product has an equal chance of being viewed.',
    policyBehavior:
      'LRU, LFU, and FIFO achieve nearly identical hit rates (~ capacity / keySpaceSize) because past accesses give no clue about future requests.',
  },
  {
    type: 'RECENCY_BIASED',
    title: 'RECENCY_BIASED',
    summary: 'Recently accessed keys are much more likely to be requested again soon.',
    ecommerceExample: 'Flash sales, trending search results, or shoppers browsing back and forth between similar items.',
    policyBehavior:
      'LRU usually performs best because it keeps recently viewed products at the front of the cache.',
  },
  {
    type: 'ZIPFIAN',
    title: 'ZIPFIAN',
    summary: 'A small set of popular keys receives most of the traffic (power-law distribution).',
    ecommerceExample: 'Bestsellers and top deals receiving 80% of storefront traffic while long-tail items are rarely viewed.',
    policyBehavior:
      'LFU usually wins because it locks high-frequency bestsellers in cache and prevents occasional one-off lookups from pushing them out.',
  },
  {
    type: 'HOTSET_SHIFT',
    title: 'HOTSET_SHIFT',
    summary: 'The popular set of keys changes abruptly over time across multiple phases.',
    ecommerceExample: 'Morning vs evening deals, or seasonal category spikes shifting from electronics to groceries.',
    policyBehavior:
      'LRU adapts quickly after each shift. Classic LFU often drops sharply because old popular items keep high frequency counts and block new hot items.',
  },
  {
    type: 'LOOP',
    title: 'LOOP',
    summary: 'Keys are accessed sequentially in a repeating loop across the key space.',
    ecommerceExample: 'Scheduled catalog crawlers, price indexers, or batch jobs scanning every product in order.',
    policyBehavior:
      'If the loop is larger than cache capacity, LRU, LFU, and FIFO all thrash (hit rate drops near 0%) because items are evicted before the loop returns.',
  },
];


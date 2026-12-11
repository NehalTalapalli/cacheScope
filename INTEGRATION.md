# CacheScope — Integration Guide for the UI

**For:** the developer or AI agent building the CacheScope UI.
Everything the UI sends to the backend and gets back is described here, so you don't need to read
the Java source. If this file and the code ever disagree, the code wins.

## 0. Rules

1. **Don't modify `src/main/java/`.** It's the tested backend. Put the UI in its own folder (e.g. `ui/`).
2. **Web UI** (React, Vue, plain JS, …): use the **HTTP API** (sections 2–5). **Java desktop UI** (JavaFX/Swing): call `Benchmark.run` directly (section 7).
3. Draw comparison charts from **`aggregates`**. They're already averaged over repetitions and include the standard deviation.
4. Show backend error messages to the user as they are. They name the exact field, e.g. `workload 'w': readRatio must be in [0.0, 1.0], got 2.0`.
5. `examples/sample-report.json` is a real report. Build the charts against it before connecting to the backend.

---

## 1. File structure

```
CacheScope/
├── pom.xml                     Maven, Java 17. `mvn clean package` → target/cachescope-1.0.0.jar
├── README.md                   Build, test without a UI, design notes
├── INTEGRATION.md              This file
├── examples/
│   ├── compare-all.json        All 5 workload types × capacities 50/100/200 × 3 policies, 3 repetitions
│   ├── capacity-curve.json     One workload, 7 capacities          → hit rate vs capacity
│   ├── zipf-sweep.json         zipfExponent 0.4 → 1.6              → hit rate vs skew
│   ├── hotset-adaptation.json  200-point timeline, shifting hot set → adaptation over time
│   ├── read-write-mix.json     readRatio 0.5 → 1.0 with updates    → effect of writes
│   ├── sample-request.json     Small request…
│   └── sample-report.json      …and its full report (use as mock data)
└── src/
    ├── main/java/com/cachescope/
    │   ├── CachePolicy.java        Abstract base: get, put, clear, getStats, size, capacity, getContents
    │   ├── LRU.java                Least Recently Used
    │   ├── LFU.java                Least Frequently Used (LRU tie-break)
    │   ├── FIFO.java               First In, First Out
    │   ├── CacheEntry.java         record (key, value)
    │   ├── CacheResult.java        record (hit, value)
    │   ├── CacheStats.java         record (hits, misses, evictions) + hitRate(), missRate()
    │   ├── WorkloadGenerator.java  Workload patterns; contains Type, Op, Request, Config, Builder
    │   ├── Benchmark.java          ★ Benchmark input (Request), runner, output records (Report…)
    │   ├── Json.java               JSON parse/write (records → JSON automatically)
    │   └── Main.java               ★ CLI + HTTP server (Main.Server) + background jobs
    └── test/java/com/cachescope/
        ├── CachePolicyTest.java
        ├── WorkloadGeneratorTest.java
        └── BenchmarkTest.java
```

---

## 2. Starting the backend

```bash
mvn clean package
java -jar target/cachescope-1.0.0.jar serve --port 8080
# Base URL: http://127.0.0.1:8080/api
```

- All bodies are JSON. Add `?pretty=true` to any URL for readable output.
- CORS allows every origin, so a dev server on another port (e.g. Vite on 5173) can call the API directly.
- `--host 0.0.0.0` makes it reachable from other machines. The default, `127.0.0.1`, is this machine only.

---

## 3. Input: the benchmark request

The benchmark runs every combination: `repetitions × workloads (after sweep) × capacities × policies`.

### 3.1 Example

```json
{
  "policies": ["LRU", "LFU", "FIFO"],
  "capacities": [50, 100, 200],
  "repetitions": 3,
  "timelinePoints": 50,
  "topKeys": 20,
  "readThrough": true,
  "workloads": [
    {
      "label": "zipf",
      "config": { "type": "ZIPFIAN", "requestCount": 20000, "keySpaceSize": 1000, "zipfExponent": 1.0 }
    }
  ],
  "sweep": { "parameter": "zipfExponent", "values": [0.6, 0.8, 1.0, 1.2] }
}
```

The smallest valid request is `{"capacities":[100],"workloads":[{"label":"w"}]}`.
**Unknown fields are rejected**, which catches typos.

`report.request` in every report has exactly this format, with every default filled in.
So the UI can resend `report.request` to rerun a benchmark, or use it to fill the form back in.

### 3.2 Request fields

| Field | Type | Default | Valid | Meaning |
|---|---|---|---|---|
| `policies` | string[] | all three | non-empty, no duplicates; any of `LRU`, `LFU`, `FIFO` (case-insensitive) | Policies to compare. The order is kept in results. |
| `capacities` | int[] | **required** | non-empty, each ≥ 0, no duplicates | Cache sizes. The order is kept. |
| `workloads` | object[] | **required** | ≥ 1, unique labels | `{ "label": string, "config": {…} }`. `config` is optional (all defaults). |
| `sweep` | object or null | null | see 3.4 | Vary one setting. Needs exactly one workload. |
| `repetitions` | int | 1 | 1–100 | Runs per combination, with seeds `seed`, `seed+1`, … Use ≥ 3 for error bars. |
| `timelinePoints` | int | 50 | 0–1000 | Points in each hit-rate-over-time series. 0 = off. |
| `topKeys` | int | 20 | 0–1000 | Most-requested keys listed per workload. |
| `readThrough` | bool | true | | If true, a GET that misses is followed by a PUT of that key. |

### 3.3 Workload `config` fields (all optional)

| Field | Type | Default | Valid | Used by | Meaning |
|---|---|---|---|---|---|
| `type` | string | `RANDOM` | `RANDOM`, `RECENCY_BIASED`, `ZIPFIAN`, `HOTSET_SHIFT`, `LOOP` | all | Access pattern |
| `requestCount` | int | 1000 | 0 – 20,000,000 | all | Number of requests |
| `keySpaceSize` | int | 100 | ≥ 1 | all | Keys are `KEY_0` … `KEY_{n-1}` |
| `seed` | int | 42 | any | all | Same seed gives the same workload |
| `keyPrefix` | string | `"KEY_"` | any | all | Text before the key number |
| `readRatio` | number | 1.0 | 0–1 | all | Fraction of GETs; the rest are PUTs |
| `updateExistingRatio` | number | 0.0 | 0–1 | all | Chance that a PUT rewrites an already-seen key |
| `recencyBias` | number | 0.8 | 0–1 | RECENCY_BIASED | Chance of reusing a recent key |
| `recencyWindowSize` | int | 10 | ≥ 1 | RECENCY_BIASED | How many recent requests count as recent |
| `zipfExponent` | number | 1.0 | > 0 | ZIPFIAN | Skew: higher means a few keys dominate more |
| `phaseCount` | int | 4 | ≥ 1 | HOTSET_SHIFT | Number of times the hot set changes |
| `hotSetSize` | int | 10 | ≥ 1 (≤ keySpaceSize for HOTSET_SHIFT) | HOTSET_SHIFT | Keys in each phase's hot set |
| `hotSetProbability` | number | 0.9 | 0–1 | HOTSET_SHIFT | Share of traffic sent to the hot set |
| `scanStep` | int | 1 | ≥ 1 | LOOP | Step between consecutive keys |

Form tip: always show the "all" fields, and show the others only for their `type`.

What each pattern is good for: `RANDOM` is a baseline; `RECENCY_BIASED` favours LRU; `ZIPFIAN` favours LFU;
`HOTSET_SHIFT` shows LFU holding on to keys that are no longer popular; `LOOP` (bigger than the cache)
makes every policy thrash.

### 3.4 Sweep

```json
"sweep": { "parameter": "zipfExponent", "values": [0.6, 0.8, 1.0, 1.2] }
```

- `parameter`: any of `requestCount`, `keySpaceSize`, `readRatio`, `updateExistingRatio`, `recencyBias`, `recencyWindowSize`, `zipfExponent`, `phaseCount`, `hotSetSize`, `hotSetProbability`, `scanStep`. Integer settings need whole-number values.
- 1–100 distinct values. Capacity is varied through `capacities`, not through a sweep.
- Each value becomes its own workload in the results, labelled `"zipf [zipfExponent=1.2]"`, with `sweepValue: 1.2`. Values print in their shortest form: `1.0` → `1`.

### 3.5 Limits

10,000 runs in total, 20 million requests per workload, 2 billion requests in total, 100 repetitions,
1,000 timeline points, 1,000 top keys and 100 sweep values. `GET /api/options` returns these under `limits`.

---

## 4. HTTP endpoints

| Method | Path | Body | Returns |
|---|---|---|---|
| GET | `/api/health` | | `{"status":"ok"}` |
| GET | `/api/options` | | Allowed values, defaults, limits, an example request (4.1) |
| POST | `/api/validate` | request | `{valid, totalRuns, totalRequests, workloads}` (no run) |
| POST | `/api/run` | request | The **report** (blocks until done) |
| POST | `/api/jobs` | request | **202** + job (4.2). Runs in the background. |
| GET | `/api/jobs` | | `{"jobs": [job, …]}`, oldest first |
| GET | `/api/jobs/{id}` | | Job, for progress polling |
| GET | `/api/jobs/{id}/report` | | The **report**; **409** until the job is `COMPLETED` |
| DELETE | `/api/jobs/{id}` | | Job (cancels it) |

Errors are always `{"error": "message"}`: **400** for an invalid request (show the message to the user),
**404** not found, **405** wrong method, **409** report not ready, **500** unexpected.

Use `/api/jobs` for anything over about a second, so you can show a progress bar and a Cancel button.
`/api/run` is fine for small requests.

### 4.1 `GET /api/options`

```json
{
  "schemaVersion": "1.0",
  "policies": ["LRU", "LFU", "FIFO"],
  "workloadTypes": ["RANDOM", "RECENCY_BIASED", "ZIPFIAN", "HOTSET_SHIFT", "LOOP"],
  "sweepParameters": ["requestCount", "keySpaceSize", "readRatio", …],
  "integerSweepParameters": ["hotSetSize", "keySpaceSize", …],
  "workloadDefaults": { "type": "RANDOM", "requestCount": 1000, "keySpaceSize": 100, … all 14 },
  "limits": { "maxRepetitions": 100, "maxTotalRuns": 10000, … },
  "exampleRequest": { … a full valid request … }
}
```

Use `workloadDefaults` to pre-fill the workload form and `exampleRequest` as the starting state.

### 4.2 Job object

```json
{
  "jobId": "dd6846ce-94d6-4ea0-ba67-bb65d80cbc3b",
  "status": "RUNNING",
  "completedRuns": 42,
  "totalRuns": 135,
  "progress": 0.311,
  "currentRun": "LFU, capacity 100, 'zipfian', repetition 1/3",
  "submittedAt": "2026-12-11T14:50:36.925Z",
  "error": null
}
```

- `status` moves from `QUEUED` to `RUNNING`, then ends as `COMPLETED`, `FAILED` (see `error`) or `CANCELLED`.
- Jobs run one at a time. The next one waits as `QUEUED`.
- Jobs are kept in memory until the server stops.

### 4.3 Run with progress (JavaScript)

```js
const API = "http://127.0.0.1:8080/api";

async function runBenchmark(request, onProgress) {
  const res = await fetch(`${API}/jobs`, { method: "POST", body: JSON.stringify(request),
                                          headers: { "Content-Type": "application/json" } });
  const job = await res.json();
  if (!res.ok) throw new Error(job.error);                 // show to the user
  while (true) {
    const s = await (await fetch(`${API}/jobs/${job.jobId}`)).json();
    onProgress(s);                                          // s.progress (0..1), s.currentRun
    if (s.status === "COMPLETED") break;
    if (s.status === "FAILED") throw new Error(s.error);
    if (s.status === "CANCELLED") throw new Error("Cancelled");
    await new Promise(r => setTimeout(r, 300));
  }
  return (await fetch(`${API}/jobs/${job.jobId}/report`)).json();
}
// Cancel button: fetch(`${API}/jobs/${jobId}`, { method: "DELETE" })
```

---

## 5. Output: the report

```
report
├── schemaVersion          "1.0"
├── startedAt              ISO-8601 UTC
├── durationMillis         whole benchmark
├── javaVersion, availableProcessors   context for timing numbers
├── totalRuns
├── request                the request with defaults filled in (section 3 format)
├── workloads[]            one per resolved workload — what the input looked like
├── aggregates[]           one per (workload, capacity, policy) — ★ main chart data
├── winners[]              one per (workload, capacity)
└── runs[]                 one per individual run — raw detail
```

**Order** follows the request: `workloads` in run order; `aggregates` by workload, then capacity, then policy;
`winners` by workload, then capacity; `runs` by repetition, then workload, capacity, policy.
**`null` numbers** mean "no data" (e.g. a timeline window with no GETs). Draw them as gaps.

### `workloads[]`

| Field | Meaning |
|---|---|
| `label` | Unique name; matches `workloadLabel` elsewhere |
| `baseLabel` | Label from the request (differs from `label` only with a sweep) |
| `sweepValue` | Swept value or null |
| `config` | All 14 settings used |
| `requestCount`, `gets`, `puts` | Request mix |
| `distinctKeys` | Different keys requested |
| `topKeys` | `[{key, count}]`, most popular first |

### `aggregates[]` (main chart data)

| Field | Meaning |
|---|---|
| `policy`, `capacity`, `workloadLabel`, `sweepValue` | Which combination |
| `repetitions` | Runs averaged |
| `hitRate` | **stats**, 0–1. The primary metric. |
| `missRate` | stats, 0–1 |
| `evictions` | stats |
| `throughputOpsPerSec` | stats, requests per second (noisy) |
| `avgNanosPerRequest` | stats (noisy) |
| `meanTimeline` | `[{requestIndex, cumulativeHitRate, windowHitRate}]`, averaged over repetitions |

A **stats** object is `{count, mean, stddev, min, max}`. `stddev` is 0 when there's one repetition.

### `winners[]`

`{workloadLabel, sweepValue, capacity, bestPolicies: ["LFU"], bestMeanHitRate}`.
`bestPolicies` has more than one entry only on an exact tie.

### `runs[]`

`policy, capacity, workloadLabel, sweepValue, repetition (0-based), seed, requestCount, gets, puts, hits,
misses, evictions, hitRate, missRate, elapsedNanos, throughputOpsPerSec, avgNanosPerRequest, finalSize, timeline`.
`hits + misses = gets`. `puts` includes read-through fills, so `gets + puts` can exceed `requestCount`.

### Timeline points

| Field | Meaning |
|---|---|
| `requestIndex` | Requests processed so far (x-axis); the last point equals `requestCount` |
| `cumulativeHitRate` | Hit rate from the start until now (smooth) |
| `windowHitRate` | Hit rate since the previous point. **Use this to show adaptation**: it drops when a `HOTSET_SHIFT` phase changes and shows how fast each policy recovers. |

---

## 6. Charts

| Chart | Type | Data |
|---|---|---|
| Hit rate per policy, per workload | grouped bars ± `hitRate.stddev` | `aggregates` at one capacity |
| Hit rate vs capacity | one line per policy | `aggregates` of one workload; x = `capacity` |
| Hit rate vs swept setting | one line per policy | `aggregates`; x = `sweepValue`; axis title = `request.sweep.parameter` |
| Adaptation over time | one line per policy | `meanTimeline`; x = `requestIndex`, y = `windowHitRate` |
| Evictions | bars | `evictions.mean` |
| Throughput / latency | bars ± stddev | `throughputOpsPerSec` / `avgNanosPerRequest` |
| Variance across repetitions | box plot or min–max | `hitRate.min/mean/max`, or `runs[].hitRate` |
| Key popularity of the input | bars (rank vs count) | `workloads[].topKeys` |
| Who wins | table or heatmap (workload × capacity) | `winners` |

```js
// one series per policy; x = capacity
const capacityCurve = (report, label) => report.request.policies.map(p => ({
  name: p,
  points: report.aggregates.filter(a => a.workloadLabel === label && a.policy === p)
          .map(a => ({ x: a.capacity, y: a.hitRate.mean, err: a.hitRate.stddev })),
}));

// one series per policy; x = sweep value (requests with a sweep)
const sweepCurve = (report, capacity) => report.request.policies.map(p => ({
  name: p,
  points: report.aggregates.filter(a => a.capacity === capacity && a.policy === p)
          .map(a => ({ x: a.sweepValue, y: a.hitRate.mean, err: a.hitRate.stddev })),
}));

// adaptation: y may be null → gap
const adaptation = (report, label, capacity) => report.aggregates
  .filter(a => a.workloadLabel === label && a.capacity === capacity)
  .map(a => ({ name: a.policy, points: a.meanTimeline.map(t => ({ x: t.requestIndex, y: t.windowHitRate })) }));
```

Tips: show hit rates as percentages with a 0–100% axis; give each policy one fixed colour on every chart;
label timing as measured on this machine (it's noisy, unlike the exact hit and eviction counts); with
`readRatio = 0` there are no GETs, so hit rates are 0. Hide those charts or explain why they're empty.

---

## 7. Java API (desktop UI only)

```java
import com.cachescope.*;
import com.cachescope.WorkloadGenerator.Config;
import com.cachescope.WorkloadGenerator.Type;

Benchmark.Request req = new Benchmark.Request(
        List.of(Benchmark.Policy.values()),                 // policies
        List.of(50, 100, 200),                              // capacities
        List.of(new Benchmark.WorkloadSpec("zipf",
                Config.builder().type(Type.ZIPFIAN).requestCount(20_000).build())),
        new Benchmark.Sweep("zipfExponent", List.of(0.6, 0.8, 1.0)),   // or null
        3, 50, 20, true);                                   // repetitions, timelinePoints, topKeys, readThrough
// or: Benchmark.Request.fromJson(jsonText)                // throws IllegalArgumentException with a readable message

AtomicBoolean cancel = new AtomicBoolean();                 // set to true from a Stop button
// run on a background thread — it blocks:
Benchmark.Report report = Benchmark.run(req,
        (done, total, current) -> Platform.runLater(() -> progressBar.setProgress((double) done / total)),
        cancel);                                            // throws CancellationException if cancelled

report.aggregates();                                        // List<Benchmark.Aggregate>
report.aggregatesFor("zipf [zipfExponent=1]");
report.aggregate(Benchmark.Policy.LFU, 100, "zipf [zipfExponent=1]").hitRate().mean();
Json.write(report, true);                                   // the same JSON the HTTP API returns
```

Records use plain accessor names: `a.hitRate().mean()`, `r.evictions()`, `t.windowHitRate()`.
Timeline rates can be `Double.NaN` in Java (`null` in JSON).

To use a single cache directly (e.g. a step-by-step visualiser):

```java
CachePolicy cache = Benchmark.Policy.LRU.create(3);         // or new LRU(3)
cache.put(new CacheEntry("A", "1"));
CacheResult r = cache.get("A");                              // r.hit(), r.value()
cache.getContents();                                         // next eviction victim first
cache.getStats();                                            // hits(), misses(), evictions(), hitRate()
```

`getContents()` order: LRU from least recent; FIFO from oldest; LFU from lowest frequency, then least recent.
It never changes the cache.

---

## 8. Checklist for the UI agent

- [ ] Start the backend (`serve`) and load `/api/options`. Build the form from it: policy checkboxes, capacity list, workload editor with type-specific fields, optional sweep, repetitions, timeline points, read-through.
- [ ] Call `/api/validate` as the form changes, to show the run count and inline errors.
- [ ] Run with `POST /api/jobs`, poll every ~300 ms, and show `progress` and `currentRun`. Cancel with `DELETE`.
- [ ] On `COMPLETED`, fetch `/report`. On `FAILED`, show `error`.
- [ ] Draw the charts in section 6 from `aggregates`, `workloads` and `winners`. Treat `null` as a gap.
- [ ] Offer the report JSON as a download. Allow rerunning from `report.request`.
- [ ] Don't change backend files.

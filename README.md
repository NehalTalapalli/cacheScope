# CacheScope

A cache eviction policy simulator. It compares **LRU**, **LFU** and **FIFO** on reproducible,
configurable workloads and reports hit rates, evictions, timing, the spread across
repetitions and hit rate over time.

- Java 17+ and Maven. **No runtime dependencies**: it uses the JDK's built-in HTTP server and its own small JSON code. JUnit 5 is used for tests only.
- 11 source files in one package (`com.cachescope`).
- The UI is built separately. Whoever builds it should read **[INTEGRATION.md](INTEGRATION.md)**.

## Build

```bash
mvn clean package                              # compiles, runs all tests, builds target/cachescope-1.0.0.jar
java -jar target/cachescope-1.0.0.jar demo     # compare all policies on every workload type
```

## Running locally (full stack)

Run the backend and frontend in separate terminals from the repository root.

**Terminal 1 — Java API server**

```bash
mvn clean package
java -jar target/cachescope-1.0.0.jar serve --port 8080
```

**Terminal 2 — Vite frontend**

```bash
cd ui
npm install
npm run dev
```

Open the Vite URL printed in the terminal (by default, `http://localhost:5173`). The frontend's
API client in `ui/src/services/api.js` defaults to `http://127.0.0.1:8080/api`. Override it by
setting `VITE_API_BASE_URL` in the environment or in `ui/.env` before starting Vite.

## Docker & deployment

The multi-stage `Dockerfile` builds the React frontend with Node and `VITE_API_BASE_URL=/api`,
builds the Java 17 JAR, then copies the frontend's `ui/dist` output to `./static` in the Java
runtime image. The server serves the frontend (including SPA routes) from that directory alongside
the `/api` endpoints. The container launches `serve --host 0.0.0.0 --port ${PORT:-8080}`.

```bash
docker build -t cachescope .
docker run -p 8080:8080 cachescope
```

Then open `http://localhost:8080`.

## Running Locally (Full Stack)

Run the Java backend and React frontend in two terminals from the repository root.

**Terminal 1 — Java API server**

```bash
mvn clean package
java -jar target/cachescope-1.0.0.jar serve --port 8080
```

**Terminal 2 — Vite frontend**

```bash
cd ui
npm install
npm run dev
```

Open the Vite URL printed in the terminal (default `http://localhost:5173`). The API client (`ui/src/services/api.js`) defaults to `http://127.0.0.1:8080/api` and can be overridden with `VITE_API_BASE_URL` in `ui/.env`.

## Docker & Cloud Deployment

The multi-stage `Dockerfile` packages the full application into a single container:

1. Builds `ui/` with Node and `VITE_API_BASE_URL=/api`.
2. Compiles `target/cachescope-1.0.0.jar` with Maven and Java 17.
3. Copies `ui/dist` into `./static` inside an `eclipse-temurin:17-jre` runtime image and launches `serve --host 0.0.0.0 --port ${PORT:-8080}` with a 384 MB heap.

When `./static` is present, `Main.java` serves the React SPA (including client-side routes) on `/` alongside the `/api/*` endpoints.

```bash
docker build -t cachescope .
docker run -p 8080:8080 cachescope
```

Open `http://localhost:8080` once the container starts.

## Testing Without a UI

**1. Unit tests**

```bash
mvn test                                        # all tests
mvn test -Dtest=CachePolicyTest                 # single test class
```

| Test class | Covers |
|---|---|
| `CachePolicyTest` | Reference scenarios, capacity 0 and 1, updates, `clear()`, LFU tie-breaking, shared types |
| `WorkloadGeneratorTest` | Determinism, key format, the shape of each pattern, read/write mix, validation |
| `BenchmarkTest` | Exact results on known workloads, seeds, sweeps, timelines, winners, cancellation, request JSON and errors, and the HTTP API end to end |

**2. Command line**

```bash
java -jar target/cachescope-1.0.0.jar demo
java -jar target/cachescope-1.0.0.jar run examples/compare-all.json
java -jar target/cachescope-1.0.0.jar run examples/zipf-sweep.json --out report.json
```

`run` prints a summary table (timing varies by hardware):

```text
zipfian (ZIPFIAN, 20,000 requests, 1,000 keys)
  capacity  policy  hit rate (mean +/- sd)   evictions
        50  LRU     46.20% +/-  0.34%           10709
        50  LFU     56.14% +/-  0.90%            8723
        50  FIFO    40.73% +/-  0.24%           11803
  best at 50: [LFU]
```

The `--out` file matches the JSON report consumed by the UI and can also be loaded in Python (`pandas.json_normalize(report["aggregates"])`) or Power BI.

**3. HTTP API with curl**

```bash
java -jar target/cachescope-1.0.0.jar serve --port 8080       # leave running

curl http://127.0.0.1:8080/api/health
curl "http://127.0.0.1:8080/api/options?pretty=true"
curl -X POST --data @examples/zipf-sweep.json "http://127.0.0.1:8080/api/run?pretty=true"
curl -X POST --data @examples/compare-all.json http://127.0.0.1:8080/api/jobs      # returns a jobId
curl http://127.0.0.1:8080/api/jobs/JOB_ID
curl http://127.0.0.1:8080/api/jobs/JOB_ID/report
```

On Windows PowerShell, use `curl.exe`.

**Expected workload behavior (and PACS retrieval parallels):**
- **`ZIPFIAN`:** **LFU** wins by retaining frequently referenced studies/keys while resisting one-off long-tail reads.
- **`RECENCY_BIASED` & `HOTSET_SHIFT`:** **LRU** wins—modeling active clinical reading sessions, shift handovers, or sudden trauma/STAT bursts where working sets rotate abruptly and **LFU** lags due to stale frequency counts.
- **`LOOP`:** All policies drop near `0%` when a sequential scan (such as batch archival migration) exceeds cache capacity.
- **`RANDOM`:** All three perform similarly near `capacity ÷ keySpaceSize`.

## Design

| Component | Role |
|---|---|
| `CachePolicy.java` | Abstract base class. It owns the rules all policies share (counting, capacity 0, updates, `clear`), so each policy only decides what to evict. |
| `LRU.java` | `LinkedHashMap` in access order (a HashMap plus a doubly linked list). The first entry is the least recently used. O(1). |
| `FIFO.java` | `LinkedHashMap` in insertion order. Hits and updates don't move keys. The first entry is the oldest. O(1). |
| `LFU.java` | key → (value, frequency) map, plus frequency → `LinkedHashSet` of keys, plus `minFrequency`. Evicts the least recently used key at the lowest frequency. O(1), with no scanning or sorting on requests. |
| `CacheEntry`, `CacheResult`, `CacheStats` | Small immutable records |
| `WorkloadGenerator.java` | 5 patterns (RANDOM, RECENCY_BIASED, ZIPFIAN with a precomputed CDF, HOTSET_SHIFT, LOOP), with a seeded `SplittableRandom` and a `Config` record plus builder |
| `Benchmark.java` | Input (`Request`), the runner, and output records (`Report`, `Aggregate`, `Run`, …) |
| `Json.java` | Minimal parser and writer. It writes any record automatically, so the JSON always matches the Java types. |
| `Main.java` | Command line, plus the HTTP server with background jobs |

**Benchmark method:** Each repetition's workload is generated once and shared across every policy and capacity for a fair comparison. Repetition *r* uses `seed + r` to measure variance across runs. Hit, miss, and eviction counts are exact and deterministic; timing is measured strictly over the request loop and averaged over 3+ repetitions.

## Assumptions

- `LinkedHashMap` and `LinkedHashSet` are a HashMap/HashSet plus a doubly linked list, the structure the spec asks for. Using the JDK's versions instead of writing one by hand keeps the code short; behaviour and O(1) cost are unchanged.
- LRU treats `put` on an existing key as a use, so the key moves to most recent. LFU and FIFO change only the value, as the spec says.
- `HOTSET_SHIFT` uses one extra setting not in the spec, `hotSetProbability` (default 0.9).
- The server binds to `127.0.0.1` (this machine only), has no login, and allows requests from any origin (CORS `*`), because it's meant as a local backend for the UI. Jobs live in memory and run one at a time.
- Tests were run in the build environment with a JUnit stand-in (all 34 pass), because Maven couldn't download packages there. The CLI and HTTP API were also run end to end. **Run `mvn clean test` once on a normal machine.**

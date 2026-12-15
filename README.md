# CacheScope

A cache eviction policy simulator and benchmarker designed for evaluating **PACS (Picture Archiving and Communication System)** storage tiers and general caching workloads. It compares **LRU**, **LFU**, and **FIFO** on reproducible, configurable workloads and reports hit rates, evictions, latency, spread across repetitions, and hit rate over time.

- **Backend:** Java 17+ and Maven with **zero third-party runtime dependencies**—uses the JDK's built-in `HttpServer` and custom JSON serialization (11 source files in `com.cachescope`; JUnit 5 is used for tests only).
- **Frontend:** React + Vite dashboard in `ui/` for configuring PACS/cache workloads, running background benchmark jobs, and visualizing results.
- **Deployment:** Single multi-stage `Dockerfile` that compiles both the frontend and backend into one self-contained image. You can visit the full implementation at [https://cachescope-gv6t.onrender.com/](https://cachescope-gv6t.onrender.com/)


## Project Structure

```text
cachescope/
├── pom.xml                         # Maven configuration (Java 17, JUnit 5)
├── Dockerfile                      # Multi-stage build (React UI + Java 17 server)
├── examples/                       # Sample JSON benchmark configurations
├── src/
│   ├── main/java/com/cachescope/   # Eviction policies, workload generator, benchmark engine, HTTP/SPA server
│   └── test/java/com/cachescope/   # JUnit 5 test suites
└── ui/                             # React + Vite frontend
```

## Build

```bash
mvn clean package                              # compiles, runs all tests, builds target/cachescope-1.0.0.jar
java -jar target/cachescope-1.0.0.jar demo     # compare all policies on every workload type
```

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
3. Copies `ui/dist` into `./static` inside an `eclipse-temurin:17-jre-alpine` runtime image and launches `serve --host 0.0.0.0 --port ${PORT:-8080}` with `-XX:MaxRAMPercentage=75.0`.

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

curl [http://127.0.0.1:8080/api/health](http://127.0.0.1:8080/api/health)
curl "[http://127.0.0.1:8080/api/options?pretty=true](http://127.0.0.1:8080/api/options?pretty=true)"
curl -X POST --data @examples/zipf-sweep.json "[http://127.0.0.1:8080/api/run?pretty=true](http://127.0.0.1:8080/api/run?pretty=true)"
curl -X POST --data @examples/compare-all.json [http://127.0.0.1:8080/api/jobs](http://127.0.0.1:8080/api/jobs)      # returns a jobId
curl [http://127.0.0.1:8080/api/jobs/](http://127.0.0.1:8080/api/jobs/)<jobId>
curl [http://127.0.0.1:8080/api/jobs/](http://127.0.0.1:8080/api/jobs/)<jobId>/report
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
| `CachePolicy.java` | Abstract base class owning shared rules (hit/miss counting, capacity 0, updates, `clear`), leaving eviction selection to subclasses. |
| `LRU.java` | `LinkedHashMap` in access order (HashMap + doubly linked list). Evicts the least recently used entry in $O(1)$. |
| `FIFO.java` | `LinkedHashMap` in insertion order. Hits and updates do not move keys; evicts the oldest entry in $O(1)$. |
| `LFU.java` | Key $\to$ (value, frequency) map, frequency $\to$ `LinkedHashSet` of keys, and `minFrequency`. Evicts the least recently used key at the lowest frequency in $O(1)$. |
| `CacheEntry`, `CacheResult`, `CacheStats` | Small immutable records for entries, operation outcomes, and metrics. |
| `WorkloadGenerator.java` | 5 workload patterns (`RANDOM`, `RECENCY_BIASED`, `ZIPFIAN` with a precomputed CDF, `HOTSET_SHIFT`, `LOOP`) backed by a seeded `SplittableRandom` and `Config.Builder`. |
| `Benchmark.java` | Input (`Request`) validation, runner, progress/cancellation hooks, and output records (`Report`, `Aggregate`, `Run`, `Winner`). |
| `Json.java` | Minimal zero-dependency JSON parser and record serializer. |
| `Main.java` | CLI entry point, REST API server with sequential background job execution, and static SPA serving from `./static`. |
| `ui/` | React + Vite frontend for configuring benchmarks, polling job progress, and rendering comparison charts. |

**Benchmark method:** Each repetition's workload is generated once and shared across every policy and capacity for a fair comparison. Repetition *r* uses `seed + r` to measure variance across runs. Hit, miss, and eviction counts are exact and deterministic; timing is measured strictly over the request loop and averaged over 3+ repetitions.

## Assumptions

- `LinkedHashMap` and `LinkedHashSet` provide the HashMap/HashSet plus doubly linked list structures needed for $O(1)$ operations without custom pointer boilerplate.
- `LRU` treats `put` on an existing key as an access (moving it to most recent), whereas `LFU` and `FIFO` update the value in place without altering eviction order.
- `HOTSET_SHIFT` uses `hotSetProbability` (default `0.9`).
- `serve` binds to `127.0.0.1` by default for local development (`0.0.0.0` in Docker), requires no login, and enables CORS (`*`). Jobs are stored in memory and executed one at a time on a single worker thread so concurrent runs do not distort timing measurements.
# CacheScope

A cache eviction policy simulator. It compares **LRU**, **LFU** and **FIFO** on reproducible,
configurable workloads and reports hit rates, evictions, timing, the spread across
repetitions and hit rate over time. CacheScope includes a Java 17 backend and a React + Vite
frontend in `ui/`.

- Java 17+ and Maven. The backend has no third-party runtime dependencies: it uses the JDK's built-in HTTP server and its own small JSON code. JUnit 5 is used for tests only.
- The backend has 11 Java source files in one package (`com.cachescope`).

You can visit the full implementation here: [https://cachescope-gv6t.onrender.com/](https://cachescope-gv6t.onrender.com/)

## Project structure

```text
.
├── pom.xml
├── Dockerfile
├── src/
│   ├── main/java/com/cachescope/
│   └── test/java/com/cachescope/
└── ui/                         # React + Vite frontend
```

## Build

```bash
mvn clean package                              # compiles, runs the tests, builds target/cachescope-1.0.0.jar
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

## Testing without a UI

**1. Unit tests**

```bash
mvn test                                        # all tests
mvn test -Dtest=CachePolicyTest                 # one class
```

| Test class | Covers |
|---|---|
| `CachePolicyTest` | The spec's reference scenarios, capacity 0 and 1, updates, `clear()`, LFU tie-breaking, shared types |
| `WorkloadGeneratorTest` | Determinism, key format, the shape of each pattern, read/write mix, validation |
| `BenchmarkTest` | Exact results on known workloads, seeds, sweeps, timelines, winners, cancellation, request JSON and errors, and the HTTP API end to end |

**2. Command line**

```bash
java -jar target/cachescope-1.0.0.jar demo
java -jar target/cachescope-1.0.0.jar run examples/compare-all.json
java -jar target/cachescope-1.0.0.jar run examples/zipf-sweep.json --out report.json
```

`run` prints a table like this one (timing will differ on your machine):

```
zipfian (ZIPFIAN, 20,000 requests, 1,000 keys)
  capacity  policy  hit rate (mean +/- sd)   evictions
        50  LRU     46.20% +/-  0.34%           10709
        50  LFU     56.14% +/-  0.90%            8723
        50  FIFO    40.73% +/-  0.24%           11803
  best at 50: [LFU]
```

The `--out` file is the same JSON report the UI receives. You can also load it in Python
(`pandas.json_normalize(report["aggregates"])`) or Power BI to make the graphs yourself.

**3. HTTP API with curl**

```bash
java -jar target/cachescope-1.0.0.jar serve --port 8080       # leave running

curl http://127.0.0.1:8080/api/health
curl "http://127.0.0.1:8080/api/options?pretty=true"
curl -X POST --data @examples/zipf-sweep.json "http://127.0.0.1:8080/api/run?pretty=true"
curl -X POST --data @examples/compare-all.json http://127.0.0.1:8080/api/jobs      # returns a jobId
curl http://127.0.0.1:8080/api/jobs/<jobId>
curl http://127.0.0.1:8080/api/jobs/<jobId>/report
```

On Windows PowerShell, use `curl.exe`. Postman works too.

**What correct results look like:** LFU wins `ZIPFIAN`. LRU wins `RECENCY_BIASED` and `HOTSET_SHIFT`,
with LFU far behind on the hot-set shift. Every policy is near 0% on a `LOOP` bigger than the cache.
On `RANDOM` all three are about equal, near capacity ÷ keySpaceSize.

## Design

| File | Role |
|---|---|
| `CachePolicy.java` | Abstract base class. It owns the rules all policies share (counting, capacity 0, updates, `clear`), so each policy only decides what to evict. |
| `LRU.java` | `LinkedHashMap` in access order (a HashMap plus a doubly linked list). The first entry is the least recently used. O(1). |
| `FIFO.java` | `LinkedHashMap` in insertion order. Hits and updates don't move keys. The first entry is the oldest. O(1). |
| `LFU.java` | key → (value, frequency) map, plus frequency → `LinkedHashSet` of keys, plus `minFrequency`. Evicts the least recently used key at the lowest frequency. O(1), with no scanning or sorting on requests. |
| `CacheEntry`, `CacheResult`, `CacheStats` | Small immutable records |
| `WorkloadGenerator.java` | 5 patterns (RANDOM, RECENCY_BIASED, ZIPFIAN with a precomputed CDF, HOTSET_SHIFT, LOOP), with a seeded `SplittableRandom` and a `Config` record plus builder |
| `Benchmark.java` | Input (`Request`), the runner, and output records (`Report`, `Aggregate`, `Run`, …) |
| `Json.java` | Minimal parser and writer. It writes any record automatically, so the JSON always matches the Java types. |
| `Main.java` | Command line, HTTP server with background jobs, and static SPA serving from `./static` |
| `ui/` | React + Vite frontend, including the API client and visualization components |

**Benchmark method:** each repetition's workload is generated once and shared by every policy and
capacity, so the comparison is fair. Repetition *r* uses seed `seed + r`, which gives the spread
across repetitions. Hit, miss and eviction counts are exact and reproducible. Timing is measured
on the request loop only and is noisy, so compare means over 3+ repetitions.

## Assumptions

- `LinkedHashMap` and `LinkedHashSet` are a HashMap/HashSet plus a doubly linked list, the structure the spec asks for. Using the JDK's versions instead of writing one by hand keeps the code short; behaviour and O(1) cost are unchanged.
- LRU treats `put` on an existing key as a use, so the key moves to most recent. LFU and FIFO change only the value, as the spec says.
- `HOTSET_SHIFT` uses one extra setting not in the spec, `hotSetProbability` (default 0.9).
- The `serve` command binds to `127.0.0.1` by default; Docker overrides this to `0.0.0.0` so the container can receive external connections. The server has no login and allows requests from any origin (CORS `*`). Jobs live in memory and run one at a time.

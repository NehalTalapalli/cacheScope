package com.cachescope;

import com.cachescope.WorkloadGenerator.Config;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.CancellationException;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * The benchmarking module: takes a {@link Request} from the UI, runs every combination of
 * policy × capacity × workload × repetition, and returns a {@link Report} with everything the
 * UI needs to draw its graphs.
 *
 * <p>Fairness: for each repetition and workload the request list is generated once and every
 * policy and capacity runs on that same list. Repetition r uses seed {@code seed + r}.
 * Hit/miss/eviction counts are deterministic; only timing varies between runs.
 *
 * <p>Every record below is converted to JSON automatically by {@link Json} (field name = JSON key),
 * so the Java types and the JSON the UI receives always match.
 */
public final class Benchmark {

    public static final String SCHEMA_VERSION = "1.0";
    public static final int MAX_REPETITIONS = 100;
    public static final int MAX_TIMELINE_POINTS = 1000;
    public static final int MAX_TOP_KEYS = 1000;
    public static final int MAX_TOTAL_RUNS = 10_000;
    public static final int MAX_REQUESTS_PER_WORKLOAD = 20_000_000;
    public static final long MAX_TOTAL_REQUESTS = 2_000_000_000L;
    public static final int MAX_SWEEP_VALUES = 100;

    /** Workload settings that a sweep may vary (whole-number ones marked in {@link #INTEGER_PARAMETERS}). */
    public static final List<String> SWEEP_PARAMETERS = List.of("requestCount", "keySpaceSize", "readRatio",
            "updateExistingRatio", "recencyBias", "recencyWindowSize", "zipfExponent", "phaseCount",
            "hotSetSize", "hotSetProbability", "scanStep");
    public static final Set<String> INTEGER_PARAMETERS = Set.of("requestCount", "keySpaceSize",
            "recencyWindowSize", "phaseCount", "hotSetSize", "scanStep");

    private Benchmark() {
    }

    // ================================================================== input

    public enum Policy {
        LRU, LFU, FIFO;

        public CachePolicy create(int capacity) {
            switch (this) {
                case LRU: return new com.cachescope.LRU(capacity);
                case LFU: return new com.cachescope.LFU(capacity);
                default: return new com.cachescope.FIFO(capacity);
            }
        }
    }

    /** A named workload. */
    public record WorkloadSpec(String label, Config config) {
        public WorkloadSpec {
            if (label == null || label.isBlank()) throw new IllegalArgumentException("workload label must not be blank");
            if (config == null) throw new IllegalArgumentException("workload '" + label + "' needs a config");
        }
    }

    /** Runs the single workload once per value of one setting, e.g. zipfExponent over [0.6, 0.8, 1.0]. */
    public record Sweep(String parameter, List<Double> values) {
        public Sweep {
            String canonical = null;
            for (String p : SWEEP_PARAMETERS) {
                if (p.equalsIgnoreCase(parameter)) canonical = p;
            }
            if (canonical == null) {
                throw new IllegalArgumentException("unknown sweep parameter '" + parameter + "'; valid: " + SWEEP_PARAMETERS);
            }
            parameter = canonical;
            if (values == null || values.isEmpty() || values.size() > MAX_SWEEP_VALUES) {
                throw new IllegalArgumentException("sweep needs 1.." + MAX_SWEEP_VALUES + " values");
            }
            if (new HashSet<>(values).size() != values.size()) throw new IllegalArgumentException("sweep values must be distinct");
            for (Double v : values) {
                if (v == null || !Double.isFinite(v)) throw new IllegalArgumentException("sweep values must be finite numbers");
                if (INTEGER_PARAMETERS.contains(parameter) && v != Math.rint(v)) {
                    throw new IllegalArgumentException(parameter + " needs whole-number sweep values, got " + v);
                }
            }
            values = List.copyOf(values);
        }

        Config apply(Config c, double v) {
            WorkloadGenerator.Builder b = c.toBuilder();
            int i = (int) v;
            switch (parameter) {
                case "requestCount": b.requestCount(i); break;
                case "keySpaceSize": b.keySpaceSize(i); break;
                case "readRatio": b.readRatio(v); break;
                case "updateExistingRatio": b.updateExistingRatio(v); break;
                case "recencyBias": b.recencyBias(v); break;
                case "recencyWindowSize": b.recencyWindowSize(i); break;
                case "zipfExponent": b.zipfExponent(v); break;
                case "phaseCount": b.phaseCount(i); break;
                case "hotSetSize": b.hotSetSize(i); break;
                case "hotSetProbability": b.hotSetProbability(v); break;
                default: b.scanStep(i); break;
            }
            return b.build();
        }
    }

    /** A workload after the sweep is applied: what actually runs. */
    public record Workload(String label, String baseLabel, Double sweepValue, Config config) {
    }

    /**
     * Everything the UI chooses. Validated on construction; errors are readable messages for the user.
     *
     * @param policies       policies to compare (order kept)
     * @param capacities     cache sizes (order kept)
     * @param workloads      named workloads
     * @param sweep          optional (null); needs exactly one workload
     * @param repetitions    runs per combination, seeds seed, seed+1, ... (1..100)
     * @param timelinePoints points per hit-rate-over-time series, 0 = off (0..1000)
     * @param topKeys        most-requested keys listed per workload (0..1000)
     * @param readThrough    if true, a GET miss is followed by a PUT of that key
     */
    public record Request(List<Policy> policies, List<Integer> capacities, List<WorkloadSpec> workloads,
                          Sweep sweep, int repetitions, int timelinePoints, int topKeys, boolean readThrough) {

        public Request {
            policies = nonEmptyDistinct("policies", policies);
            capacities = nonEmptyDistinct("capacities", capacities);
            workloads = nonEmpty("workloads", workloads);
            for (int c : capacities) {
                if (c < 0) throw new IllegalArgumentException("capacities must be >= 0, got " + c);
            }
            Set<String> labels = new HashSet<>();
            for (WorkloadSpec w : workloads) {
                if (!labels.add(w.label())) throw new IllegalArgumentException("duplicate workload label '" + w.label() + "'");
            }
            if (sweep != null && workloads.size() != 1) {
                throw new IllegalArgumentException("a sweep needs exactly one workload, got " + workloads.size());
            }
            range("repetitions", repetitions, 1, MAX_REPETITIONS);
            range("timelinePoints", timelinePoints, 0, MAX_TIMELINE_POINTS);
            range("topKeys", topKeys, 0, MAX_TOP_KEYS);
            // Resolve once here so a bad sweep value or an oversized benchmark fails immediately.
            List<Workload> resolved = resolve(workloads, sweep);
            long perRep = 0;
            for (Workload w : resolved) {
                if (w.config().requestCount() > MAX_REQUESTS_PER_WORKLOAD) {
                    throw new IllegalArgumentException("workload '" + w.label() + "' has more than "
                            + MAX_REQUESTS_PER_WORKLOAD + " requests");
                }
                perRep += w.config().requestCount();
            }
            long runs = (long) repetitions * resolved.size() * capacities.size() * policies.size();
            if (runs > MAX_TOTAL_RUNS) {
                throw new IllegalArgumentException("this would be " + runs + " runs; the maximum is " + MAX_TOTAL_RUNS);
            }
            if (perRep * repetitions * capacities.size() * policies.size() > MAX_TOTAL_REQUESTS) {
                throw new IllegalArgumentException("this would process more than " + MAX_TOTAL_REQUESTS + " requests");
            }
        }

        /** The workloads that actually run (one per sweep value when there is a sweep). */
        public List<Workload> resolvedWorkloads() {
            return resolve(workloads, sweep);
        }

        public int totalRuns() {
            return repetitions * resolvedWorkloads().size() * capacities.size() * policies.size();
        }

        public long totalRequests() {
            long perRep = 0;
            for (Workload w : resolvedWorkloads()) perRep += w.config().requestCount();
            return perRep * repetitions * capacities.size() * policies.size();
        }

        /** Parses a request from JSON (the format in INTEGRATION.md). Unknown fields are rejected. */
        public static Request fromJson(String json) {
            return fromMap(new Json.Obj(Json.parse(json), "request"));
        }

        static Request fromMap(Json.Obj o) {
            List<Policy> policies = new ArrayList<>();
            if (o.has("policies")) {
                for (Object p : o.list("policies")) policies.add(parsePolicy(p));
            } else {
                policies.addAll(List.of(Policy.values()));
            }
            List<Integer> capacities = new ArrayList<>();
            List<Object> caps = o.list("capacities");
            for (int i = 0; i < caps.size(); i++) capacities.add(Json.Obj.toInt(caps.get(i), "request.capacities[" + i + "]"));
            List<WorkloadSpec> workloads = new ArrayList<>();
            List<Object> ws = o.list("workloads");
            for (int i = 0; i < ws.size(); i++) {
                Json.Obj w = new Json.Obj(ws.get(i), "request.workloads[" + i + "]");
                String label = w.str("label", null);
                Config c = w.has("config") ? configFromMap(w.obj("config"), label) : Config.builder().build();
                w.done();
                workloads.add(new WorkloadSpec(label, c));
            }
            Sweep sweep = null;
            if (o.has("sweep") && o.raw("sweep") != null) {
                Json.Obj s = o.obj("sweep");
                List<Double> values = new ArrayList<>();
                for (Object v : s.list("values")) values.add(Json.Obj.toDouble(v, "request.sweep.values[]"));
                sweep = new Sweep(s.str("parameter", null), values);
                s.done();
            }
            Request r = new Request(policies, capacities, workloads, sweep,
                    o.integer("repetitions", 1), o.integer("timelinePoints", 50),
                    o.integer("topKeys", 20), o.bool("readThrough", true));
            o.done();
            return r;
        }

        static Config configFromMap(Json.Obj c, String label) {
            WorkloadGenerator.Builder b = Config.builder();
            if (c.has("type")) b.type(parseType(c.str("type", null)));
            if (c.has("requestCount")) b.requestCount(c.integer("requestCount", 0));
            if (c.has("keySpaceSize")) b.keySpaceSize(c.integer("keySpaceSize", 0));
            if (c.has("seed")) b.seed(c.lng("seed", 0));
            if (c.has("keyPrefix")) b.keyPrefix(c.str("keyPrefix", null));
            if (c.has("readRatio")) b.readRatio(c.num("readRatio", 0));
            if (c.has("updateExistingRatio")) b.updateExistingRatio(c.num("updateExistingRatio", 0));
            if (c.has("recencyBias")) b.recencyBias(c.num("recencyBias", 0));
            if (c.has("recencyWindowSize")) b.recencyWindowSize(c.integer("recencyWindowSize", 0));
            if (c.has("zipfExponent")) b.zipfExponent(c.num("zipfExponent", 0));
            if (c.has("phaseCount")) b.phaseCount(c.integer("phaseCount", 0));
            if (c.has("hotSetSize")) b.hotSetSize(c.integer("hotSetSize", 0));
            if (c.has("hotSetProbability")) b.hotSetProbability(c.num("hotSetProbability", 0));
            if (c.has("scanStep")) b.scanStep(c.integer("scanStep", 0));
            c.done();
            try {
                return b.build();
            } catch (IllegalArgumentException e) {
                throw new IllegalArgumentException("workload '" + label + "': " + e.getMessage(), e);
            }
        }

        private static List<Workload> resolve(List<WorkloadSpec> specs, Sweep sweep) {
            List<Workload> out = new ArrayList<>();
            for (WorkloadSpec s : specs) {
                if (sweep == null) {
                    out.add(new Workload(s.label(), s.label(), null, s.config()));
                    continue;
                }
                for (double v : sweep.values()) {
                    String text = BigDecimal.valueOf(v).stripTrailingZeros().toPlainString();
                    Config c;
                    try {
                        c = sweep.apply(s.config(), v);
                    } catch (IllegalArgumentException e) {
                        throw new IllegalArgumentException("sweep value " + text + " is invalid: " + e.getMessage(), e);
                    }
                    out.add(new Workload(s.label() + " [" + sweep.parameter() + "=" + text + "]", s.label(), v, c));
                }
            }
            return out;
        }
    }

    // ================================================================== output

    /** mean ± stddev (sample, n−1; 0 for one value), min, max over repetitions. NaN values are skipped. */
    public record Stats(int count, double mean, double stddev, double min, double max) {
        static Stats of(double[] values) {
            int n = 0;
            double sum = 0, min = Double.POSITIVE_INFINITY, max = Double.NEGATIVE_INFINITY;
            for (double v : values) {
                if (Double.isNaN(v)) continue;
                n++;
                sum += v;
                min = Math.min(min, v);
                max = Math.max(max, v);
            }
            if (n == 0) return new Stats(0, Double.NaN, Double.NaN, Double.NaN, Double.NaN);
            double mean = sum / n, sq = 0;
            for (double v : values) {
                if (!Double.isNaN(v)) sq += (v - mean) * (v - mean);
            }
            return new Stats(n, mean, n > 1 ? Math.sqrt(sq / (n - 1)) : 0.0, min, max);
        }
    }

    /** One point of a hit-rate-over-time series. Rates are NaN (null in JSON) when there were no GETs. */
    public record Point(long requestIndex, double cumulativeHitRate, double windowHitRate) {
    }

    /** One run: one policy, capacity, workload and repetition. */
    public record Run(Policy policy, int capacity, String workloadLabel, Double sweepValue, int repetition, long seed,
                      int requestCount, long gets, long puts, long hits, long misses, long evictions,
                      double hitRate, double missRate, long elapsedNanos, double throughputOpsPerSec,
                      double avgNanosPerRequest, int finalSize, List<Point> timeline) {
    }

    /** One (workload, capacity, policy) combination summarised over repetitions. Main chart data. */
    public record Aggregate(Policy policy, int capacity, String workloadLabel, Double sweepValue, int repetitions,
                            Stats hitRate, Stats missRate, Stats evictions, Stats throughputOpsPerSec,
                            Stats avgNanosPerRequest, List<Point> meanTimeline) {
    }

    public record KeyCount(String key, long count) {
    }

    /** The shape of a workload (repetition 0), for graphing the input. */
    public record WorkloadSummary(String label, String baseLabel, Double sweepValue, Config config,
                                  int requestCount, long gets, long puts, int distinctKeys, List<KeyCount> topKeys) {
    }

    /** Best mean hit rate for one (workload, capacity). Several policies only on an exact tie. */
    public record Winner(String workloadLabel, Double sweepValue, int capacity, List<Policy> bestPolicies,
                         double bestMeanHitRate) {
    }

    public record Report(String schemaVersion, String startedAt, long durationMillis, String javaVersion,
                         int availableProcessors, int totalRuns, Request request, List<WorkloadSummary> workloads,
                         List<Aggregate> aggregates, List<Winner> winners, List<Run> runs) {

        public List<Aggregate> aggregatesFor(String workloadLabel) {
            List<Aggregate> out = new ArrayList<>();
            for (Aggregate a : aggregates) if (a.workloadLabel().equals(workloadLabel)) out.add(a);
            return out;
        }

        public Aggregate aggregate(Policy policy, int capacity, String workloadLabel) {
            for (Aggregate a : aggregates) {
                if (a.policy() == policy && a.capacity() == capacity && a.workloadLabel().equals(workloadLabel)) return a;
            }
            return null;
        }
    }

    /** Receives progress after every run. */
    @FunctionalInterface
    public interface Progress {
        void update(int completedRuns, int totalRuns, String currentRun);
    }

    // ================================================================== running

    /** Runs without progress or cancellation. */
    public static Report run(Request request) {
        return run(request, null, null);
    }

    /**
     * Runs the benchmark on the calling thread.
     *
     * @param progress may be null
     * @param cancel   may be null; setting it to true stops the run with a {@link CancellationException}
     */
    public static Report run(Request request, Progress progress, AtomicBoolean cancel) {
        if (request == null) throw new IllegalArgumentException("request must not be null");
        AtomicBoolean stop = cancel == null ? new AtomicBoolean() : cancel;
        Instant started = Instant.now();
        long t0 = System.nanoTime();
        List<Workload> workloads = request.resolvedWorkloads();
        int total = request.totalRuns();
        int done = 0;
        List<Run> runs = new ArrayList<>(total);
        List<WorkloadSummary> summaries = new ArrayList<>();

        for (int rep = 0; rep < request.repetitions(); rep++) {
            for (Workload w : workloads) {
                checkCancelled(stop);
                Config cfg = w.config().toBuilder().seed(w.config().seed() + rep).build();
                List<WorkloadGenerator.Request> reqs = new WorkloadGenerator(cfg).generate();
                if (rep == 0) summaries.add(summarise(w, reqs, request.topKeys()));
                CacheEntry[] entries = new CacheEntry[reqs.size()]; // built before timing starts
                for (int i = 0; i < entries.length; i++) entries[i] = new CacheEntry(reqs.get(i).key(), "v" + i);

                for (int capacity : request.capacities()) {
                    for (Policy policy : request.policies()) {
                        checkCancelled(stop);
                        runs.add(runOne(policy, capacity, w, rep, cfg.seed(), reqs, entries, request, stop));
                        done++;
                        if (progress != null) {
                            progress.update(done, total, policy + ", capacity " + capacity + ", '" + w.label()
                                    + "', repetition " + (rep + 1) + "/" + request.repetitions());
                        }
                    }
                }
            }
        }
        List<Aggregate> aggregates = aggregate(request, workloads, runs);
        return new Report(SCHEMA_VERSION, started.toString(), (System.nanoTime() - t0) / 1_000_000,
                System.getProperty("java.version"), Runtime.getRuntime().availableProcessors(), total, request,
                summaries, aggregates, winners(request, aggregates), runs);
    }

    private static Run runOne(Policy policy, int capacity, Workload w, int rep, long seed,
                              List<WorkloadGenerator.Request> reqs, CacheEntry[] entries, Request request,
                              AtomicBoolean stop) {
        CachePolicy cache = policy.create(capacity);
        int n = reqs.size();
        int points = Math.min(request.timelinePoints(), n);
        int window = points == 0 ? Integer.MAX_VALUE : (n + points - 1) / points;
        List<Point> timeline = new ArrayList<>(points);
        long gets = 0, hits = 0, puts = 0, winGets = 0, winHits = 0;

        long start = System.nanoTime();
        for (int i = 0; i < n; i++) {
            WorkloadGenerator.Request r = reqs.get(i);
            if (r.isWrite()) {
                cache.put(entries[i]);
                puts++;
            } else {
                gets++;
                winGets++;
                if (cache.get(r.key()).hit()) {
                    hits++;
                    winHits++;
                } else if (request.readThrough()) {
                    cache.put(entries[i]);
                    puts++;
                }
            }
            if (points > 0 && ((i + 1) % window == 0 || i == n - 1)) {
                timeline.add(new Point(i + 1, gets == 0 ? Double.NaN : (double) hits / gets,
                        winGets == 0 ? Double.NaN : (double) winHits / winGets));
                winGets = 0;
                winHits = 0;
            }
            if ((i & 0xFFFF) == 0xFFFF) checkCancelled(stop);
        }
        long elapsed = Math.max(1, System.nanoTime() - start);

        CacheStats s = cache.getStats();
        return new Run(policy, capacity, w.label(), w.sweepValue(), rep, seed, n, gets, puts, s.hits(), s.misses(),
                s.evictions(), s.hitRate(), s.missRate(), elapsed, n == 0 ? 0 : n / (elapsed / 1e9),
                n == 0 ? 0 : (double) elapsed / n, cache.size(), timeline);
    }

    private static WorkloadSummary summarise(Workload w, List<WorkloadGenerator.Request> reqs, int topLimit) {
        Map<String, long[]> counts = new HashMap<>();
        long gets = 0;
        for (WorkloadGenerator.Request r : reqs) {
            if (!r.isWrite()) gets++;
            counts.computeIfAbsent(r.key(), k -> new long[1])[0]++;
        }
        List<KeyCount> all = new ArrayList<>();
        counts.forEach((k, c) -> all.add(new KeyCount(k, c[0])));
        all.sort(Comparator.comparingLong(KeyCount::count).reversed().thenComparing(KeyCount::key));
        return new WorkloadSummary(w.label(), w.baseLabel(), w.sweepValue(), w.config(), reqs.size(), gets,
                reqs.size() - gets, counts.size(), List.copyOf(all.subList(0, Math.min(topLimit, all.size()))));
    }

    private static List<Aggregate> aggregate(Request request, List<Workload> workloads, List<Run> runs) {
        Map<String, List<Run>> groups = new LinkedHashMap<>(); // ordered: workload, capacity, policy
        for (Workload w : workloads) {
            for (int c : request.capacities()) {
                for (Policy p : request.policies()) groups.put(w.label() + '\0' + c + '\0' + p, new ArrayList<>());
            }
        }
        for (Run r : runs) groups.get(r.workloadLabel() + '\0' + r.capacity() + '\0' + r.policy()).add(r);

        List<Aggregate> out = new ArrayList<>();
        for (List<Run> g : groups.values()) {
            int k = g.size();
            double[] hit = new double[k], miss = new double[k], ev = new double[k], tp = new double[k], ns = new double[k];
            for (int i = 0; i < k; i++) {
                Run r = g.get(i);
                hit[i] = r.hitRate();
                miss[i] = r.missRate();
                ev[i] = r.evictions();
                tp[i] = r.throughputOpsPerSec();
                ns[i] = r.avgNanosPerRequest();
            }
            // Mean timeline: all repetitions have the same requestCount, so their points line up.
            List<Point> mean = new ArrayList<>();
            for (int p = 0; p < g.get(0).timeline().size(); p++) {
                double[] cum = new double[k], win = new double[k];
                for (int i = 0; i < k; i++) {
                    cum[i] = g.get(i).timeline().get(p).cumulativeHitRate();
                    win[i] = g.get(i).timeline().get(p).windowHitRate();
                }
                mean.add(new Point(g.get(0).timeline().get(p).requestIndex(), Stats.of(cum).mean(), Stats.of(win).mean()));
            }
            Run f = g.get(0);
            out.add(new Aggregate(f.policy(), f.capacity(), f.workloadLabel(), f.sweepValue(), k, Stats.of(hit),
                    Stats.of(miss), Stats.of(ev), Stats.of(tp), Stats.of(ns), mean));
        }
        return out;
    }

    private static List<Winner> winners(Request request, List<Aggregate> aggregates) {
        List<Winner> out = new ArrayList<>();
        int size = request.policies().size(); // aggregates come in blocks of one per policy
        for (int i = 0; i < aggregates.size(); i += size) {
            List<Aggregate> block = aggregates.subList(i, i + size);
            double best = block.stream().mapToDouble(a -> a.hitRate().mean()).max().orElse(Double.NaN);
            List<Policy> bestPolicies = new ArrayList<>();
            for (Aggregate a : block) if (a.hitRate().mean() == best) bestPolicies.add(a.policy());
            Aggregate f = block.get(0);
            out.add(new Winner(f.workloadLabel(), f.sweepValue(), f.capacity(), bestPolicies, best));
        }
        return out;
    }

    // ================================================================== helpers

    private static void checkCancelled(AtomicBoolean stop) {
        if (stop.get()) throw new CancellationException("benchmark cancelled");
    }

    private static void range(String name, int v, int min, int max) {
        if (v < min || v > max) throw new IllegalArgumentException(name + " must be " + min + ".." + max + ", got " + v);
    }

    private static <T> List<T> nonEmptyDistinct(String name, List<T> list) {
        List<T> copy = nonEmpty(name, list);
        if (new HashSet<>(copy).size() != copy.size()) throw new IllegalArgumentException(name + " has duplicates");
        return copy;
    }

    private static <T> List<T> nonEmpty(String name, List<T> list) {
        if (list == null || list.isEmpty()) throw new IllegalArgumentException(name + " must not be empty");
        for (T t : list) {
            if (t == null) throw new IllegalArgumentException(name + " must not contain null");
        }
        return List.copyOf(list);
    }

    static Policy parsePolicy(Object o) {
        if (o instanceof String) {
            for (Policy p : Policy.values()) if (p.name().equalsIgnoreCase(((String) o).trim())) return p;
        }
        throw new IllegalArgumentException("unknown policy " + o + "; valid: LRU, LFU, FIFO");
    }

    static WorkloadGenerator.Type parseType(String s) {
        try {
            return WorkloadGenerator.Type.valueOf(s.trim().toUpperCase(Locale.ROOT));
        } catch (RuntimeException e) {
            throw new IllegalArgumentException("unknown workload type '" + s
                    + "'; valid: RANDOM, RECENCY_BIASED, ZIPFIAN, HOTSET_SHIFT, LOOP", e);
        }
    }
}

package com.cachescope;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.SplittableRandom;

/**
 * Generates reproducible request sequences.
 *
 * <p>The same {@link Config} always gives the same requests: every {@link #generate()} call
 * starts a fresh {@link SplittableRandom} from {@code seed}, and nothing is shared between calls.
 *
 * <p>For each request:
 * <ol>
 *   <li>It is a GET with probability {@code readRatio}, otherwise a PUT.</li>
 *   <li>For a PUT, with probability {@code updateExistingRatio} (once any key has appeared), the
 *       key is picked from keys already generated, forcing an in-place update. Otherwise the
 *       pattern ({@link Type}) picks it.</li>
 * </ol>
 * Keys are {@code keyPrefix + index}, with index in {@code [0, keySpaceSize)}.
 */
public final class WorkloadGenerator {

    /** Access patterns. */
    public enum Type {
        /** Every key equally likely. */
        RANDOM,
        /** With probability recencyBias, repeat one of the last recencyWindowSize keys; otherwise uniform. Favours LRU. */
        RECENCY_BIASED,
        /** P(rank r) ∝ 1 / r^zipfExponent; KEY_0 is the most popular. Favours LFU. */
        ZIPFIAN,
        /** phaseCount phases; phase p sends hotSetProbability of traffic to its own hotSetSize keys. Exposes stale LFU keys. */
        HOTSET_SHIFT,
        /** Key (i * scanStep) mod keySpaceSize. Thrashes LRU and FIFO when the loop is bigger than the cache. */
        LOOP
    }

    public enum Op { GET, PUT }

    /** One generated request. The harness chooses the value for a PUT. */
    public record Request(Op op, String key) {
        public boolean isWrite() {
            return op == Op.PUT;
        }
    }

    /**
     * Immutable, validated workload settings. Build with {@link #builder()}; every field has a default.
     * Settings a pattern does not use are still range-checked but have no effect.
     */
    public record Config(
            Type type,
            int requestCount,          // >= 0
            int keySpaceSize,          // > 0
            long seed,
            String keyPrefix,          // non-null
            double readRatio,          // [0, 1]
            double updateExistingRatio,// [0, 1]
            double recencyBias,        // [0, 1]         RECENCY_BIASED
            int recencyWindowSize,     // > 0            RECENCY_BIASED
            double zipfExponent,       // finite, > 0    ZIPFIAN
            int phaseCount,            // > 0            HOTSET_SHIFT
            int hotSetSize,            // > 0, <= keySpaceSize for HOTSET_SHIFT
            double hotSetProbability,  // [0, 1]         HOTSET_SHIFT
            int scanStep) {            // > 0            LOOP

        public Config {
            if (type == null) throw new IllegalArgumentException("type must not be null");
            if (requestCount < 0) throw new IllegalArgumentException("requestCount must be >= 0, got " + requestCount);
            if (keySpaceSize <= 0) throw new IllegalArgumentException("keySpaceSize must be > 0, got " + keySpaceSize);
            if (keyPrefix == null) throw new IllegalArgumentException("keyPrefix must not be null");
            probability("readRatio", readRatio);
            probability("updateExistingRatio", updateExistingRatio);
            probability("recencyBias", recencyBias);
            probability("hotSetProbability", hotSetProbability);
            if (recencyWindowSize <= 0) throw new IllegalArgumentException("recencyWindowSize must be > 0, got " + recencyWindowSize);
            if (!Double.isFinite(zipfExponent) || zipfExponent <= 0) {
                throw new IllegalArgumentException("zipfExponent must be finite and > 0, got " + zipfExponent);
            }
            if (phaseCount <= 0) throw new IllegalArgumentException("phaseCount must be > 0, got " + phaseCount);
            if (hotSetSize <= 0) throw new IllegalArgumentException("hotSetSize must be > 0, got " + hotSetSize);
            if (type == Type.HOTSET_SHIFT && hotSetSize > keySpaceSize) {
                throw new IllegalArgumentException("hotSetSize (" + hotSetSize + ") must be <= keySpaceSize ("
                        + keySpaceSize + ") for HOTSET_SHIFT");
            }
            if (scanStep <= 0) throw new IllegalArgumentException("scanStep must be > 0, got " + scanStep);
        }

        private static void probability(String name, double v) {
            if (!(v >= 0.0 && v <= 1.0)) { // also rejects NaN
                throw new IllegalArgumentException(name + " must be in [0.0, 1.0], got " + v);
            }
        }

        public static Builder builder() {
            return new Builder();
        }

        public Builder toBuilder() {
            Builder b = new Builder();
            b.type = type; b.requestCount = requestCount; b.keySpaceSize = keySpaceSize; b.seed = seed;
            b.keyPrefix = keyPrefix; b.readRatio = readRatio; b.updateExistingRatio = updateExistingRatio;
            b.recencyBias = recencyBias; b.recencyWindowSize = recencyWindowSize; b.zipfExponent = zipfExponent;
            b.phaseCount = phaseCount; b.hotSetSize = hotSetSize; b.hotSetProbability = hotSetProbability;
            b.scanStep = scanStep;
            return b;
        }
    }

    /** Builder with the defaults listed in INTEGRATION.md. */
    public static final class Builder {
        private Type type = Type.RANDOM;
        private int requestCount = 1000;
        private int keySpaceSize = 100;
        private long seed = 42;
        private String keyPrefix = "KEY_";
        private double readRatio = 1.0;
        private double updateExistingRatio = 0.0;
        private double recencyBias = 0.8;
        private int recencyWindowSize = 10;
        private double zipfExponent = 1.0;
        private int phaseCount = 4;
        private int hotSetSize = 10;
        private double hotSetProbability = 0.9;
        private int scanStep = 1;

        public Builder type(Type v) { type = v; return this; }
        public Builder requestCount(int v) { requestCount = v; return this; }
        public Builder keySpaceSize(int v) { keySpaceSize = v; return this; }
        public Builder seed(long v) { seed = v; return this; }
        public Builder keyPrefix(String v) { keyPrefix = v; return this; }
        public Builder readRatio(double v) { readRatio = v; return this; }
        public Builder updateExistingRatio(double v) { updateExistingRatio = v; return this; }
        public Builder recencyBias(double v) { recencyBias = v; return this; }
        public Builder recencyWindowSize(int v) { recencyWindowSize = v; return this; }
        public Builder zipfExponent(double v) { zipfExponent = v; return this; }
        public Builder phaseCount(int v) { phaseCount = v; return this; }
        public Builder hotSetSize(int v) { hotSetSize = v; return this; }
        public Builder hotSetProbability(double v) { hotSetProbability = v; return this; }
        public Builder scanStep(int v) { scanStep = v; return this; }

        /** @throws IllegalArgumentException if any setting is out of range */
        public Config build() {
            return new Config(type, requestCount, keySpaceSize, seed, keyPrefix, readRatio, updateExistingRatio,
                    recencyBias, recencyWindowSize, zipfExponent, phaseCount, hotSetSize, hotSetProbability, scanStep);
        }
    }

    private final Config config;
    private final double[] zipfCdf; // built once; null unless ZIPFIAN

    public WorkloadGenerator(Config config) {
        if (config == null) {
            throw new IllegalArgumentException("config must not be null");
        }
        this.config = config;
        this.zipfCdf = config.type() == Type.ZIPFIAN ? zipfCdf(config.keySpaceSize(), config.zipfExponent()) : null;
    }

    /** The full request sequence. Unmodifiable. */
    public List<Request> generate() {
        int n = config.requestCount();
        SplittableRandom rng = new SplittableRandom(config.seed());
        List<Request> out = new ArrayList<>(n);
        int[] window = new int[config.recencyWindowSize()]; // ring buffer of recent key indices
        int windowCount = 0;
        int windowNext = 0;
        List<Integer> seen = new ArrayList<>();             // distinct keys so far, for O(1) random picks
        Set<Integer> seenSet = new HashSet<>();

        for (int i = 0; i < n; i++) {
            Op op = rng.nextDouble() < config.readRatio() ? Op.GET : Op.PUT;
            int k;
            if (op == Op.PUT && !seen.isEmpty() && rng.nextDouble() < config.updateExistingRatio()) {
                k = seen.get(rng.nextInt(seen.size()));
            } else {
                k = nextIndex(i, rng, window, windowCount);
            }
            window[windowNext] = k;
            windowNext = (windowNext + 1) % window.length;
            windowCount = Math.min(windowCount + 1, window.length);
            if (seenSet.add(k)) {
                seen.add(k);
            }
            out.add(new Request(op, config.keyPrefix() + k));
        }
        return Collections.unmodifiableList(out);
    }

    /** Just the keys of {@link #generate()}, in the same order. */
    public List<String> generateKeys() {
        List<String> keys = new ArrayList<>();
        for (Request r : generate()) {
            keys.add(r.key());
        }
        return Collections.unmodifiableList(keys);
    }

    private int nextIndex(int i, SplittableRandom rng, int[] window, int windowCount) {
        int keys = config.keySpaceSize();
        switch (config.type()) {
            case RANDOM:
                return rng.nextInt(keys);
            case RECENCY_BIASED:
                if (windowCount > 0 && rng.nextDouble() < config.recencyBias()) {
                    return window[rng.nextInt(windowCount)];
                }
                return rng.nextInt(keys);
            case ZIPFIAN: {
                // Inverse CDF: the first rank whose cumulative probability exceeds u.
                int pos = Arrays.binarySearch(zipfCdf, rng.nextDouble());
                pos = pos >= 0 ? pos + 1 : -pos - 1;
                return Math.min(pos, keys - 1);
            }
            case HOTSET_SHIFT: {
                // Equal, consecutive phases. Phase p's hot set starts at p * hotSetSize (wrapping),
                // so phases don't overlap while phaseCount * hotSetSize <= keySpaceSize.
                int hot = config.hotSetSize();
                int phase = (int) ((long) i * config.phaseCount() / config.requestCount());
                long start = (long) phase * hot % keys;
                return rng.nextDouble() < config.hotSetProbability()
                        ? (int) ((start + rng.nextInt(hot)) % keys)
                        : rng.nextInt(keys);
            }
            case LOOP:
                return (int) ((long) i * config.scanStep() % keys);
            default:
                throw new IllegalStateException("unhandled type " + config.type());
        }
    }

    private static double[] zipfCdf(int keys, double s) {
        double[] cdf = new double[keys];
        double sum = 0;
        for (int k = 0; k < keys; k++) {
            sum += 1.0 / Math.pow(k + 1, s);
            cdf[k] = sum;
        }
        for (int k = 0; k < keys; k++) {
            cdf[k] /= sum;
        }
        cdf[keys - 1] = 1.0; // no rounding gap at the top
        return cdf;
    }
}

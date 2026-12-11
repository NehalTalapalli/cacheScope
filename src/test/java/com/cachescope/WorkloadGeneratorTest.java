package com.cachescope;

import com.cachescope.WorkloadGenerator.Config;
import com.cachescope.WorkloadGenerator.Type;
import org.junit.jupiter.api.Test;

import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class WorkloadGeneratorTest {

    private static WorkloadGenerator.Builder base(Type t) {
        return Config.builder().type(t).requestCount(2000).keySpaceSize(100).seed(7);
    }

    private static List<String> keys(WorkloadGenerator.Builder b) {
        return new WorkloadGenerator(b.build()).generateKeys();
    }

    private static int index(String key) {
        return Integer.parseInt(key.substring("KEY_".length()));
    }

    @Test
    void deterministicPerSeed() {
        for (Type t : Type.values()) {
            Config c = base(t).readRatio(0.7).updateExistingRatio(0.3).build();
            assertEquals(new WorkloadGenerator(c).generate(), new WorkloadGenerator(c).generate());
            assertEquals(c, c.toBuilder().build());
        }
        assertNotEquals(keys(base(Type.RANDOM).seed(1)), keys(base(Type.RANDOM).seed(2)));
    }

    @Test
    void keysHavePrefixAndStayInBounds() {
        for (Type t : Type.values()) {
            for (String k : keys(base(t))) assertTrue(index(k) >= 0 && index(k) < 100, k);
        }
        for (String k : keys(base(Type.RANDOM).keyPrefix("user_").requestCount(20))) assertTrue(k.startsWith("user_"));
        assertTrue(keys(base(Type.ZIPFIAN).requestCount(0)).isEmpty());
    }

    @Test
    void zipfIsSkewedTowardsKey0() {
        Map<String, Integer> n = new HashMap<>();
        for (String k : keys(base(Type.ZIPFIAN).requestCount(20000))) n.merge(k, 1, Integer::sum);
        assertTrue(n.get("KEY_0") > n.get("KEY_1") && n.get("KEY_1") > n.get("KEY_10"));
        assertEquals(0.193, n.get("KEY_0") / 20000.0, 0.02); // 1 / H(100) for s = 1
    }

    @Test
    void recencyBiasControlsReuse() {
        double none = reuse(keys(base(Type.RECENCY_BIASED).keySpaceSize(1000).recencyBias(0.0)));
        double high = reuse(keys(base(Type.RECENCY_BIASED).keySpaceSize(1000).recencyBias(0.9)));
        double full = reuse(keys(base(Type.RECENCY_BIASED).keySpaceSize(1000).recencyBias(1.0)));
        assertTrue(none < 0.05, "" + none);
        assertTrue(high > 0.85, "" + high);
        assertEquals(1.0, full, 0.0);
    }

    /** Fraction of requests whose key appeared in the previous 10 requests. */
    private static double reuse(List<String> ks) {
        int hits = 0;
        for (int i = 1; i < ks.size(); i++) if (ks.subList(Math.max(0, i - 10), i).contains(ks.get(i))) hits++;
        return hits / (double) (ks.size() - 1);
    }

    @Test
    void hotSetMovesEachPhase() {
        List<String> ks = keys(base(Type.HOTSET_SHIFT).requestCount(4000).phaseCount(4).hotSetSize(10).hotSetProbability(1.0));
        for (int p = 0; p < 4; p++) {
            Set<Integer> used = new HashSet<>();
            for (String k : ks.subList(p * 1000, (p + 1) * 1000)) {
                assertTrue(index(k) >= p * 10 && index(k) < p * 10 + 10, "phase " + p + ": " + k);
                used.add(index(k));
            }
            assertEquals(10, used.size());
        }
    }

    @Test
    void loopScansCyclically() {
        assertEquals(List.of("KEY_0", "KEY_1", "KEY_2", "KEY_0"), keys(base(Type.LOOP).keySpaceSize(3).requestCount(4)));
        assertEquals(List.of("KEY_0", "KEY_2", "KEY_4", "KEY_1", "KEY_3"),
                keys(base(Type.LOOP).keySpaceSize(5).requestCount(5).scanStep(2)));
    }

    @Test
    void readRatioAndUpdates() {
        List<WorkloadGenerator.Request> all = new WorkloadGenerator(base(Type.RANDOM).readRatio(0.7).requestCount(10000).build()).generate();
        long reads = all.stream().filter(r -> !r.isWrite()).count();
        assertEquals(0.7, reads / 10000.0, 0.02);
        // all writes, all forced updates → only the first key ever appears
        assertEquals(1, new HashSet<>(keys(base(Type.RANDOM).readRatio(0).updateExistingRatio(1))).size());
    }

    @Test
    void invalidConfigs() {
        List<Runnable> bad = List.of(
                () -> Config.builder().type(null).build(),
                () -> Config.builder().requestCount(-1).build(),
                () -> Config.builder().keySpaceSize(0).build(),
                () -> Config.builder().keyPrefix(null).build(),
                () -> Config.builder().readRatio(1.1).build(),
                () -> Config.builder().updateExistingRatio(-0.1).build(),
                () -> Config.builder().recencyBias(Double.NaN).build(),
                () -> Config.builder().recencyWindowSize(0).build(),
                () -> Config.builder().zipfExponent(0).build(),
                () -> Config.builder().zipfExponent(Double.POSITIVE_INFINITY).build(),
                () -> Config.builder().phaseCount(0).build(),
                () -> Config.builder().hotSetSize(0).build(),
                () -> Config.builder().hotSetProbability(2).build(),
                () -> Config.builder().type(Type.HOTSET_SHIFT).keySpaceSize(5).hotSetSize(6).build(),
                () -> Config.builder().scanStep(0).build(),
                () -> new WorkloadGenerator(null));
        for (Runnable r : bad) assertThrows(IllegalArgumentException.class, r::run);
    }
}

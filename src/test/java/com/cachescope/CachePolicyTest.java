package com.cachescope;

import org.junit.jupiter.api.Test;

import java.util.ArrayList;
import java.util.List;
import java.util.function.IntFunction;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** LRU, LFU, FIFO and the shared types. */
class CachePolicyTest {

    private static final List<IntFunction<CachePolicy>> ALL = List.of(LRU::new, LFU::new, FIFO::new);

    /** The harness loop: get, and put on a miss. */
    private static void run(CachePolicy c, String... keys) {
        for (String k : keys) {
            if (c.get(k).isMiss()) c.put(new CacheEntry(k, "v" + k));
        }
    }

    private static List<String> keys(CachePolicy c) {
        List<String> out = new ArrayList<>();
        for (CacheEntry e : c.getContents()) out.add(e.key());
        return out;
    }

    // ---------- reference scenarios from the spec ----------

    @Test
    void lruVsFifo_ABAC() {
        CachePolicy lru = new LRU(2), fifo = new FIFO(2);
        run(lru, "A", "B", "A", "C");
        run(fifo, "A", "B", "A", "C");
        assertEquals(List.of("A", "C"), keys(lru));  // LRU evicted B
        assertEquals(List.of("B", "C"), keys(fifo)); // FIFO evicted A
        assertEquals(new CacheStats(1, 3, 1), lru.getStats());
        assertEquals(new CacheStats(1, 3, 1), fifo.getStats());
    }

    @Test
    void lfuVsLru_AAABCD() {
        CachePolicy lru = new LRU(2), lfu = new LFU(2);
        run(lru, "A", "A", "A", "B", "C", "D");
        run(lfu, "A", "A", "A", "B", "C", "D");
        assertEquals(List.of("C", "D"), keys(lru)); // evicted A then B
        assertEquals(List.of("D", "A"), keys(lfu)); // evicted B then C; A has frequency 3
        assertEquals(new CacheStats(2, 4, 2), lfu.getStats());
    }

    // ---------- rules shared by every policy ----------

    @Test
    void invalidArguments() {
        for (IntFunction<CachePolicy> f : ALL) {
            assertThrows(IllegalArgumentException.class, () -> f.apply(-1));
            CachePolicy c = f.apply(2);
            assertThrows(IllegalArgumentException.class, () -> c.get(null));
            assertThrows(IllegalArgumentException.class, () -> c.put(null));
            assertEquals(new CacheStats(0, 0, 0), c.getStats());
        }
    }

    @Test
    void capacityZeroAndOne() {
        for (IntFunction<CachePolicy> f : ALL) {
            CachePolicy zero = f.apply(0);
            run(zero, "A", "B", "A");
            assertEquals(0, zero.size());
            assertEquals(new CacheStats(0, 3, 0), zero.getStats());

            CachePolicy one = f.apply(1);
            run(one, "A", "A", "B", "C");
            assertEquals(List.of("C"), keys(one));
            assertEquals(new CacheStats(1, 3, 2), one.getStats());
        }
    }

    @Test
    void emptyCacheMissDoesNotInsertAndRepeatedGetsCount() {
        for (IntFunction<CachePolicy> f : ALL) {
            CachePolicy c = f.apply(2);
            assertEquals(CacheResult.MISS, c.get("A"));
            assertEquals(0, c.size());
            c.put(new CacheEntry("A", "1"));
            for (int i = 0; i < 4; i++) assertEquals("1", c.get("A").value());
            assertEquals(new CacheStats(4, 1, 0), c.getStats());
        }
    }

    @Test
    void putOnExistingKeyUpdatesWithoutCounting() {
        for (IntFunction<CachePolicy> f : ALL) {
            CachePolicy c = f.apply(2);
            c.put(new CacheEntry("A", "1"));
            c.put(new CacheEntry("B", "2"));
            c.put(new CacheEntry("A", "new"));
            assertEquals(2, c.size());
            assertEquals(new CacheStats(0, 0, 0), c.getStats());
            assertEquals("new", c.get("A").value());
        }
    }

    @Test
    void clearResetsEverything() {
        for (IntFunction<CachePolicy> f : ALL) {
            CachePolicy c = f.apply(2);
            run(c, "A", "B", "A", "C");
            c.clear();
            assertTrue(c.getContents().isEmpty());
            assertEquals(new CacheStats(0, 0, 0), c.getStats());
            run(c, "X", "X");
            assertEquals(new CacheStats(1, 1, 0), c.getStats());
        }
    }

    @Test
    void contentsAreReadOnlyAndSizeNeverExceedsCapacity() {
        for (IntFunction<CachePolicy> f : ALL) {
            CachePolicy c = f.apply(3);
            for (int i = 0; i < 50; i++) {
                c.put(new CacheEntry("K" + i, "v"));
                assertTrue(c.size() <= 3);
            }
            assertEquals(47L, c.getStats().evictions());
            assertThrows(UnsupportedOperationException.class, () -> c.getContents().add(new CacheEntry("Z", "z")));
        }
    }

    // ---------- policy-specific behaviour ----------

    @Test
    void lruUpdateCountsAsUse() {
        LRU c = new LRU(2);
        c.put(new CacheEntry("A", "1"));
        c.put(new CacheEntry("B", "2"));
        c.put(new CacheEntry("A", "1b"));
        c.put(new CacheEntry("C", "3"));
        assertEquals(List.of("A", "C"), keys(c));
    }

    @Test
    void fifoHitsAndUpdatesDoNotMoveKeys() {
        FIFO c = new FIFO(2);
        c.put(new CacheEntry("A", "1"));
        c.put(new CacheEntry("B", "2"));
        c.get("A");
        c.put(new CacheEntry("A", "1b"));
        c.put(new CacheEntry("C", "3"));
        assertEquals(List.of("B", "C"), keys(c));
    }

    @Test
    void lfuTieBreaksByLeastRecentlyUsed() {
        LFU c = new LFU(3);
        run(c, "A", "B", "C", "A", "B"); // A and B frequency 2 (A less recent), C frequency 1
        assertEquals(List.of("C", "A", "B"), keys(c));
        c.put(new CacheEntry("D", "d"));  // evicts C
        c.get("D");                       // all at frequency 2; order A, B, D
        assertEquals(List.of("A", "B", "D"), keys(c));
        c.put(new CacheEntry("E", "e"));  // evicts A
        assertEquals(List.of("E", "B", "D"), keys(c));
    }

    @Test
    void lfuUpdateKeepsFrequencyAndRecency() {
        LFU c = new LFU(2);
        c.put(new CacheEntry("A", "a"));
        c.put(new CacheEntry("B", "b"));
        c.put(new CacheEntry("A", "a2"));
        c.put(new CacheEntry("C", "c")); // A is still the least recent at frequency 1
        assertEquals(List.of("B", "C"), keys(c));
    }

    @Test
    void lfuMinFrequencyRecovers() {
        LFU c = new LFU(2);
        c.put(new CacheEntry("A", "a"));
        c.get("A");                       // minimum becomes 2
        c.put(new CacheEntry("B", "b"));  // minimum 1
        c.get("B");
        c.get("B");                       // B at 3, minimum 2 (A)
        c.put(new CacheEntry("C", "c"));  // evicts A
        assertEquals(List.of("C", "B"), keys(c));
    }

    // ---------- shared types ----------

    @Test
    void sharedTypes() {
        assertThrows(IllegalArgumentException.class, () -> new CacheEntry(null, "v"));
        assertThrows(IllegalArgumentException.class, () -> new CacheEntry("k", null));
        assertEquals(new CacheEntry("k", "v"), new CacheEntry("k", "v"));
        assertEquals("k", new CacheEntry("k", "v").getKey());
        assertEquals(0.0, new CacheStats(0, 0, 0).hitRate(), 0.0);
        assertEquals(0.25, new CacheStats(1, 3, 0).hitRate(), 1e-12);
        assertEquals(0.75, new CacheStats(1, 3, 0).missRate(), 1e-12);
        assertEquals(4L, new CacheStats(1, 3, 0).totalRequests());
        assertThrows(IllegalArgumentException.class, () -> new CacheStats(-1, 0, 0));
        assertThrows(IllegalArgumentException.class, () -> CacheResult.hit(null));
        assertFalse(CacheResult.hit("x").isMiss());
    }
}

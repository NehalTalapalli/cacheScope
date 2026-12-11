package com.cachescope;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;

/**
 * Least Frequently Used, with ties broken by least recently used.
 *
 * <p>Data structures:
 * <ul>
 *   <li>{@code nodes}: key → (value, frequency).</li>
 *   <li>{@code buckets}: frequency → the keys with that frequency, as a {@link LinkedHashSet}
 *       (a hash set plus a doubly linked list). A key that enters a bucket is added at the end,
 *       so the first key in a bucket is the least recently used one.</li>
 *   <li>{@code minFrequency}: the lowest frequency that has a non-empty bucket.</li>
 * </ul>
 *
 * <p>{@code minFrequency} never needs a scan. A new key sets it to 1. A hit that empties the
 * bucket at the minimum raises it by one, because that key just moved into the next bucket.
 * Every eviction is followed by an insert, which sets it back to 1.
 *
 * <p>Frequency starts at 1 and goes up by 1 per {@code get} hit. A {@code put} on an existing
 * key changes only its value. There is no aging. get, put and evict are O(1).
 */
public final class LFU extends CachePolicy {

    private static final class Node {
        String value;
        long frequency = 1;

        Node(String value) {
            this.value = value;
        }
    }

    private final Map<String, Node> nodes = new HashMap<>();
    private final Map<Long, LinkedHashSet<String>> buckets = new HashMap<>();
    private long minFrequency;

    public LFU(int capacity) {
        super(capacity);
    }

    @Override
    protected String lookup(String key) {
        Node n = nodes.get(key);
        if (n == null) {
            return null;
        }
        LinkedHashSet<String> bucket = buckets.get(n.frequency);
        bucket.remove(key);
        if (bucket.isEmpty()) {
            buckets.remove(n.frequency);
            if (minFrequency == n.frequency) {
                minFrequency++;
            }
        }
        n.frequency++;
        buckets.computeIfAbsent(n.frequency, f -> new LinkedHashSet<>()).add(key);
        return n.value;
    }

    @Override
    protected boolean contains(String key) {
        return nodes.containsKey(key);
    }

    @Override
    protected void update(CacheEntry e) {
        nodes.get(e.key()).value = e.value();
    }

    @Override
    protected void insert(CacheEntry e) {
        nodes.put(e.key(), new Node(e.value()));
        buckets.computeIfAbsent(1L, f -> new LinkedHashSet<>()).add(e.key());
        minFrequency = 1;
    }

    @Override
    protected void evict() {
        LinkedHashSet<String> bucket = buckets.get(minFrequency);
        Iterator<String> it = bucket.iterator();
        String victim = it.next(); // least recently used among the least frequent
        it.remove();
        if (bucket.isEmpty()) {
            buckets.remove(minFrequency);
        }
        nodes.remove(victim);
    }

    @Override
    protected void clearEntries() {
        nodes.clear();
        buckets.clear();
        minFrequency = 0;
    }

    @Override
    public int size() {
        return nodes.size();
    }

    /** Lowest frequency first; within a frequency, least recently used first. */
    @Override
    public List<CacheEntry> getContents() {
        List<Long> frequencies = new ArrayList<>(buckets.keySet());
        Collections.sort(frequencies); // only here, never on the request path
        List<CacheEntry> out = new ArrayList<>(nodes.size());
        for (long f : frequencies) {
            for (String key : buckets.get(f)) {
                out.add(new CacheEntry(key, nodes.get(key).value));
            }
        }
        return Collections.unmodifiableList(out);
    }
}

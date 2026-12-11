package com.cachescope;

import java.util.List;

/**
 * Base class for every eviction policy (LRU, LFU, FIFO).
 *
 * <p>This class owns the rules that are the same for all policies, so they cannot drift apart:
 * <ol>
 *   <li>Only {@link #get} changes hits and misses; only {@link #put} changes evictions.</li>
 *   <li>A miss never inserts anything. The caller decides whether to {@code put} after a miss.</li>
 *   <li>{@code put} on a key already present updates it and is never a hit or an eviction.</li>
 *   <li>Capacity 0 stores nothing; every {@code get} is then a miss.</li>
 *   <li>{@link #clear} removes all entries and resets the counters.</li>
 * </ol>
 * Subclasses only decide <i>which</i> entry to evict and how a hit changes their order.
 *
 * <p>Not thread-safe. Use one instance per thread.
 */
public abstract class CachePolicy {

    private final int capacity;
    private long hits;
    private long misses;
    private long evictions;

    protected CachePolicy(int capacity) {
        if (capacity < 0) {
            throw new IllegalArgumentException("capacity must be >= 0, got " + capacity);
        }
        this.capacity = capacity;
    }

    /** Looks up a key, counting a hit or a miss. */
    public final CacheResult get(String key) {
        if (key == null) {
            throw new IllegalArgumentException("key must not be null");
        }
        String value = lookup(key);
        if (value == null) {
            misses++;
            return CacheResult.MISS;
        }
        hits++;
        return CacheResult.hit(value);
    }

    /** Inserts the entry, or updates it if the key is present. May evict one entry when full. */
    public final void put(CacheEntry entry) {
        if (entry == null) {
            throw new IllegalArgumentException("entry must not be null");
        }
        if (contains(entry.key())) {
            update(entry);
            return;
        }
        if (capacity == 0) {
            return;
        }
        if (size() == capacity) {
            evict();
            evictions++;
        }
        insert(entry);
    }

    public final void clear() {
        clearEntries();
        hits = 0;
        misses = 0;
        evictions = 0;
    }

    public final CacheStats getStats() {
        return new CacheStats(hits, misses, evictions);
    }

    public final int capacity() {
        return capacity;
    }

    public abstract int size();

    /**
     * An unmodifiable copy of the entries in eviction order: the next victim first.
     * Calling it changes nothing.
     */
    public abstract List<CacheEntry> getContents();

    // ---- implemented by each policy ----

    /** Returns the value, or null if absent. On a hit, applies the policy's "use" (e.g. move to most recent). */
    protected abstract String lookup(String key);

    protected abstract boolean contains(String key);

    /** Replaces the value of a key that is present. */
    protected abstract void update(CacheEntry entry);

    /** Adds a new key. Called only when there is room. */
    protected abstract void insert(CacheEntry entry);

    /** Removes the policy's victim. Called only when the cache is full. */
    protected abstract void evict();

    protected abstract void clearEntries();

    @Override
    public String toString() {
        return getClass().getSimpleName() + "{capacity=" + capacity + ", size=" + size() + ", " + getStats() + "}";
    }
}

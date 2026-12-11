package com.cachescope;

/**
 * An immutable snapshot of a cache's counters.
 *
 * @param hits      {@code get} calls that found the key
 * @param misses    {@code get} calls that did not
 * @param evictions entries removed by {@code put} to make room
 */
public record CacheStats(long hits, long misses, long evictions) {

    public CacheStats {
        if (hits < 0 || misses < 0 || evictions < 0) {
            throw new IllegalArgumentException("counters must be non-negative");
        }
    }

    public long totalRequests() {
        return hits + misses;
    }

    /** hits / totalRequests, or 0.0 when there were no requests. */
    public double hitRate() {
        return totalRequests() == 0 ? 0.0 : (double) hits / totalRequests();
    }

    /** misses / totalRequests, or 0.0 when there were no requests. */
    public double missRate() {
        return totalRequests() == 0 ? 0.0 : (double) misses / totalRequests();
    }
}

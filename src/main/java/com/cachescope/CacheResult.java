package com.cachescope;

/**
 * The outcome of {@link CachePolicy#get(String)}.
 *
 * @param hit   true if the key was in the cache
 * @param value the cached value on a hit, {@code null} on a miss
 */
public record CacheResult(boolean hit, String value) {

    public static final CacheResult MISS = new CacheResult(false, null);

    public CacheResult {
        if (hit == (value == null)) {
            throw new IllegalArgumentException("a hit needs a value and a miss must not have one");
        }
    }

    public static CacheResult hit(String value) {
        return new CacheResult(true, value);
    }

    public boolean isMiss() {
        return !hit;
    }
}

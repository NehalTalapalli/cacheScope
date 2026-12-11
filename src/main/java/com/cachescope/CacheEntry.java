package com.cachescope;

/**
 * An immutable key/value pair stored in a cache. Neither part may be null; empty strings are fine.
 */
public record CacheEntry(String key, String value) {

    public CacheEntry {
        if (key == null) {
            throw new IllegalArgumentException("key must not be null");
        }
        if (value == null) {
            throw new IllegalArgumentException("value must not be null");
        }
    }

    public String getKey() {
        return key;
    }

    public String getValue() {
        return value;
    }
}

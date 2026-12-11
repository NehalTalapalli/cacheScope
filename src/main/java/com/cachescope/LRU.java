package com.cachescope;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * Least Recently Used.
 *
 * <p>Data structure: a {@link LinkedHashMap} in <i>access order</i>. Internally it is a HashMap
 * whose entries are also linked in a doubly linked list. Each get or put of a key moves it to
 * the end of that list, so the first entry is always the least recently used one.
 * get, put and evict are O(1).
 *
 * <p>A {@code put} that updates an existing key counts as a use and moves it to most recent.
 */
public final class LRU extends CachePolicy {

    private final LinkedHashMap<String, String> map = new LinkedHashMap<>(16, 0.75f, true);

    public LRU(int capacity) {
        super(capacity);
    }

    @Override
    protected String lookup(String key) {
        return map.get(key); // a hit moves the key to most recent; a miss changes nothing
    }

    @Override
    protected boolean contains(String key) {
        return map.containsKey(key); // does not count as an access
    }

    @Override
    protected void update(CacheEntry e) {
        map.put(e.key(), e.value()); // counts as an access: moves to most recent
    }

    @Override
    protected void insert(CacheEntry e) {
        map.put(e.key(), e.value());
    }

    @Override
    protected void evict() {
        Iterator<String> it = map.keySet().iterator();
        it.next();
        it.remove(); // the first entry is the least recently used
    }

    @Override
    protected void clearEntries() {
        map.clear();
    }

    @Override
    public int size() {
        return map.size();
    }

    /** Least recently used first. */
    @Override
    public List<CacheEntry> getContents() {
        List<CacheEntry> out = new ArrayList<>(map.size());
        for (Map.Entry<String, String> e : map.entrySet()) {
            out.add(new CacheEntry(e.getKey(), e.getValue()));
        }
        return Collections.unmodifiableList(out);
    }
}

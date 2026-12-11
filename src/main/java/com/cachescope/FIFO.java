package com.cachescope;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * First In, First Out.
 *
 * <p>Data structure: a {@link LinkedHashMap} in <i>insertion order</i> (a HashMap plus a doubly
 * linked list). A key's position is fixed when it is first inserted; hits and value updates
 * never move it. The first entry is always the oldest. get, put and evict are O(1).
 */
public final class FIFO extends CachePolicy {

    private final LinkedHashMap<String, String> map = new LinkedHashMap<>();

    public FIFO(int capacity) {
        super(capacity);
    }

    @Override
    protected String lookup(String key) {
        return map.get(key);
    }

    @Override
    protected boolean contains(String key) {
        return map.containsKey(key);
    }

    @Override
    protected void update(CacheEntry e) {
        map.put(e.key(), e.value()); // re-putting an existing key keeps its position
    }

    @Override
    protected void insert(CacheEntry e) {
        map.put(e.key(), e.value());
    }

    @Override
    protected void evict() {
        Iterator<String> it = map.keySet().iterator();
        it.next();
        it.remove(); // the first entry is the oldest
    }

    @Override
    protected void clearEntries() {
        map.clear();
    }

    @Override
    public int size() {
        return map.size();
    }

    /** Oldest inserted first. */
    @Override
    public List<CacheEntry> getContents() {
        List<CacheEntry> out = new ArrayList<>(map.size());
        for (Map.Entry<String, String> e : map.entrySet()) {
            out.add(new CacheEntry(e.getKey(), e.getValue()));
        }
        return Collections.unmodifiableList(out);
    }
}

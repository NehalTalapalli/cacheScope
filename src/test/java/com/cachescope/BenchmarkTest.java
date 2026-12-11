package com.cachescope;

import com.cachescope.Benchmark.Aggregate;
import com.cachescope.Benchmark.Policy;
import com.cachescope.Benchmark.Report;
import com.cachescope.Benchmark.Request;
import com.cachescope.Benchmark.Run;
import com.cachescope.WorkloadGenerator.Config;
import com.cachescope.WorkloadGenerator.Type;
import org.junit.jupiter.api.Test;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CancellationException;
import java.util.concurrent.atomic.AtomicBoolean;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The benchmark runner, request JSON and the HTTP API. */
class BenchmarkTest {

    static final String JSON = "{\"policies\":[\"lru\",\"LFU\"],\"capacities\":[10,20],\"repetitions\":2,"
            + "\"timelinePoints\":5,\"workloads\":[{\"label\":\"z\",\"config\":{\"type\":\"zipfian\","
            + "\"requestCount\":500,\"keySpaceSize\":100,\"seed\":7}}],"
            + "\"sweep\":{\"parameter\":\"zipfExponent\",\"values\":[0.8,1.2]}}";

    private static Request request(int[] capacities, int reps, Config... configs) {
        List<Benchmark.WorkloadSpec> ws = new java.util.ArrayList<>();
        for (int i = 0; i < configs.length; i++) ws.add(new Benchmark.WorkloadSpec("w" + i, configs[i]));
        List<Integer> caps = new java.util.ArrayList<>();
        for (int c : capacities) caps.add(c);
        return new Request(List.of(Policy.values()), caps, ws, null, reps, 10, 20, true);
    }

    private static Config loop(int keys, int requests) {
        return Config.builder().type(Type.LOOP).keySpaceSize(keys).requestCount(requests).build();
    }

    // ---------- runner ----------

    @Test
    void exactCountsOnALoop() {
        Report r = Benchmark.run(request(new int[]{2, 3}, 1, loop(3, 6)));
        assertEquals(6, r.totalRuns());
        for (Run run : r.runs()) {
            if (run.capacity() == 2) { // loop bigger than the cache: every request misses
                assertEquals(0L, run.hits());
                assertEquals(4L, run.evictions());
            } else {                   // loop fits: the second pass hits
                assertEquals(3L, run.hits());
                assertEquals(0.5, run.hitRate(), 1e-12);
            }
        }
        assertEquals(List.of(Policy.LRU, Policy.LFU, Policy.FIFO), r.winners().get(1).bestPolicies()); // tie
    }

    @Test
    void orderingSeedsAndDeterminism() {
        Request req = request(new int[]{20, 10}, 3, Config.builder().type(Type.ZIPFIAN).requestCount(2000).seed(100).build());
        Report a = Benchmark.run(req), b = Benchmark.run(req);
        assertEquals(2 * 3 * 3, a.runs().size());
        assertEquals(2 * 3, a.aggregates().size());
        assertEquals(20, a.aggregates().get(0).capacity());
        assertEquals(Policy.LFU, a.aggregates().get(1).policy());
        assertEquals(List.of(100L, 101L, 102L),
                a.runs().stream().filter(x -> x.policy() == Policy.LRU && x.capacity() == 20).map(Run::seed).toList());
        for (int i = 0; i < a.runs().size(); i++) assertEquals(a.runs().get(i).hits(), b.runs().get(i).hits());
        assertTrue(a.aggregate(Policy.LRU, 20, "w0").hitRate().stddev() > 0);
    }

    @Test
    void countsAreConsistent() {
        Request req = request(new int[]{30}, 1, Config.builder().type(Type.ZIPFIAN).requestCount(5000)
                .readRatio(0.7).updateExistingRatio(0.5).build());
        for (Run r : Benchmark.run(req).runs()) {
            assertEquals(r.gets(), r.hits() + r.misses());
            assertEquals(r.requestCount() - r.gets() + r.misses(), r.puts()); // writes + read-through fills
            assertTrue(r.finalSize() <= 30);
        }
    }

    @Test
    void readThroughOff() {
        Request base = request(new int[]{10}, 1, Config.builder().requestCount(500).keySpaceSize(5).build());
        Request off = new Request(base.policies(), base.capacities(), base.workloads(), null, 1, 10, 20, false);
        for (Run r : Benchmark.run(off).runs()) assertEquals(0L, r.hits() + r.puts());
    }

    @Test
    void timeline() {
        Report r = Benchmark.run(request(new int[]{50}, 2, Config.builder().type(Type.ZIPFIAN).requestCount(1000).build()));
        Run run = r.runs().get(0);
        assertEquals(10, run.timeline().size());
        assertEquals(100L, run.timeline().get(0).requestIndex());
        assertEquals(run.hitRate(), run.timeline().get(9).cumulativeHitRate(), 1e-12);
        assertEquals(10, r.aggregates().get(0).meanTimeline().size());
        assertTrue(Benchmark.run(request(new int[]{5}, 1, Config.builder().requestCount(0).build())).runs().get(0).timeline().isEmpty());
    }

    @Test
    void sweepAndWinners() {
        Request req = Request.fromJson(JSON);
        assertEquals(List.of("z [zipfExponent=0.8]", "z [zipfExponent=1.2]"),
                req.resolvedWorkloads().stream().map(Benchmark.Workload::label).toList());
        assertEquals(16, req.totalRuns());
        Report r = Benchmark.run(req);
        Aggregate low = r.aggregate(Policy.LFU, 20, "z [zipfExponent=0.8]");
        Aggregate high = r.aggregate(Policy.LFU, 20, "z [zipfExponent=1.2]");
        assertTrue(high.hitRate().mean() > low.hitRate().mean());
        assertEquals(1.2, high.sweepValue(), 0.0);
        Report zipf = Benchmark.run(request(new int[]{50}, 1,
                Config.builder().type(Type.ZIPFIAN).requestCount(20000).keySpaceSize(1000).build()));
        assertEquals(List.of(Policy.LFU), zipf.winners().get(0).bestPolicies());
    }

    @Test
    void progressAndCancel() {
        Request req = request(new int[]{1, 2}, 1, Config.builder().requestCount(10).build());
        int[] calls = {0};
        Benchmark.run(req, (done, total, current) -> calls[0]++, null);
        assertEquals(6, calls[0]);
        assertThrows(CancellationException.class, () -> Benchmark.run(req, null, new AtomicBoolean(true)));
    }

    // ---------- request validation and JSON ----------

    @Test
    void invalidRequests() {
        String w = "\"workloads\":[{\"label\":\"w\"}]";
        for (String[] c : new String[][]{
                {"{" + w + "}", "request.capacities is required"},
                {"{\"capacities\":[]," + w + "}", "capacities must not be empty"},
                {"{\"capacities\":[-1]," + w + "}", "must be >= 0"},
                {"{\"capacities\":[5,5]," + w + "}", "duplicates"},
                {"{\"capacities\":[5.5]," + w + "}", "whole number"},
                {"{\"capacities\":[5]," + w + ",\"colour\":1}", "unknown field request.colour"},
                {"{\"capacities\":[5],\"workloads\":[{\"label\":\"w\",\"config\":{\"zipf\":1}}]}", "unknown field request.workloads[0].config.zipf"},
                {"{\"capacities\":[5],\"workloads\":[{\"label\":\"w\",\"config\":{\"readRatio\":2}}]}", "workload 'w': readRatio"},
                {"{\"capacities\":[5],\"workloads\":[{\"label\":\"w\",\"config\":{\"type\":\"ZIPF\"}}]}", "unknown workload type"},
                {"{\"capacities\":[5],\"workloads\":[{\"label\":\"w\"},{\"label\":\"w\"}]}", "duplicate workload label"},
                {"{\"capacities\":[5],\"policies\":[\"ARC\"]," + w + "}", "unknown policy"},
                {"{\"capacities\":[5]," + w + ",\"repetitions\":0}", "repetitions must be 1..100"},
                {"{\"capacities\":[5]," + w + ",\"sweep\":{\"parameter\":\"colour\",\"values\":[1]}}", "unknown sweep parameter"},
                {"{\"capacities\":[5]," + w + ",\"sweep\":{\"parameter\":\"keySpaceSize\",\"values\":[1.5]}}", "whole-number"},
                {"{\"capacities\":[5]," + w + ",\"sweep\":{\"parameter\":\"zipfExponent\",\"values\":[-1]}}", "sweep value -1 is invalid"},
                {"{\"capacities\":[5]," + w + ",\"readThrough\":\"yes\"}", "true or false"},
                {"{\"capacities\":[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34],"
                        + w + ",\"repetitions\":100}", "the maximum is 10000"},
                {"{\"capacities\":[5],", "Invalid JSON"}}) {
            IllegalArgumentException e = assertThrows(IllegalArgumentException.class, () -> Request.fromJson(c[0]));
            assertTrue(e.getMessage().contains(c[1]), "expected '" + c[1] + "' in: " + e.getMessage());
        }
    }

    @Test
    void minimalRequestUsesDefaults() {
        Request r = Request.fromJson("{\"capacities\":[5],\"workloads\":[{\"label\":\"w\"}]}");
        assertEquals(3, r.policies().size());
        assertEquals(1, r.repetitions());
        assertEquals(Config.builder().build(), r.workloads().get(0).config());
    }

    @Test
    @SuppressWarnings("unchecked")
    void reportJsonRoundTrips() {
        Report report = Benchmark.run(Request.fromJson(JSON));
        Map<String, Object> m = (Map<String, Object>) Json.parse(Json.write(report, true));
        for (String k : List.of("schemaVersion", "startedAt", "durationMillis", "totalRuns", "request", "workloads",
                "aggregates", "winners", "runs")) {
            assertTrue(m.containsKey(k), k);
        }
        Map<String, Object> agg = (Map<String, Object>) ((List<Object>) m.get("aggregates")).get(0);
        assertTrue(((Map<String, Object>) agg.get("hitRate")).containsKey("stddev"));
        // the request echoed in a report is itself a valid request that gives the same workloads
        Request again = Request.fromJson(Json.write(m.get("request"), false));
        assertEquals(report.request().resolvedWorkloads(), again.resolvedWorkloads());
    }

    @Test
    void jsonParserAndWriter() {
        Map<?, ?> m = (Map<?, ?>) Json.parse("{\"s\":\"a\\\"\\n\\u00e9\",\"i\":-4,\"d\":2.5,\"e\":1e2,\"b\":true,\"n\":null,\"a\":[1,{}]}");
        assertEquals("a\"\né", m.get("s"));
        assertEquals(-4L, m.get("i"));
        assertEquals(2.5, m.get("d"));
        assertEquals(100.0, m.get("e"));
        Map<String, Object> out = new java.util.LinkedHashMap<>();
        out.put("x", null);
        out.put("y", 2.0);
        out.put("z", Policy.LRU);
        out.put("nan", Double.NaN);
        assertEquals("{\"x\":null,\"y\":2,\"z\":\"LRU\",\"nan\":null}", Json.write(out, false));
        for (String bad : List.of("", "{", "[1,]", "{\"a\":1,\"a\":2}", "01", "1.", "\"x", "nul", "{} x")) {
            assertThrows(IllegalArgumentException.class, () -> Json.parse(bad));
        }
    }

    // ---------- HTTP API ----------

    @Test
    @SuppressWarnings("unchecked")
    void httpApi() throws Exception {
        try (Main.Server server = Main.Server.start("127.0.0.1", 0)) {
            HttpClient client = HttpClient.newHttpClient();
            String base = "http://127.0.0.1:" + server.port() + "/api";
            java.util.function.BiFunction<String, String, HttpResponse<String>> call = (methodPath, body) -> {
                String[] mp = methodPath.split(" ");
                try {
                    return client.send(HttpRequest.newBuilder(URI.create(base + mp[1])).method(mp[0],
                            body == null ? HttpRequest.BodyPublishers.noBody() : HttpRequest.BodyPublishers.ofString(body))
                            .build(), HttpResponse.BodyHandlers.ofString());
                } catch (Exception e) {
                    throw new RuntimeException(methodPath + " failed: " + e, e);
                }
            };

            assertEquals("{\"status\":\"ok\"}", call.apply("GET /health", null).body());
            Map<String, Object> options = (Map<String, Object>) Json.parse(call.apply("GET /options", null).body());
            assertTrue(options.containsKey("workloadDefaults") && options.containsKey("exampleRequest"));
            // the example request is valid
            assertEquals(200, call.apply("POST /validate", Json.write(options.get("exampleRequest"), false)).statusCode());
            assertEquals(16L, ((Map<String, Object>) Json.parse(call.apply("POST /validate", JSON).body())).get("totalRuns"));
            HttpResponse<String> run = call.apply("POST /run", JSON);
            assertEquals(200, run.statusCode());
            assertEquals(16, ((List<Object>) ((Map<String, Object>) Json.parse(run.body())).get("runs")).size());

            HttpResponse<String> started = call.apply("POST /jobs", JSON);
            assertEquals(202, started.statusCode());
            String id = (String) ((Map<String, Object>) Json.parse(started.body())).get("jobId");
            String status = "";
            for (int i = 0; i < 200 && !status.equals("COMPLETED"); i++) {
                Thread.sleep(50);
                status = (String) ((Map<String, Object>) Json.parse(call.apply("GET /jobs/" + id, null).body())).get("status");
            }
            assertEquals("COMPLETED", status);
            assertEquals(200, call.apply("GET /jobs/" + id + "/report", null).statusCode());
            assertEquals(1, ((List<Object>) ((Map<String, Object>) Json.parse(call.apply("GET /jobs", null).body())).get("jobs")).size());

            // errors
            HttpResponse<String> bad = call.apply("POST /run", "{\"capacities\":[1]}");
            assertEquals(400, bad.statusCode());
            assertTrue(bad.body().contains("workloads is required"));
            assertEquals(400, call.apply("POST /jobs", "").statusCode());
            assertEquals(404, call.apply("GET /nothing", null).statusCode());
            assertEquals(404, call.apply("GET /jobs/nope", null).statusCode());
            assertEquals(405, call.apply("PUT /jobs/" + id, "x").statusCode());
            assertEquals(204, call.apply("OPTIONS /jobs", null).statusCode());

            String longJob = "{\"capacities\":[100],\"repetitions\":50,\"workloads\":[{\"label\":\"l\",\"config\":"
                    + "{\"type\":\"ZIPFIAN\",\"requestCount\":1000000,\"keySpaceSize\":100000}}]}";
            String longId = (String) ((Map<String, Object>) Json.parse(call.apply("POST /jobs", longJob).body())).get("jobId");
            assertEquals(409, call.apply("GET /jobs/" + longId + "/report", null).statusCode());
            assertEquals(200, call.apply("DELETE /jobs/" + longId, null).statusCode());
            for (int i = 0; i < 100 && !status.equals("CANCELLED"); i++) {
                Thread.sleep(50);
                status = (String) ((Map<String, Object>) Json.parse(call.apply("GET /jobs/" + longId, null).body())).get("status");
            }
            assertEquals("CANCELLED", status);
        }
    }
}

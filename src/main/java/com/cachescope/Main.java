package com.cachescope;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CancellationException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Command line and HTTP API.
 *
 * <pre>
 * java -jar cachescope.jar demo                         print a comparison table
 * java -jar cachescope.jar run request.json [--out report.json]
 * java -jar cachescope.jar serve [--port 8080] [--host 127.0.0.1]
 * </pre>
 *
 * HTTP endpoints (all JSON; errors are {"error": "..."}; add ?pretty=true for indented output):
 * <pre>
 * GET    /api/health              {"status":"ok"}
 * GET    /api/options             allowed values, defaults, limits, an example request
 * POST   /api/validate            checks a request, returns its size (no run)
 * POST   /api/run                 runs a request and returns the report (blocking)
 * POST   /api/jobs                starts a background job (202)
 * GET    /api/jobs                all jobs
 * GET    /api/jobs/{id}           one job's status and progress
 * GET    /api/jobs/{id}/report    the report (409 until COMPLETED)
 * DELETE /api/jobs/{id}           cancels a job
 * </pre>
 */
public final class Main {

    private Main() {
    }

    public static void main(String[] args) throws Exception {
        String cmd = args.length == 0 ? "help" : args[0];
        try {
            switch (cmd) {
                case "demo":
                    System.out.print(summary(Benchmark.run(demoRequest())));
                    break;
                case "run": {
                    if (args.length < 2) throw new IllegalArgumentException("usage: run <request.json> [--out report.json]");
                    Benchmark.Request req = Benchmark.Request.fromJson(Files.readString(Path.of(args[1])));
                    System.err.println("Running " + req.totalRuns() + " runs...");
                    Benchmark.Report report = Benchmark.run(req);
                    System.out.print(summary(report));
                    if (args.length >= 4 && args[2].equals("--out")) {
                        Files.writeString(Path.of(args[3]), Json.write(report, true));
                        System.err.println("Wrote " + args[3]);
                    }
                    break;
                }
                case "serve": {
                    int port = 8080;
                    String host = "127.0.0.1";
                    for (int i = 1; i + 1 < args.length; i += 2) {
                        if (args[i].equals("--port")) port = Integer.parseInt(args[i + 1]);
                        else if (args[i].equals("--host")) host = args[i + 1];
                        else throw new IllegalArgumentException("unknown option " + args[i]);
                    }
                    Server s = Server.start(host, port);
                    System.out.println("CacheScope API on http://" + host + ":" + s.port() + "/api  (Ctrl+C to stop)");
                    Thread.currentThread().join(); // run until killed
                    break;
                }
                default:
                    System.out.println("Usage: java -jar cachescope.jar demo | run <request.json> [--out report.json]"
                            + " | serve [--port 8080] [--host 127.0.0.1]");
            }
        } catch (IllegalArgumentException e) {
            System.err.println("Error: " + e.getMessage());
            System.exit(2);
        }
    }

    /** Every workload type, three capacities, three repetitions. Also served as the example request. */
    static Benchmark.Request demoRequest() {
        List<Benchmark.WorkloadSpec> ws = new ArrayList<>();
        for (WorkloadGenerator.Type t : WorkloadGenerator.Type.values()) {
            ws.add(new Benchmark.WorkloadSpec(t.name().toLowerCase(Locale.ROOT), WorkloadGenerator.Config.builder()
                    .type(t).requestCount(20_000).keySpaceSize(1_000).recencyWindowSize(50).hotSetSize(50).build()));
        }
        return new Benchmark.Request(List.of(Benchmark.Policy.values()), List.of(50, 100, 200), ws, null, 3, 20, 20, true);
    }

    /** A plain-text table of mean hit rates, for the terminal. */
    static String summary(Benchmark.Report r) {
        StringBuilder sb = new StringBuilder(String.format(Locale.ROOT, "%d runs in %.2f s%n", r.totalRuns(),
                r.durationMillis() / 1000.0));
        for (Benchmark.WorkloadSummary w : r.workloads()) {
            sb.append(String.format(Locale.ROOT, "%n%s (%s, %,d requests, %,d keys)%n  %8s  %-5s  %-20s  %10s%n",
                    w.label(), w.config().type(), w.requestCount(), w.config().keySpaceSize(),
                    "capacity", "policy", "hit rate (mean +/- sd)", "evictions"));
            for (Benchmark.Aggregate a : r.aggregatesFor(w.label())) {
                sb.append(String.format(Locale.ROOT, "  %8d  %-5s  %6.2f%% +/- %5.2f%%      %10.0f%n", a.capacity(),
                        a.policy(), a.hitRate().mean() * 100, a.hitRate().stddev() * 100, a.evictions().mean()));
            }
            for (Benchmark.Winner win : r.winners()) {
                if (win.workloadLabel().equals(w.label())) {
                    sb.append(String.format(Locale.ROOT, "  best at %d: %s%n", win.capacity(), win.bestPolicies()));
                }
            }
        }
        return sb.toString();
    }

    // ================================================================== HTTP server

    /** A background benchmark. Fields are read by HTTP threads while the job thread writes them. */
    static final class Job {
        final String id = UUID.randomUUID().toString();
        final String submittedAt = Instant.now().toString();
        final Benchmark.Request request;
        final AtomicBoolean cancel = new AtomicBoolean();
        volatile String status = "QUEUED"; // QUEUED, RUNNING, COMPLETED, FAILED, CANCELLED
        volatile int completedRuns;
        volatile String currentRun = "";
        volatile String error;
        volatile Benchmark.Report report;

        Job(Benchmark.Request request) {
            this.request = request;
        }

        Map<String, Object> toMap() {
            Map<String, Object> m = new LinkedHashMap<>();
            int total = request.totalRuns();
            m.put("jobId", id);
            m.put("status", status);
            m.put("completedRuns", completedRuns);
            m.put("totalRuns", total);
            m.put("progress", total == 0 ? 1.0 : (double) completedRuns / total);
            m.put("currentRun", currentRun);
            m.put("submittedAt", submittedAt);
            m.put("error", error);
            return m;
        }
    }

    /** The HTTP API. Jobs run one at a time so they don't distort each other's timing. */
    public static final class Server implements AutoCloseable {
        private final HttpServer http;
        private final ExecutorService worker = Executors.newSingleThreadExecutor(r -> daemon(r, "cachescope-job"));
        private final ExecutorService httpThreads = Executors.newFixedThreadPool(4, r -> daemon(r, "cachescope-http"));
        private final Map<String, Job> jobs = new ConcurrentHashMap<>();

        private Server(String host, int port) throws IOException {
            http = HttpServer.create(new InetSocketAddress(host, port), 0);
            http.setExecutor(httpThreads);
            http.createContext("/", this::handle);
            http.start();
        }

        /** Port 0 picks a free port. */
        public static Server start(String host, int port) throws IOException {
            return new Server(host, port);
        }

        public int port() {
            return http.getAddress().getPort();
        }

        @Override
        public void close() {
            jobs.values().forEach(j -> j.cancel.set(true));
            http.stop(0);
            worker.shutdownNow();
            httpThreads.shutdownNow();
        }

        private void handle(HttpExchange ex) {
            boolean pretty = String.valueOf(ex.getRequestURI().getQuery()).contains("pretty=true");
            int status = 200;
            Object body;
            try {
                ex.getResponseHeaders().add("Access-Control-Allow-Origin", "*");
                ex.getResponseHeaders().add("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
                ex.getResponseHeaders().add("Access-Control-Allow-Headers", "Content-Type");
                if (ex.getRequestMethod().equals("OPTIONS")) { // CORS preflight
                    ex.sendResponseHeaders(204, -1);
                    ex.close();
                    return;
                }
                String route = ex.getRequestMethod() + " " + ex.getRequestURI().getPath().replaceAll("/+$", "");
                String[] parts = route.split("/");
                if (route.equals("GET /api/health")) {
                    body = Map.of("status", "ok");
                } else if (route.equals("GET /api/options")) {
                    body = options();
                } else if (route.equals("POST /api/validate")) {
                    Benchmark.Request req = Benchmark.Request.fromJson(readBody(ex));
                    Map<String, Object> m = new LinkedHashMap<>();
                    m.put("valid", true);
                    m.put("totalRuns", req.totalRuns());
                    m.put("totalRequests", req.totalRequests());
                    m.put("workloads", req.resolvedWorkloads());
                    body = m;
                } else if (route.equals("POST /api/run")) {
                    body = Benchmark.run(Benchmark.Request.fromJson(readBody(ex)));
                } else if (route.equals("POST /api/jobs")) {
                    Job job = new Job(Benchmark.Request.fromJson(readBody(ex)));
                    jobs.put(job.id, job);
                    worker.execute(() -> runJob(job));
                    status = 202;
                    body = job.toMap();
                } else if (route.equals("GET /api/jobs")) {
                    List<Map<String, Object>> list = new ArrayList<>();
                    jobs.values().forEach(j -> list.add(j.toMap()));
                    list.sort((a, b) -> ((String) a.get("submittedAt")).compareTo((String) b.get("submittedAt")));
                    body = Map.of("jobs", list);
                } else if (parts.length >= 4 && parts[1].equals("api") && parts[2].equals("jobs")) {
                    Job job = jobs.get(parts[3]);
                    String method = ex.getRequestMethod();
                    boolean report = parts.length == 5 && parts[4].equals("report");
                    if (job == null || parts.length > 5 || (parts.length == 5 && !report)) {
                        status = 404;
                        body = error("not found: " + ex.getRequestURI().getPath());
                    } else if (report && method.equals("GET")) {
                        if (job.report == null) {
                            status = 409;
                            body = error("job is " + job.status + "; the report exists only when COMPLETED");
                        } else {
                            body = job.report;
                        }
                    } else if (!report && method.equals("GET")) {
                        body = job.toMap();
                    } else if (!report && method.equals("DELETE")) {
                        job.cancel.set(true);
                        if (job.status.equals("QUEUED")) job.status = "CANCELLED";
                        body = job.toMap();
                    } else {
                        status = 405;
                        body = error("method " + method + " not allowed here");
                    }
                } else {
                    status = 404;
                    body = error("not found: " + route);
                }
            } catch (IllegalArgumentException e) {
                status = 400;
                body = error(e.getMessage());
            } catch (Exception | OutOfMemoryError e) {
                status = 500;
                body = error("internal error: " + e);
            }
            send(ex, status, body, pretty);
        }

        private static boolean serveStatic(HttpExchange ex, String rawPath) throws IOException {
            Path staticDir = Path.of("static");
            if (!Files.exists(staticDir) || !Files.isDirectory(staticDir)) return false;

            String relativePath = rawPath;
            while (relativePath.startsWith("/")) relativePath = relativePath.substring(1);
            if (relativePath.isEmpty()) relativePath = "index.html";

            Path staticRoot = staticDir.toAbsolutePath().normalize();
            Path target = staticRoot.resolve(relativePath).normalize();
            if (!target.startsWith(staticRoot) || !Files.isRegularFile(target)) {
                target = staticRoot.resolve("index.html");
                if (!Files.isRegularFile(target)) return false;
            }

            byte[] bytes = Files.readAllBytes(target);
            String fileName = target.getFileName().toString();
            int extensionStart = fileName.lastIndexOf('.');
            String extension = extensionStart < 0 ? "" : fileName.substring(extensionStart).toLowerCase(Locale.ROOT);
            String contentType = switch (extension) {
                case ".html" -> "text/html";
                case ".js", ".mjs" -> "application/javascript";
                case ".css" -> "text/css";
                case ".svg" -> "image/svg+xml";
                case ".png" -> "image/png";
                case ".jpg", ".jpeg" -> "image/jpeg";
                case ".ico" -> "image/x-icon";
                case ".json" -> "application/json";
                case ".woff" -> "font/woff";
                case ".woff2" -> "font/woff2";
                default -> "application/octet-stream";
            };

            ex.getResponseHeaders().set("Content-Type", contentType);
            ex.sendResponseHeaders(200, bytes.length);
            try (ex; OutputStream out = ex.getResponseBody()) {
                out.write(bytes);
            }
            return true;
        }

        private void runJob(Job job) {
            if (job.cancel.get()) {
                job.status = "CANCELLED";
                return;
            }
            job.status = "RUNNING";
            try {
                job.report = Benchmark.run(job.request, (done, total, current) -> {
                    job.completedRuns = done;
                    job.currentRun = current;
                }, job.cancel);
                job.status = "COMPLETED";
            } catch (CancellationException e) {
                job.status = "CANCELLED";
            } catch (RuntimeException | OutOfMemoryError e) {
                job.error = String.valueOf(e.getMessage());
                job.status = "FAILED";
            }
        }

        private static Map<String, Object> options() {
            Map<String, Object> limits = new LinkedHashMap<>();
            limits.put("maxRepetitions", Benchmark.MAX_REPETITIONS);
            limits.put("maxTimelinePoints", Benchmark.MAX_TIMELINE_POINTS);
            limits.put("maxTopKeys", Benchmark.MAX_TOP_KEYS);
            limits.put("maxTotalRuns", Benchmark.MAX_TOTAL_RUNS);
            limits.put("maxRequestsPerWorkload", Benchmark.MAX_REQUESTS_PER_WORKLOAD);
            limits.put("maxTotalRequests", Benchmark.MAX_TOTAL_REQUESTS);
            limits.put("maxSweepValues", Benchmark.MAX_SWEEP_VALUES);
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("schemaVersion", Benchmark.SCHEMA_VERSION);
            m.put("policies", List.of(Benchmark.Policy.values()));
            m.put("workloadTypes", List.of(WorkloadGenerator.Type.values()));
            m.put("sweepParameters", Benchmark.SWEEP_PARAMETERS);
            m.put("integerSweepParameters", new java.util.TreeSet<>(Benchmark.INTEGER_PARAMETERS));
            m.put("workloadDefaults", WorkloadGenerator.Config.builder().build());
            m.put("limits", limits);
            m.put("exampleRequest", demoRequest());
            return m;
        }

        private static String readBody(HttpExchange ex) throws IOException {
            try (InputStream in = ex.getRequestBody()) {
                byte[] b = in.readNBytes(1 << 20);
                if (b.length == 0) throw new IllegalArgumentException("request body is empty; expected JSON");
                return new String(b, StandardCharsets.UTF_8);
            }
        }

        private static void send(HttpExchange ex, int status, Object body, boolean pretty) {
            String json;
            try {
                json = Json.write(body, pretty);
            } catch (RuntimeException e) { // never leave the client without a response
                status = 500;
                json = Json.write(error("internal error: " + e), false);
            }
            try (ex) {
                byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
                ex.getResponseHeaders().set("Content-Type", "application/json; charset=utf-8");
                ex.sendResponseHeaders(status, bytes.length);
                try (OutputStream out = ex.getResponseBody()) {
                    out.write(bytes);
                }
            } catch (IOException ignored) {
                // the client went away
            }
        }

        private static Map<String, Object> error(String message) {
            Map<String, Object> m = new LinkedHashMap<>();
            m.put("error", message);
            return m;
        }

        private static Thread daemon(Runnable r, String name) {
            Thread t = new Thread(r, name);
            t.setDaemon(true);
            return t;
        }

        private static boolean serveStatic(HttpExchange ex, String rawPath) throws IOException {
            Path staticDir = Path.of("static");
            if (!Files.isDirectory(staticDir)) return false;

            String rel = rawPath.replaceFirst("^/+", "");
            if (rel.isEmpty()) rel = "index.html";

            Path base = staticDir.toAbsolutePath().normalize();
            Path target = base.resolve(rel).normalize();
            if (!target.startsWith(base) || !Files.isRegularFile(target)) {
                target = base.resolve("index.html");
            }
            if (!Files.isRegularFile(target)) return false;

            byte[] bytes = Files.readAllBytes(target);
            try (ex) {
                ex.getResponseHeaders().set("Content-Type", contentType(target.toString()));
                ex.sendResponseHeaders(200, bytes.length);
                try (OutputStream out = ex.getResponseBody()) {
                    out.write(bytes);
                }
            }
            return true;
        }

        private static String contentType(String path) {
            String extensionPath = path.toLowerCase(Locale.ROOT);
            if (extensionPath.endsWith(".html")) return "text/html; charset=utf-8";
            if (extensionPath.endsWith(".js") || extensionPath.endsWith(".mjs")) return "application/javascript; charset=utf-8";
            if (extensionPath.endsWith(".css")) return "text/css; charset=utf-8";
            if (extensionPath.endsWith(".svg")) return "image/svg+xml";
            if (extensionPath.endsWith(".png")) return "image/png";
            if (extensionPath.endsWith(".jpg") || extensionPath.endsWith(".jpeg")) return "image/jpeg";
            if (extensionPath.endsWith(".ico")) return "image/x-icon";
            if (extensionPath.endsWith(".json")) return "application/json; charset=utf-8";
            if (extensionPath.endsWith(".woff")) return "font/woff";
            if (extensionPath.endsWith(".woff2")) return "font/woff2";
            return "application/octet-stream";
        }
    }
}

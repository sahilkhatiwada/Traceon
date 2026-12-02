import express from "express";
import { apiTrace } from "../dist/index.js";

const requestCount = Number(process.env.BENCH_REQUESTS ?? 3000);
const concurrency = Number(process.env.BENCH_CONCURRENCY ?? 25);
const warmupCount = Math.min(500, Math.max(50, Math.round(requestCount * 0.1)));
const body = JSON.stringify({ item: "sample", password: "benchmark-secret" });

if (!Number.isSafeInteger(requestCount) || requestCount < 1) {
  throw new RangeError("BENCH_REQUESTS must be a positive safe integer");
}
if (!Number.isSafeInteger(concurrency) || concurrency < 1) {
  throw new RangeError("BENCH_CONCURRENCY must be a positive safe integer");
}

async function benchmark(name, traceOptions) {
  const app = express();
  app.use(express.json());
  if (traceOptions) {
    app.use(
      apiTrace({
        ...traceOptions,
        logger: { log() {} },
      }),
    );
  }
  app.post("/echo", (request, response) => response.json({ received: Boolean(request.body) }));

  const server = app.listen(0, "127.0.0.1");
  await new Promise((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/echo`;
  for (let index = 0; index < warmupCount; index += 1) {
    const response = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body,
    });
    await response.arrayBuffer();
    if (!response.ok) {
      throw new Error(`${name}: unexpected warmup HTTP ${response.status}`);
    }
  }

  const latencies = [];
  let nextRequest = 0;
  const memoryBefore = process.memoryUsage();
  let peakHeapUsed = memoryBefore.heapUsed;
  let peakRss = memoryBefore.rss;
  const sampleMemory = () => {
    const memory = process.memoryUsage();
    peakHeapUsed = Math.max(peakHeapUsed, memory.heapUsed);
    peakRss = Math.max(peakRss, memory.rss);
  };
  const memoryMonitor = setInterval(sampleMemory, 10);
  const startedAt = performance.now();

  try {
    await Promise.all(
      Array.from({ length: Math.min(concurrency, requestCount) }, async () => {
        while (nextRequest < requestCount) {
          nextRequest += 1;
          const requestStartedAt = performance.now();
          const response = await fetch(url, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
          });
          await response.arrayBuffer();
          if (!response.ok) {
            throw new Error(`${name}: unexpected HTTP ${response.status}`);
          }
          latencies.push(performance.now() - requestStartedAt);
        }
      }),
    );
  } finally {
    sampleMemory();
    clearInterval(memoryMonitor);
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  const durationMs = performance.now() - startedAt;
  const memoryAfter = process.memoryUsage();
  latencies.sort((left, right) => left - right);
  const meanLatencyMs = latencies.reduce((sum, latency) => sum + latency, 0) / latencies.length;
  const p95LatencyMs = latencies[Math.ceil(latencies.length * 0.95) - 1];

  return {
    scenario: name,
    requests: requestCount,
    warmupRequests: warmupCount,
    concurrency,
    requestsPerSecond: Math.round((requestCount / durationMs) * 1000),
    meanLatencyMs: Number(meanLatencyMs.toFixed(2)),
    p95LatencyMs: Number(p95LatencyMs.toFixed(2)),
    heapDeltaMiB: Number(
      ((memoryAfter.heapUsed - memoryBefore.heapUsed) / (1024 * 1024)).toFixed(2),
    ),
    peakHeapIncreaseMiB: Number(
      ((peakHeapUsed - memoryBefore.heapUsed) / (1024 * 1024)).toFixed(2),
    ),
    rssDeltaMiB: Number(((memoryAfter.rss - memoryBefore.rss) / (1024 * 1024)).toFixed(2)),
    peakRssIncreaseMiB: Number(((peakRss - memoryBefore.rss) / (1024 * 1024)).toFixed(2)),
  };
}

const scenarios = [
  ["express-only", undefined],
  ["api-trace-default", {}],
  [
    "api-trace-body-capture",
    { logRequest: true, captureRequestBody: true, captureResponseBody: true },
  ],
];

const results = [];
for (const [name, options] of scenarios) {
  results.push(await benchmark(name, options));
}

console.log(
  JSON.stringify(
    {
      node: process.version,
      platform: process.platform,
      arch: process.arch,
      note: "Sequential loopback smoke benchmark; memory metrics are sampled and machine-specific.",
      results,
    },
    null,
    2,
  ),
);

# Traceon

Lightweight, security-conscious HTTP request tracing for Node.js and Express.

[![npm version](https://img.shields.io/npm/v/%40lognix%2Ftraceon)](https://www.npmjs.com/package/@lognix/traceon)
[![npm downloads](https://img.shields.io/npm/dm/%40lognix%2Ftraceon)](https://www.npmjs.com/package/@lognix/traceon)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/types-TypeScript-blue)](https://www.typescriptlang.org/)

> **Release status:** The source is under active development. Install from npm only after
> a version has been published; this repository is not a promise that a release is available.

## Features

- Per-request UUIDs and response-header propagation.
- Monotonic response duration and response lifecycle tracking (including aborted connections).
- JSON or readable console output, or your own sync/async logger.
- Nested, case-insensitive redaction for request headers and captured bodies.
- Body capture disabled by default and bounded by a configurable byte limit.
- Express 4.18+ and Express 5 integration, with no required core runtime dependency.
- TypeScript declarations and ESM/CommonJS package entry points.

## Requirements

- Node.js 22 or later.
- Express 4.18 or Express 5 when using the Express adapter.

The package's tested Express integration currently uses Express 5. Express is an optional peer
dependency; install it in your application. No request or response objects are passed to loggers.

## Installation

```sh
npm install @lognix/traceon express
```

For Express 4 applications:

```sh
npm install @lognix/traceon express@^4.18
```

TypeScript applications also need the Express type definitions:

```sh
npm install --save-dev @types/express
```

## Quick start

```ts
import express from "express";
import { apiTrace } from "@lognix/traceon";

const app = express();

app.use(express.json());
app.use(apiTrace());

app.get("/health", (_request, response) => {
  response.json({ status: "ok" });
});

app.listen(3000);
```

By default, the middleware emits one response event per request, including method, path,
request ID, status, completion status, and elapsed milliseconds. It does not capture headers
or bodies. The generated `x-request-id` is also available as
`request.apiTrace?.requestId`.

To emit an additional event at request arrival:

```ts
app.use(apiTrace({ logRequest: true }));
```

Response events are enabled by default. To make the intent explicit and keep duration enabled:

```ts
app.use(apiTrace({ logResponse: true, trackDuration: true }));
```

## Output

Development defaults to readable console output; `NODE_ENV=production` defaults to JSON lines.
Set `format` to override that choice. Events use the same structure regardless of logger:

```json
{
  "type": "http_response",
  "requestId": "c1b620d0-fbc3-4f3e-b74b-0491f4ad8e16",
  "method": "GET",
  "path": "/api/users",
  "timestamp": "2026-12-02T12:00:00.000Z",
  "statusCode": 200,
  "durationMs": 42.31,
  "completionStatus": "completed"
}
```

`timestamp` is an ISO-8601 timestamp set when the middleware begins handling the request.
`completedAt` marks response completion. `durationMs` uses a monotonic clock and is omitted only
when `trackDuration` is false. A request event (when enabled) has `type: "http_request"` and is
emitted when the middleware runs; a response event is emitted once on response finish or
premature close.

## Configuration

All options are optional.

| Option                   | Default                              | Description                                                                       |
| ------------------------ | ------------------------------------ | --------------------------------------------------------------------------------- |
| `logRequest`             | `false`                              | Emit an event at request arrival.                                                 |
| `logResponse`            | `true`                               | Emit an event at response finish or premature close.                              |
| `trackDuration`          | `true`                               | Include elapsed response time in milliseconds.                                    |
| `requestIdHeader`        | `"x-request-id"`                     | Header to read and set for the request ID.                                        |
| `trustIncomingRequestId` | `false`                              | Reuse an incoming ID only if it matches the safe 1–128 character allowlist.       |
| `captureHeaders`         | `false`                              | Include redacted request headers in request events.                               |
| `captureRequestBody`     | `false`                              | Include the already-parsed, redacted request body in request events.              |
| `captureResponseBody`    | `false`                              | Observe writes and include parsed JSON response bodies in response events.        |
| `maxBodySize`            | `16384`                              | Maximum serialized bytes for each captured body. Must be a positive safe integer. |
| `maskFields`             | built-in fields                      | Extra case-insensitive keys to redact.                                            |
| `redactionValue`         | `"[REDACTED]"`                       | Replacement string for sensitive values.                                          |
| `captureClientIp`        | `false`                              | Include the direct socket peer IP (not a proxy-derived address).                  |
| `captureUserAgent`       | `false`                              | Include the request user-agent header.                                            |
| `format`                 | JSON in production, pretty otherwise | Select the built-in logger format.                                                |
| `logger`                 | built-in console logger              | Custom object implementing `log(event)`, sync or async.                           |
| `shouldLogRequest`       | —                                    | Filter request events using `TraceFilterContext`.                                 |
| `shouldLogResponse`      | —                                    | Filter response events using `TraceFilterContext`.                                |
| `onLoggerError`          | warning                              | Receive logger/filter errors; application responses continue.                     |

```ts
app.use(
  apiTrace({
    logRequest: true,
    captureHeaders: true,
    captureRequestBody: true,
    maskFields: ["privateCode", "dateOfBirth"],
    maxBodySize: 8 * 1024,
    shouldLogResponse: ({ statusCode }) => statusCode === undefined || statusCode >= 400,
  }),
);
```

## Request IDs

IDs are generated with `crypto.randomUUID()`. Incoming IDs are untrusted and ignored by default.
When `trustIncomingRequestId` is enabled, only values matching
`[A-Za-z0-9._:-]{1,128}` are accepted; invalid, repeated, or array-valued headers result in a new
UUID. The selected ID is returned in the configured response header and exposed through the
Express request-local `request.apiTrace.requestId` property.

If the application is behind a reverse proxy, configure Express `trust proxy` separately and
understand which proxy addresses you trust. `captureClientIp` deliberately reports the direct
socket peer and does not infer a forwarded client address.

## Redaction and payload capture

Built-in sensitive keys include `password`, `token`, `accessToken`, `refreshToken`,
`authorization`, `cookie`, `secret`, `apiKey`, and `clientSecret` (plus common HTTP header
spellings). Matching is case-insensitive and ignores hyphens, underscores, and spaces. Objects,
nested arrays, cycles, and accessor properties are handled without invoking getters.

Capture is opt-in. If capturing request bodies, place the middleware **after** the body parser:

```ts
app.use(express.json());
app.use(
  apiTrace({
    captureRequestBody: true,
    captureHeaders: true,
  }),
);
```

Request-body capture serializes only the body already parsed by Express; it does not read or
buffer the incoming stream. Bodies exceeding `maxBodySize` are omitted and marked with
`requestBodyTruncated`.

Response capture temporarily observes `write`/`end` only when explicitly enabled. It only emits
the response body if the response content type is JSON and the captured content parses as JSON.
The recorded JSON is redacted before logging. Non-JSON, malformed JSON, and incomplete oversized
JSON bodies are not emitted; an oversized captured body is marked `responseBodyTruncated`.
The observed write size is an application-level byte count and may differ from bytes on the
network due to compression or transport framing. Without capture, `responseSizeBytes` is emitted
only when a valid `Content-Length` is available.

If using middleware that wraps response writes (for example compression), install that middleware
before `apiTrace` so the tracing observer sees the application-level response chunks.

Redaction is not a substitute for data minimization. Avoid capturing data you do not need, and
apply appropriate access controls, retention limits, and logging policies to downstream sinks.

The standalone helper returns a redacted safe copy:

```ts
import { redact } from "@lognix/traceon";

const safePayload = redact(
  { password: "private", profile: { accessToken: "private", displayName: "Ada" } },
  { maskFields: ["privateCode"], replacement: "***" },
);
```

## Custom loggers

Custom loggers receive a plain `TraceEvent`, not Express request/response objects. A logger may
return a promise; the middleware does not wait for it before continuing the response.

```ts
import { apiTrace } from "@lognix/traceon";

app.use(
  apiTrace({
    logger: {
      async log(event) {
        await myLogTransport.write(event);
      },
    },
    onLoggerError(error, event) {
      // Route logging failures to an independent diagnostic channel.
      console.error("Trace transport failed", event.requestId, error);
    },
  }),
);
```

The package also exports `createConsoleLogger()` and `createJsonLogger()`. Logger failures and
filter exceptions do not interrupt request handling. By default, logger failures produce a
Node.js warning; configure `onLoggerError` to integrate with your own diagnostics.

## Public API

- `apiTrace(options?)`: Express middleware factory.
- `redact(value, options?)`: return a safe copy with sensitive object properties masked.
- `createRequestId()` / `isValidRequestId(value)`: request-ID helpers.
- `createTimer()`: monotonic timer returning elapsed milliseconds.
- `createConsoleLogger(sink?)` / `createJsonLogger(sink?)`: built-in logger adapters.
- `ApiTraceOptions`, `TraceEvent`, `TraceLogger`, `TraceFilterContext`, `RedactOptions`, `Timer`,
  `ApiTraceRequestContext`, and `ApiTraceMiddleware`: TypeScript types.

## Performance and limitations

The default path avoids body serialization and response method observation. Request and response
events allocate a small event object; custom asynchronous logger work runs independently of the
response. Body capture costs extra CPU and bounded memory and should be enabled only where useful.

Run the local comparison (after installing development dependencies) with:

```sh
npm run benchmark
```

The harness reports requests/second, mean and p95 request latency, and process memory delta for
plain Express, default middleware, and request/response JSON capture. It uses the current machine,
Node version, local HTTP loopback, a per-scenario warmup, and configured request count. It reports
heap and RSS deltas plus sampled peaks. Results are not portable performance claims; do not compare
runs from different machines or load conditions as controlled benchmarks.

## Development

```sh
npm ci
npm run typecheck
npm run lint
npm run format:check
npm test
npm run build
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for workflow and [SECURITY.md](SECURITY.md) for reporting
security issues. The GitHub repository URLs are set to
[`sahilkhatiwada/traceon`](https://github.com/sahilkhatiwada/traceon); create that
repository and enable private vulnerability reporting before release.

For the repository layout and internal event flow, see the [codebase guide](CODEBASE.md).

## License

MIT. See [LICENSE](LICENSE).

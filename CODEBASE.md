# Traceon Codebase Guide

This guide describes how the repository is organized and how a request becomes a Traceon log
event. For installation, configuration options, examples, and the complete public API, see
[README.md](README.md).

## Project overview

Traceon is a TypeScript library for request tracing in Express applications. Its middleware
creates a request ID, optionally emits a request event, and emits a response event when the
response finishes or the connection closes. Events go to a built-in or custom logger.

The package targets Node.js 22 or later. Express is an optional peer dependency used by the
adapter; the core tracing helpers do not require Express at runtime.

## Request and event flow

1. `apiTrace(options)` validates its options and selects a custom logger or a built-in logger.
2. For each request, the middleware reuses a valid incoming request ID only when explicitly
   configured to trust it; otherwise it creates a UUID. The ID is set on the response and
   exposed as `request.apiTrace.requestId`.
3. If request logging is enabled, the middleware creates an `http_request` event. Optional
   headers and parsed request bodies are redacted before being added to the event.
4. If response logging is enabled, the middleware observes response completion. A `finish`
   event is marked `completed`; an early `close` is marked `aborted` unless the response had
   already finished. Completion is guarded so only one response event is emitted.
5. The response event includes the status, completion time, and (by default) elapsed duration.
   Optional response-body capture observes response writes and only includes successfully parsed
   JSON bodies.
6. Events are sent to the logger without waiting for asynchronous logger work. Logger and filter
   failures are reported through `onLoggerError` or a Node.js warning and do not interrupt the
   application response.

Body capture is opt-in and bounded by `maxBodySize` (16 KiB by default). Request capture uses the
body already parsed by Express; it does not read the request stream. Redaction and safe
serialization are shared helpers used by capture and logging.

## Repository layout

```text
src/
  index.ts                         Public package exports
  adapters/express/
    middleware.ts                  Express middleware and request lifecycle
    types.ts                       Express Request type augmentation
  core/
    constants.ts                   Defaults, including sensitive field names
    create-trace.ts                Trace event construction
    request-id.ts                  Request ID and header-name validation
    timer.ts                       Monotonic elapsed-time helper
    types.ts                       Public event, options, and logger types
  logger/
    console-logger.ts              Readable console output
    json-logger.ts                 JSON-lines output
    logger.interface.ts            Shared logger type export
  redaction/
    default-sensitive-fields.ts    Default sensitive property names
    redact.ts                      Safe-copy redaction helper
  utils/
    safe-serialize.ts              Bounded, getter-safe serialization
tests/
  express/                         Middleware behavior tests
  package/                         ESM, CommonJS, and declaration checks
examples/                           Example Express application
benchmarks/                         Local Express performance comparison
```

Unit tests also live beside their corresponding modules under `src/`.

## Main modules

### Public API: `src/index.ts`

This is the package entry point. It re-exports `apiTrace`, request-ID and timer helpers, logger
factories, `redact`, and the public TypeScript types. Additions intended for consumers should be
exported here.

### Express adapter: `src/adapters/express/`

`middleware.ts` connects Express request and response lifecycle events to the core helpers and
logger interface. `types.ts` augments Express's `Request` type with the optional `apiTrace`
context. Keep Express-specific behavior in this adapter.

### Core: `src/core/`

The core contains shared event and option types, default values, event construction, request-ID
validation/generation, and the monotonic timer. `createTraceEvent` builds consistent event
objects; the middleware supplies request- and response-specific details.

### Logging: `src/logger/`

Both built-in loggers accept the same `TraceEvent` and serialize through `safeSerialize`. The
console logger produces readable output; the JSON logger emits one JSON value per line. A custom
logger implements `TraceLogger.log(event)` and receives event data rather than Express objects.

### Redaction and serialization

`redact` first converts input to a safe value, then masks default and configured field names.
Names match case-insensitively while ignoring hyphens, underscores, and spaces. Safe conversion
handles cycles and bounds traversal depth and node count; it also avoids invoking accessors.
`safeSerialize` is used when turning events or logger details into strings.

## Tests and package build

- `npm test` runs Vitest tests from `src/` and `tests/`.
- `npm run test:package` checks the built ESM/CommonJS exports and consumer TypeScript declarations.
- `npm run build` uses tsup to generate ESM, CommonJS, declarations, and sourcemaps in `dist/`.
- `npm run prepublishOnly` runs typecheck, lint, tests, build, package checks, and an npm pack dry
  run before publishing.

The `exports` map and `files` list in `package.json` define the consumer entry points and published
package contents. Update the package verification tests when changing those interfaces.

## Working on the code

For behavior changes, add focused tests alongside the related module or in `tests/`, update public
exports and README documentation when needed, and run the relevant checks. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the development workflow and [SECURITY.md](SECURITY.md) for
vulnerability reporting.

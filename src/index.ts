export { apiTrace } from "./adapters/express/middleware.js";
export { createRequestId, isValidRequestId } from "./core/request-id.js";
export { createTimer } from "./core/timer.js";
export type { Timer } from "./core/timer.js";
export { createConsoleLogger } from "./logger/console-logger.js";
export { createJsonLogger } from "./logger/json-logger.js";
export { redact } from "./redaction/redact.js";
export type { RedactOptions } from "./redaction/redact.js";
export type {
  ApiTraceMiddleware,
  ApiTraceOptions,
  ApiTraceRequest,
  ApiTraceRequestContext,
  TraceCompletionStatus,
  TraceEvent,
  TraceFilterContext,
  TraceLogger,
} from "./core/types.js";

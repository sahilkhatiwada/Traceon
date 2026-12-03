import type { IncomingMessage, ServerResponse } from "node:http";

export type TraceCompletionStatus = "completed" | "aborted";

export interface TraceEvent {
  type: "http_request" | "http_response";
  requestId: string;
  method: string;
  path: string;
  /** Timestamp when the middleware began handling this request. */
  timestamp: string;
  /** Timestamp when a response event was completed. */
  completedAt?: string;
  statusCode?: number;
  durationMs?: number;
  completionStatus?: TraceCompletionStatus;
  responseSizeBytes?: number;
  clientIp?: string;
  userAgent?: string;
  headers?: Record<string, unknown>;
  requestBody?: unknown;
  requestBodyTruncated?: boolean;
  responseBody?: unknown;
  responseBodyTruncated?: boolean;
}

export interface TraceFilterContext {
  requestId: string;
  method: string;
  path: string;
  statusCode?: number;
  completionStatus?: TraceCompletionStatus;
}

export interface TraceLogger {
  log(event: TraceEvent): void | Promise<void>;
}

export interface ApiTraceRequestContext {
  requestId: string;
}

export interface ApiTraceOptions {
  /** Emit an event when a request enters the middleware. Defaults to false. */
  logRequest?: boolean;
  /** Emit an event when the response finishes or closes. Defaults to true. */
  logResponse?: boolean;
  /** Include monotonic elapsed time in response events. Defaults to true. */
  trackDuration?: boolean;
  /** Response header used for the generated request ID. Defaults to x-request-id. */
  requestIdHeader?: string;
  /** Accept a valid ID from the configured request header. Defaults to false. */
  trustIncomingRequestId?: boolean;
  /** Include redacted request headers. Defaults to false. */
  captureHeaders?: boolean;
  /** Include the already-parsed request body. Defaults to false. */
  captureRequestBody?: boolean;
  /** Capture JSON response bodies via opt-in response write observation. Defaults to false. */
  captureResponseBody?: boolean;
  /** Maximum serialized size of each captured body in bytes. Defaults to 16 KiB. */
  maxBodySize?: number;
  /** Additional case-insensitive property/header names to redact. */
  maskFields?: readonly string[];
  /** Replacement used for redacted values. Defaults to [REDACTED]. */
  redactionValue?: string;
  /** Include the direct socket IP where available. Defaults to false. */
  captureClientIp?: boolean;
  /** Include the user-agent header. Defaults to false. */
  captureUserAgent?: boolean;
  /** Select the built-in console logger format. Defaults to JSON in production. */
  format?: "pretty" | "json";
  /** Custom logger takes precedence over the built-in logger. */
  logger?: TraceLogger;
  /** Optional filters; returning false suppresses the corresponding event. */
  shouldLogRequest?: (context: TraceFilterContext) => boolean;
  shouldLogResponse?: (context: TraceFilterContext) => boolean;
  /** Receives logger and filter errors without affecting application responses. */
  onLoggerError?: (error: unknown, event: TraceEvent) => void | Promise<void>;
}

export interface ApiTraceRequest extends IncomingMessage {
  originalUrl: string;
  body?: unknown;
  get(name: string): string | undefined;
  apiTrace?: ApiTraceRequestContext;
}

export type ApiTraceMiddleware = (
  request: ApiTraceRequest,
  response: ServerResponse,
  next: () => void,
) => void;

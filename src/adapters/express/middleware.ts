import type { Request, Response } from "express";
import "./types.js";
import {
  DEFAULT_MAX_BODY_SIZE,
  DEFAULT_REDACTION_VALUE,
  DEFAULT_REQUEST_ID_HEADER,
} from "../../core/constants.js";
import { createTraceEvent } from "../../core/create-trace.js";
import { createRequestId, isValidHeaderName, isValidRequestId } from "../../core/request-id.js";
import { createTimer } from "../../core/timer.js";
import type {
  ApiTraceMiddleware,
  ApiTraceOptions,
  TraceEvent,
  TraceFilterContext,
  TraceLogger,
} from "../../core/types.js";
import { createConsoleLogger } from "../../logger/console-logger.js";
import { createJsonLogger } from "../../logger/json-logger.js";
import { redact } from "../../redaction/redact.js";
import { safeSerialize } from "../../utils/safe-serialize.js";

interface CapturedBody {
  value?: unknown;
  truncated: boolean;
}

function captureBody(
  value: unknown,
  maxBodySize: number,
  replacement: string,
  fields: readonly string[],
): CapturedBody {
  const safeBody = redact(value, { maskFields: fields, replacement });
  const serialized = safeSerialize(safeBody);
  if (Buffer.byteLength(serialized, "utf8") > maxBodySize) {
    return { truncated: true };
  }
  return { value: safeBody, truncated: false };
}

function responseContentLength(response: Response): number | undefined {
  const value = response.getHeader("content-length");
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function installResponseBodyCapture(
  response: Response,
  maxBodySize: number,
  replacement: string,
  fields: readonly string[],
): {
  restore: () => void;
  body: () => { value?: unknown; truncated: boolean } | undefined;
  size: () => number;
  failure: () => unknown;
} {
  const originalWrite = response.write;
  const originalEnd = response.end;
  const chunks: Buffer[] = [];
  let capturedBytes = 0;
  let totalBytes = 0;
  let truncated = false;
  let captureFailure: unknown;

  function observe(chunk: unknown, encoding: unknown): void {
    if (chunk === null || chunk === undefined) {
      return;
    }

    try {
      let buffer: Buffer;
      if (typeof chunk === "string") {
        buffer = Buffer.from(
          chunk,
          typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8",
        );
      } else if (Buffer.isBuffer(chunk)) {
        buffer = chunk;
      } else if (chunk instanceof Uint8Array) {
        buffer = Buffer.from(chunk.buffer, chunk.byteOffset, chunk.byteLength);
      } else {
        return;
      }

      totalBytes += buffer.byteLength;
      const remaining = maxBodySize - capturedBytes;
      if (remaining <= 0) {
        truncated = true;
        return;
      }

      const captured = buffer.subarray(0, remaining);
      chunks.push(Buffer.from(captured));
      capturedBytes += captured.byteLength;
      if (captured.byteLength < buffer.byteLength) {
        truncated = true;
      }
    } catch (error) {
      captureFailure = error;
    }
  }

  response.write = ((...args: Parameters<typeof response.write>) => {
    observe(args[0], args[1]);
    return Reflect.apply(originalWrite, response, args) as boolean;
  }) as typeof response.write;

  response.end = ((...args: Parameters<typeof response.end>) => {
    observe(args[0], args[1]);
    return Reflect.apply(originalEnd, response, args) as ReturnType<typeof response.end>;
  }) as typeof response.end;

  return {
    restore(): void {
      response.write = originalWrite;
      response.end = originalEnd;
    },
    size: () => totalBytes,
    failure: () => captureFailure,
    body(): { value?: unknown; truncated: boolean } | undefined {
      const contentType = response.getHeader("content-type");
      if (typeof contentType !== "string" || !/(?:^|\/|\+)json(?:\s*;|$)/i.test(contentType)) {
        return undefined;
      }

      try {
        const parsed: unknown = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        const captured = captureBody(parsed, maxBodySize, replacement, fields);
        return { ...captured, truncated: truncated || captured.truncated };
      } catch {
        return truncated ? { truncated: true } : undefined;
      }
    },
  };
}

function createLogger(options: ApiTraceOptions): TraceLogger {
  if (options.logger) {
    return options.logger;
  }
  const format = options.format ?? (process.env.NODE_ENV === "production" ? "json" : "pretty");
  return format === "json" ? createJsonLogger() : createConsoleLogger();
}

function validateOptions(options: ApiTraceOptions): void {
  if (
    options.maxBodySize !== undefined &&
    (!Number.isSafeInteger(options.maxBodySize) || options.maxBodySize < 1)
  ) {
    throw new RangeError("maxBodySize must be a positive safe integer");
  }
  if (options.requestIdHeader !== undefined && !isValidHeaderName(options.requestIdHeader)) {
    throw new TypeError("requestIdHeader must be a valid HTTP header name");
  }
  if (options.redactionValue !== undefined && typeof options.redactionValue !== "string") {
    throw new TypeError("redactionValue must be a string");
  }
  if (
    options.maskFields !== undefined &&
    options.maskFields.some((field) => typeof field !== "string")
  ) {
    throw new TypeError("maskFields must contain only strings");
  }
  if (options.format !== undefined && options.format !== "pretty" && options.format !== "json") {
    throw new TypeError('format must be either "pretty" or "json"');
  }
  if (options.logger !== undefined && typeof options.logger.log !== "function") {
    throw new TypeError("logger must provide a log(event) function");
  }
  if (options.shouldLogRequest !== undefined && typeof options.shouldLogRequest !== "function") {
    throw new TypeError("shouldLogRequest must be a function");
  }
  if (options.shouldLogResponse !== undefined && typeof options.shouldLogResponse !== "function") {
    throw new TypeError("shouldLogResponse must be a function");
  }
  if (options.onLoggerError !== undefined && typeof options.onLoggerError !== "function") {
    throw new TypeError("onLoggerError must be a function");
  }
}

export function apiTrace(options: ApiTraceOptions = {}): ApiTraceMiddleware {
  validateOptions(options);

  const requestIdHeader = (options.requestIdHeader ?? DEFAULT_REQUEST_ID_HEADER).toLowerCase();
  const maxBodySize = options.maxBodySize ?? DEFAULT_MAX_BODY_SIZE;
  const replacement = options.redactionValue ?? DEFAULT_REDACTION_VALUE;
  const fields = options.maskFields ? [...options.maskFields] : [];
  const logRequest = options.logRequest ?? false;
  const logResponse = options.logResponse ?? true;
  const trackDuration = options.trackDuration ?? true;
  const logger = createLogger(options);

  function reportFailure(error: unknown, event: TraceEvent): void {
    if (!options.onLoggerError) {
      process.emitWarning(
        "[traceon] Logging failed; configure onLoggerError for diagnostics.",
        {
          code: "API_TRACE_LOGGER_ERROR",
        },
      );
      return;
    }

    try {
      void Promise.resolve(options.onLoggerError(error, event)).catch(() => {
        process.emitWarning("[traceon] onLoggerError failed.", {
          code: "API_TRACE_ERROR_HANDLER_ERROR",
        });
      });
    } catch {
      process.emitWarning("[traceon] onLoggerError failed.", {
        code: "API_TRACE_ERROR_HANDLER_ERROR",
      });
    }
  }

  function dispatch(event: TraceEvent): void {
    try {
      void Promise.resolve(logger.log(event)).catch((error: unknown) =>
        reportFailure(error, event),
      );
    } catch (error) {
      reportFailure(error, event);
    }
  }

  function passesFilter(
    filter: ApiTraceOptions["shouldLogRequest"] | ApiTraceOptions["shouldLogResponse"],
    context: TraceFilterContext,
    event: TraceEvent,
  ): boolean {
    if (!filter) {
      return true;
    }
    try {
      return filter(context);
    } catch (error) {
      reportFailure(error, event);
      return false;
    }
  }

  const middleware = (request: Request, response: Response, next: () => void): void => {
    const incomingId = request.headers[requestIdHeader];
    const requestId =
      options.trustIncomingRequestId === true && isValidRequestId(incomingId)
        ? incomingId
        : createRequestId();
    const path = (request.originalUrl || request.url).split("?", 1)[0] || "/";
    const startedAt = new Date();
    const timestamp = startedAt.toISOString();
    const timer = createTimer();
    const context: TraceFilterContext = {
      requestId,
      method: request.method,
      path,
    };

    request.apiTrace = { requestId };
    response.setHeader(requestIdHeader, requestId);

    const redactionOptions = { maskFields: fields, replacement };
    const headers =
      logRequest && options.captureHeaders
        ? (redact(request.headers, redactionOptions) as Record<string, unknown>)
        : undefined;
    const userAgent =
      logRequest && options.captureUserAgent ? request.get("user-agent") : undefined;
    const clientIp =
      logRequest && options.captureClientIp ? request.socket.remoteAddress : undefined;
    const requestBody =
      logRequest && options.captureRequestBody && request.body !== undefined
        ? captureBody(request.body, maxBodySize, replacement, fields)
        : undefined;

    if (logRequest) {
      const requestEvent = createTraceEvent("http_request", context, timestamp, {
        ...(headers ? { headers } : {}),
        ...(userAgent ? { userAgent } : {}),
        ...(clientIp ? { clientIp } : {}),
        ...(requestBody?.value !== undefined ? { requestBody: requestBody.value } : {}),
        ...(requestBody?.truncated ? { requestBodyTruncated: true } : {}),
      });
      if (passesFilter(options.shouldLogRequest, context, requestEvent)) {
        dispatch(requestEvent);
      }
    }

    if (!logResponse) {
      next();
      return;
    }

    const bodyCapture =
      options.captureResponseBody === true
        ? installResponseBodyCapture(response, maxBodySize, replacement, fields)
        : undefined;
    let completed = false;

    const complete = (completionStatus: "completed" | "aborted"): void => {
      if (completed) {
        return;
      }
      completed = true;
      response.removeListener("finish", onFinish);
      response.removeListener("close", onClose);
      bodyCapture?.restore();

      const responseContext: TraceFilterContext = {
        ...context,
        statusCode: response.statusCode,
        completionStatus,
      };
      const capturedResponseBody = bodyCapture?.body();
      const contentLength = responseContentLength(response);
      const event = createTraceEvent("http_response", responseContext, timestamp, {
        completedAt: new Date().toISOString(),
        statusCode: response.statusCode,
        completionStatus,
        ...(trackDuration ? { durationMs: timer.elapsedMs() } : {}),
        ...(contentLength !== undefined
          ? { responseSizeBytes: contentLength }
          : bodyCapture
            ? { responseSizeBytes: bodyCapture.size() }
            : {}),
        ...(capturedResponseBody?.value !== undefined
          ? { responseBody: capturedResponseBody.value }
          : {}),
        ...(capturedResponseBody?.truncated ? { responseBodyTruncated: true } : {}),
      });

      const captureError = bodyCapture?.failure();
      if (captureError !== undefined) {
        reportFailure(captureError, event);
      }

      if (passesFilter(options.shouldLogResponse, responseContext, event)) {
        dispatch(event);
      }
    };

    const onFinish = (): void => complete("completed");
    const onClose = (): void => {
      complete(response.writableFinished ? "completed" : "aborted");
    };

    response.once("finish", onFinish);
    response.once("close", onClose);
    next();
  };

  return middleware as ApiTraceMiddleware;
}

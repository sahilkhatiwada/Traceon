import type { TraceEvent, TraceLogger } from "../core/types.js";
import { safeSerialize } from "../utils/safe-serialize.js";
import type { LogSink } from "./json-logger.js";

export function createConsoleLogger(sink: LogSink = (line) => console.info(line)): TraceLogger {
  return {
    log(event: TraceEvent): void {
      const {
        clientIp,
        userAgent,
        headers,
        requestBody,
        requestBodyTruncated,
        responseBody,
        responseBodyTruncated,
        responseSizeBytes,
      } = event;
      const details = {
        ...(clientIp !== undefined ? { clientIp } : {}),
        ...(userAgent !== undefined ? { userAgent } : {}),
        ...(headers !== undefined ? { headers } : {}),
        ...(requestBody !== undefined ? { requestBody } : {}),
        ...(requestBodyTruncated ? { requestBodyTruncated } : {}),
        ...(responseBody !== undefined ? { responseBody } : {}),
        ...(responseBodyTruncated ? { responseBodyTruncated } : {}),
        ...(responseSizeBytes !== undefined ? { responseSizeBytes } : {}),
      };
      const detailText = Object.keys(details).length > 0 ? ` ${safeSerialize(details)}` : "";
      const request = `${event.method} ${event.path}`;
      if (event.type === "http_request") {
        sink(
          `[traceon] ${event.timestamp} --> ${request} id=${event.requestId}${detailText}`,
        );
        return;
      }

      const status = event.statusCode ?? "unknown";
      const duration = event.durationMs === undefined ? "" : ` ${event.durationMs.toFixed(2)}ms`;
      const completion = event.completionStatus ? ` ${event.completionStatus}` : "";
      const completedAt = event.completedAt ? ` completedAt=${event.completedAt}` : "";
      sink(
        `[traceon] ${event.timestamp} <-- ${request} ${status}${duration}${completion} id=${event.requestId}${completedAt}${detailText}`,
      );
    },
  };
}

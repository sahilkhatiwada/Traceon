import type { TraceEvent, TraceFilterContext } from "./types.js";

export function createTraceEvent(
  type: TraceEvent["type"],
  context: TraceFilterContext,
  timestamp: string,
  details: Omit<TraceEvent, "type" | "requestId" | "method" | "path" | "timestamp"> = {},
): TraceEvent {
  return {
    type,
    requestId: context.requestId,
    method: context.method,
    path: context.path,
    timestamp,
    ...details,
  };
}

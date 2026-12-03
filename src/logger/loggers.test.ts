import { describe, expect, it, vi } from "vitest";
import { createConsoleLogger } from "./console-logger.js";
import { createJsonLogger } from "./json-logger.js";

const event = {
  type: "http_response" as const,
  requestId: "req-1",
  method: "GET",
  path: "/health",
  timestamp: "2026-12-02T12:00:00.000Z",
  completedAt: "2026-12-02T12:00:00.004Z",
  statusCode: 200,
  durationMs: 4.25,
  completionStatus: "completed" as const,
};

describe("built-in loggers", () => {
  it("writes JSON structured events to the configured sink", () => {
    const sink = vi.fn();
    createJsonLogger(sink).log(event);

    expect(sink).toHaveBeenCalledWith(JSON.stringify(event));
  });

  it("writes a concise human-readable line to the configured sink", () => {
    const sink = vi.fn();
    createConsoleLogger(sink).log(event);

    expect(sink).toHaveBeenCalledWith(
      "[traceon] 2026-12-02T12:00:00.000Z <-- GET /health 200 4.25ms completed id=req-1 completedAt=2026-12-02T12:00:00.004Z",
    );
  });

  it("includes the request timestamp in request-arrival logs", () => {
    const sink = vi.fn();
    createConsoleLogger(sink).log({
      type: "http_request",
      requestId: "req-2",
      method: "POST",
      path: "/users",
      timestamp: "2026-12-02T12:00:00.000Z",
    });

    expect(sink).toHaveBeenCalledWith(
      "[traceon] 2026-12-02T12:00:00.000Z --> POST /users id=req-2",
    );
  });
});

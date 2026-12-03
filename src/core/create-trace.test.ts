import { describe, expect, it } from "vitest";
import { createTraceEvent } from "./create-trace.js";

describe("createTraceEvent", () => {
  it("creates a consistent event with the supplied request context", () => {
    const event = createTraceEvent(
      "http_response",
      {
        requestId: "req-1",
        method: "POST",
        path: "/users",
      },
      "2026-12-02T12:00:00.000Z",
      { statusCode: 201, completionStatus: "completed", durationMs: 2.5 },
    );

    expect(event).toEqual({
      type: "http_response",
      requestId: "req-1",
      method: "POST",
      path: "/users",
      timestamp: "2026-12-02T12:00:00.000Z",
      statusCode: 201,
      completionStatus: "completed",
      durationMs: 2.5,
    });
  });
});

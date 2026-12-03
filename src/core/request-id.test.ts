import { describe, expect, it } from "vitest";
import { createRequestId, isValidRequestId } from "./request-id.js";

describe("request IDs", () => {
  it("generates UUIDs", () => {
    expect(createRequestId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );
  });

  it.each(["req-123", "trace_456", "a.b:c"])("accepts a safe ID: %s", (value) => {
    expect(isValidRequestId(value)).toBe(true);
  });

  it.each(["", "a".repeat(129), "id with spaces", "secret\r\nx-header: value", 4, null])(
    "rejects an unsafe ID",
    (value) => {
      expect(isValidRequestId(value)).toBe(false);
    },
  );
});

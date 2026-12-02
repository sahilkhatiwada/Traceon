import { describe, expect, it } from "vitest";
import { redact } from "./redact.js";

describe("redact", () => {
  it("masks sensitive fields case-insensitively through arrays and nested objects", () => {
    const result = redact({
      PASSWORD: "p",
      profile: [{ accessToken: "a" }, { public: "ok" }],
      Authorization: "Bearer token",
    });

    expect(result).toEqual({
      PASSWORD: "[REDACTED]",
      profile: [{ accessToken: "[REDACTED]" }, { public: "ok" }],
      Authorization: "[REDACTED]",
    });
  });

  it("supports custom keys and a custom replacement", () => {
    expect(
      redact({ privateCode: "x" }, { maskFields: ["privateCode"], replacement: "***" }),
    ).toEqual({
      privateCode: "***",
    });
  });

  it("handles cycles and does not invoke getters", () => {
    const input: Record<string, unknown> = {};
    input.self = input;
    Object.defineProperty(input, "password", {
      enumerable: true,
      get() {
        throw new Error("getter must not execute");
      },
    });

    expect(redact(input)).toEqual({ self: "[Circular]", password: "[REDACTED]" });
  });

  it("handles objects that throw during inspection", () => {
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error("inspection failed");
        },
      },
    );

    expect(redact(hostile)).toBe("[Unserializable]");
  });
});

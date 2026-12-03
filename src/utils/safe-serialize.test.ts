import { describe, expect, it } from "vitest";
import { safeSerialize } from "./safe-serialize.js";

describe("safeSerialize", () => {
  it("serializes circular data and values JSON cannot represent", () => {
    const value: Record<string, unknown> = { count: 2n, invalid: Number.NaN };
    value.self = value;

    expect(safeSerialize(value)).toContain('"self":"[Circular]"');
    expect(safeSerialize(value)).toContain('"count":"2"');
    expect(safeSerialize(value)).toContain('"invalid":"NaN"');
  });

  it("does not execute object getters", () => {
    const value = Object.defineProperty({}, "data", {
      enumerable: true,
      get() {
        throw new Error("getter must not execute");
      },
    });

    expect(safeSerialize(value)).toBe('{"data":"[Accessor]"}');
  });
});

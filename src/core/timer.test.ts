import { describe, expect, it } from "vitest";
import { createTimer } from "./timer.js";

describe("createTimer", () => {
  it("measures elapsed time monotonically in milliseconds", async () => {
    const timer = createTimer();
    await new Promise((resolve) => setTimeout(resolve, 5));
    const first = timer.elapsedMs();
    const second = timer.elapsedMs();

    expect(first).toBeGreaterThanOrEqual(1);
    expect(second).toBeGreaterThanOrEqual(first);
  });
});

export interface Timer {
  elapsedMs(): number;
}

export function createTimer(): Timer {
  const startedAt = process.hrtime.bigint();

  return {
    elapsedMs(): number {
      return Number(process.hrtime.bigint() - startedAt) / 1_000_000;
    },
  };
}

const CIRCULAR_VALUE = "[Circular]";
const UNAVAILABLE_VALUE = "[Unserializable]";
const MAX_DEPTH = 32;
const MAX_NODES = 10_000;

function isRecord(value: object): value is Record<string, unknown> {
  return !Array.isArray(value);
}

export function toSafeValue(value: unknown): unknown {
  const ancestors = new WeakSet<object>();
  let visitedNodes = 0;

  function visit(current: unknown, depth: number): unknown {
    if (current === null || typeof current === "string" || typeof current === "boolean") {
      return current;
    }

    if (typeof current === "number") {
      return Number.isFinite(current) ? current : String(current);
    }

    if (typeof current === "bigint") {
      return current.toString();
    }

    if (typeof current === "undefined") {
      return "[undefined]";
    }

    if (typeof current === "symbol" || typeof current === "function") {
      return `[${typeof current}]`;
    }

    if (depth >= MAX_DEPTH || visitedNodes >= MAX_NODES) {
      return "[Truncated]";
    }

    visitedNodes += 1;
    const objectValue = current as object;

    if (ancestors.has(objectValue)) {
      return CIRCULAR_VALUE;
    }

    ancestors.add(objectValue);

    try {
      if (Buffer.isBuffer(current)) {
        return `[Buffer ${current.byteLength} bytes]`;
      }

      if (current instanceof Date) {
        return Number.isNaN(current.getTime()) ? "[Invalid Date]" : current.toISOString();
      }

      if (Array.isArray(current)) {
        const result: unknown[] = [];
        for (let index = 0; index < current.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(current, String(index));
          result.push(
            descriptor && "value" in descriptor ? visit(descriptor.value, depth + 1) : null,
          );
        }
        return result;
      }

      if (current instanceof Error) {
        const name = Object.getOwnPropertyDescriptor(current, "name")?.value;
        const message = Object.getOwnPropertyDescriptor(current, "message")?.value;
        return {
          name: typeof name === "string" ? name : "Error",
          message: typeof message === "string" ? message : "",
        };
      }

      if (!isRecord(objectValue)) {
        return UNAVAILABLE_VALUE;
      }

      const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
      for (const key of Object.keys(objectValue)) {
        const descriptor = Object.getOwnPropertyDescriptor(objectValue, key);
        if (descriptor && "value" in descriptor) {
          result[key] = visit(descriptor.value, depth + 1);
        } else if (descriptor) {
          result[key] = "[Accessor]";
        }
      }
      return result;
    } catch {
      return UNAVAILABLE_VALUE;
    } finally {
      ancestors.delete(objectValue);
    }
  }

  return visit(value, 0);
}

export function safeSerialize(value: unknown): string {
  try {
    const serialized = JSON.stringify(toSafeValue(value));
    return serialized ?? JSON.stringify(UNAVAILABLE_VALUE);
  } catch {
    return JSON.stringify(UNAVAILABLE_VALUE);
  }
}

import { DEFAULT_REDACTION_VALUE } from "../core/constants.js";
import { toSafeValue } from "../utils/safe-serialize.js";
import { DEFAULT_SENSITIVE_FIELDS } from "./default-sensitive-fields.js";

function normalizeFieldName(name: string): string {
  return name.toLowerCase().replace(/[-_\s]/g, "");
}

export interface RedactOptions {
  maskFields?: readonly string[];
  replacement?: string;
}

export function redact<T>(value: T, options: RedactOptions = {}): unknown {
  const sensitiveFields = new Set(
    [...DEFAULT_SENSITIVE_FIELDS, ...(options.maskFields ?? [])].map(normalizeFieldName),
  );
  const replacement = options.replacement ?? DEFAULT_REDACTION_VALUE;
  const safeValue = toSafeValue(value);

  function mask(current: unknown): unknown {
    if (Array.isArray(current)) {
      return current.map(mask);
    }

    if (current === null || typeof current !== "object") {
      return current;
    }

    const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
    for (const [key, nestedValue] of Object.entries(current)) {
      result[key] = sensitiveFields.has(normalizeFieldName(key)) ? replacement : mask(nestedValue);
    }
    return result;
  }

  return mask(safeValue);
}

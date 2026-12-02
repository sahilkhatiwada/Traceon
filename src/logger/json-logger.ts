import { safeSerialize } from "../utils/safe-serialize.js";
import type { TraceEvent, TraceLogger } from "../core/types.js";

export type LogSink = (line: string) => void;

export function createJsonLogger(sink: LogSink = (line) => console.log(line)): TraceLogger {
  return {
    log(event: TraceEvent): void {
      sink(safeSerialize(event));
    },
  };
}

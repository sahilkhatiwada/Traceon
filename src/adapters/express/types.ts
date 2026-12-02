import type { ApiTraceRequestContext } from "../../core/types.js";

declare module "express-serve-static-core" {
  interface Request {
    apiTrace?: ApiTraceRequestContext;
  }
}

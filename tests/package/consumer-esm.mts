import { apiTrace, createRequestId, redact } from "@lognix/traceon";
import type { Request } from "express";

apiTrace();
createRequestId();
redact({ password: "example" });

declare const request: Request;
const requestId: string | undefined = request.apiTrace?.requestId;
void requestId;

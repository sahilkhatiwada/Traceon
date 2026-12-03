/* eslint-disable @typescript-eslint/no-require-imports -- exercises CommonJS type resolution */
import traceon = require("@lognix/traceon");
import type { Request } from "express";

traceon.apiTrace();
traceon.createRequestId();
traceon.redact({ token: "example" });

declare const request: Request;
const requestId: string | undefined = request.apiTrace?.requestId;
void requestId;

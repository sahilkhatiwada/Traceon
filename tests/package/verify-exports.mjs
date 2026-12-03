import assert from "node:assert/strict";
import { createRequire } from "node:module";

const esm = await import("@lognix/traceon");
const require = createRequire(import.meta.url);
const commonjs = require("@lognix/traceon");
const requiredExports = [
  "apiTrace",
  "createRequestId",
  "isValidRequestId",
  "createTimer",
  "redact",
  "createConsoleLogger",
  "createJsonLogger",
];

for (const name of requiredExports) {
  assert.equal(typeof esm[name], "function", `ESM export ${name} is missing`);
  assert.equal(typeof commonjs[name], "function", `CommonJS export ${name} is missing`);
}

console.info("ESM and CommonJS package exports are available.");

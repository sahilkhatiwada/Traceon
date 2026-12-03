import express from "express";
import { request as httpRequest } from "node:http";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { apiTrace } from "../../src/index.js";
import type { TraceEvent, TraceLogger } from "../../src/index.js";

const servers: Server[] = [];

async function createServer(
  options: Parameters<typeof apiTrace>[0],
  configure: (app: express.Express) => void,
): Promise<{ url: string; events: TraceEvent[]; server: Server }> {
  const events: TraceEvent[] = [];
  const app = express();
  app.use(express.json());
  app.use(
    apiTrace({
      ...options,
      logger: options?.logger ?? {
        log(event) {
          events.push(event);
        },
      },
    }),
  );
  configure(app);
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once("listening", resolve);
    server.once("error", reject);
  });
  const address = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${address.port}`, events, server };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error ? reject(error) : resolve()));
        }),
    ),
  );
});

describe("apiTrace Express middleware", () => {
  it("adds a generated request ID and logs response status and duration", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/health", (request, response) => {
        response.json({ requestId: request.apiTrace?.requestId });
      });
    });

    const response = await fetch(`${app.url}/health`);
    const payload = (await response.json()) as { requestId: string };
    const event = app.events.find((entry) => entry.type === "http_response");

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toBe(payload.requestId);
    expect(payload.requestId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(event).toMatchObject({
      type: "http_response",
      requestId: payload.requestId,
      method: "GET",
      path: "/health",
      statusCode: 200,
      completionStatus: "completed",
    });
    expect(event?.durationMs).toBeGreaterThanOrEqual(0);
    expect(event?.completedAt).toBeDefined();
  });

  it("only trusts valid incoming IDs when explicitly enabled", async () => {
    const app = await createServer({ trustIncomingRequestId: true }, (instance) => {
      instance.get("/", (_request, response) => response.end("ok"));
    });

    const trusted = await fetch(`${app.url}/`, { headers: { "x-request-id": "client-123" } });
    const invalid = await fetch(`${app.url}/`, { headers: { "x-request-id": "bad id" } });

    expect(trusted.headers.get("x-request-id")).toBe("client-123");
    expect(invalid.headers.get("x-request-id")).not.toBe("bad id");
    expect(invalid.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("generates an ID instead of trusting an incoming value by default", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/", (_request, response) => response.end("ok"));
    });

    const response = await fetch(`${app.url}/`, {
      headers: { "x-request-id": "untrusted-client-id" },
    });

    expect(response.headers.get("x-request-id")).not.toBe("untrusted-client-id");
    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("redacts explicitly captured request and JSON response bodies", async () => {
    const app = await createServer(
      {
        logRequest: true,
        captureRequestBody: true,
        captureHeaders: true,
        captureResponseBody: true,
        maskFields: ["privateCode"],
      },
      (instance) => {
        instance.post("/echo", (request, response) => {
          response.json({ password: request.body.password, privateCode: request.body.privateCode });
        });
      },
    );

    await fetch(`${app.url}/echo`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer hidden" },
      body: JSON.stringify({ password: "secret", privateCode: "classified" }),
    });

    const requestEvent = app.events.find((entry) => entry.type === "http_request");
    const responseEvent = app.events.find((entry) => entry.type === "http_response");
    expect(requestEvent?.requestBody).toMatchObject({
      password: "[REDACTED]",
      privateCode: "[REDACTED]",
    });
    expect(requestEvent?.headers?.authorization).toBe("[REDACTED]");
    expect(responseEvent?.responseBody).toMatchObject({
      password: "[REDACTED]",
      privateCode: "[REDACTED]",
    });
    expect(JSON.stringify(app.events)).not.toContain("classified");
    expect(JSON.stringify(app.events)).not.toContain("Bearer hidden");
  });

  it("respects event filters and continues when a custom logger throws", async () => {
    const onLoggerError = vi.fn();
    const logger: TraceLogger = {
      log() {
        throw new Error("logger offline");
      },
    };
    const app = await createServer(
      {
        logger,
        onLoggerError,
      },
      (instance) => {
        instance.get("/", (_request, response) => response.status(201).end("created"));
      },
    );

    const response = await fetch(`${app.url}/`);

    expect(response.status).toBe(201);
    expect(app.events).toEqual([]);
    expect(onLoggerError).toHaveBeenCalledOnce();
  });

  it("applies response filters before calling the logger", async () => {
    const logger: TraceLogger = { log: vi.fn() };
    const app = await createServer({ logger, shouldLogResponse: () => false }, (instance) => {
      instance.get("/", (_request, response) => response.end("filtered"));
    });

    await fetch(`${app.url}/`);

    expect(logger.log).not.toHaveBeenCalled();
  });

  it("supports PUT and DELETE methods", async () => {
    const app = await createServer({}, (instance) => {
      instance.put("/resource", (_request, response) => response.status(204).end());
      instance.delete("/resource", (_request, response) => response.status(204).end());
    });

    await Promise.all([
      fetch(`${app.url}/resource`, { method: "PUT" }),
      fetch(`${app.url}/resource`, { method: "DELETE" }),
    ]);

    expect(
      app.events
        .filter((event) => event.type === "http_response")
        .map((event) => event.method)
        .sort(),
    ).toEqual(["DELETE", "PUT"]);
  });

  it("measures slow handlers with a monotonic duration", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/slow", (_request, response) => {
        setTimeout(() => response.end("done"), 35);
      });
    });

    await fetch(`${app.url}/slow`);
    const event = app.events.find((entry) => entry.type === "http_response");

    expect(event?.durationMs).toBeGreaterThanOrEqual(25);
  });

  it("does not log when both event types are disabled", async () => {
    const logger: TraceLogger = { log: vi.fn() };
    const app = await createServer(
      { logRequest: false, logResponse: false, logger },
      (instance) => {
        instance.get("/", (_request, response) => response.end("ok"));
      },
    );

    const response = await fetch(`${app.url}/`);

    expect(response.headers.get("x-request-id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(logger.log).not.toHaveBeenCalled();
  });

  it("handles asynchronous logger rejection without affecting the response", async () => {
    const onLoggerError = vi.fn();
    const logger: TraceLogger = {
      log: () => Promise.reject(new Error("async logger unavailable")),
    };
    const app = await createServer({ logger, onLoggerError }, (instance) => {
      instance.get("/", (_request, response) => response.status(202).end("accepted"));
    });

    const response = await fetch(`${app.url}/`);
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(response.status).toBe(202);
    expect(onLoggerError).toHaveBeenCalledOnce();
  });

  it("supports request events and omits body capture by default", async () => {
    const app = await createServer({ logRequest: true }, (instance) => {
      instance.post("/", (request, response) => response.json(request.body));
    });

    await fetch(`${app.url}/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ token: "must-not-be-recorded" }),
    });

    expect(app.events.map((event) => event.type)).toEqual(["http_request", "http_response"]);
    expect(app.events[0]?.requestBody).toBeUndefined();
    expect(JSON.stringify(app.events)).not.toContain("must-not-be-recorded");
  });

  it("bounds captured payloads and marks truncated bodies", async () => {
    const app = await createServer(
      {
        logRequest: true,
        captureRequestBody: true,
        captureResponseBody: true,
        maxBodySize: 8,
      },
      (instance) => {
        instance.post("/", (_request, response) => response.json({ result: "long response" }));
      },
    );

    await fetch(`${app.url}/`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ value: "long request" }),
    });

    const requestEvent = app.events.find((event) => event.type === "http_request");
    const responseEvent = app.events.find((event) => event.type === "http_response");
    expect(requestEvent?.requestBody).toBeUndefined();
    expect(requestEvent?.requestBodyTruncated).toBe(true);
    expect(responseEvent?.responseBody).toBeUndefined();
    expect(responseEvent?.responseBodyTruncated).toBe(true);
  });

  it("records premature connection termination once as an aborted response", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/disconnect", (_request, response) => {
        response.write("started");
      });
    });

    await new Promise<void>((resolve) => {
      const client = httpRequest(`${app.url}/disconnect`, (response) => {
        response.destroy();
        resolve();
      });
      client.on("error", () => {});
      client.end();
    });

    await new Promise<void>((resolve, reject) => {
      const deadline = Date.now() + 1500;
      const check = (): void => {
        const event = app.events.find((entry) => entry.type === "http_response");
        if (event) {
          expect(event.completionStatus).toBe("aborted");
          resolve();
          return;
        }
        if (Date.now() >= deadline) {
          reject(new Error("Timed out waiting for the aborted response event"));
          return;
        }
        setTimeout(check, 10);
      };
      check();
    });
  });

  it("keeps request IDs isolated for concurrent requests", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/:id", (_request, response) => response.end("ok"));
    });

    await Promise.all(Array.from({ length: 20 }, (_, index) => fetch(`${app.url}/${index}`)));
    const ids = app.events.map((event) => event.requestId);

    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
  });

  it("records client and server error response status codes", async () => {
    const app = await createServer({}, (instance) => {
      instance.get("/:status", (request, response) => {
        response.status(Number(request.params.status)).end();
      });
    });

    await Promise.all([400, 401, 404, 500].map((status) => fetch(`${app.url}/${status}`)));

    expect(
      app.events
        .filter((event) => event.type === "http_response")
        .map((event) => event.statusCode)
        .sort((left, right) => (left ?? 0) - (right ?? 0)),
    ).toEqual([400, 401, 404, 500]);
  });
});

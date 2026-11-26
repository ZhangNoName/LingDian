import assert from "node:assert/strict";
import test from "node:test";
import { createClientLogReporter } from "../dist/index.js";

test("does not drop reports while an earlier send is pending", async () => {
  const events = [];
  let releaseFirst;
  const firstPending = new Promise((resolve) => {
    releaseFirst = resolve;
  });
  const reporter = createClientLogReporter("MINIAPP", async (event) => {
    events.push(event);
    if (events.length === 1) await firstPending;
  });

  reporter.report(new Error("first"));
  reporter.report(new Error("second"));
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(events.map((event) => event.message), ["first", "second"]);
  releaseFirst();
});

test("swallows synchronous sender failures", async () => {
  const reporter = createClientLogReporter("MINIAPP", () => {
    throw new Error("sender failed");
  });

  assert.doesNotThrow(() => reporter.report(new Error("application failed")));
  await new Promise((resolve) => setImmediate(resolve));
});

test("reports only HTTP 5xx and sends a bounded request ID without the response body", async () => {
  const events = [];
  const reporter = createClientLogReporter("ADMIN_WEB", (event) => events.push(event));
  reporter.reportHttpFailure(new Response(null, { status: 400, headers: { "X-Request-Id": "validation" } }));
  reporter.reportHttpFailure(new Response("private body", { status: 503, headers: { "X-Request-Id": "request:451" } }));
  reporter.reportHttpFailure(new Response(null, { status: 502, headers: { "X-Request-Id": "x".repeat(65) } }));
  await new Promise((resolve) => setImmediate(resolve));

  assert.deepEqual(events, [
    { source: "ADMIN_WEB", level: "ERROR", event: "HTTP_5XX", message: "接口返回 HTTP 503", requestId: "request:451", details: { statusCode: 503 } },
    { source: "ADMIN_WEB", level: "ERROR", event: "HTTP_5XX", message: "接口返回 HTTP 502", details: { statusCode: 502 } },
  ]);
});

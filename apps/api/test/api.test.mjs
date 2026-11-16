import assert from "node:assert/strict";
import test from "node:test";
import app from "../src/index.ts";

test("message endpoint returns a JSON welcome message", async () => {
  const response = await app.request("/api/message");
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), {
    message: "Welcome to Engineering Workflow Lab!",
  });
});

test("health endpoint stays available", async () => {
  const response = await app.request("/api/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("unknown API routes and unsupported writes return 404", async () => {
  for (const [path, method] of [
    ["/api/missing", "GET"],
    ["/api/message", "POST"],
  ]) {
    const response = await app.request(path, { method });
    assert.equal(response.status, 404);
  }
});

import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import api from "../../api/src/index.ts";
import worker from "../src/worker.ts";

afterEach(() => mock.restoreAll());

test("routes same-origin API requests through the service binding", async () => {
  const response = await worker.fetch(
    new Request("https://web.example/api/message"),
    {
      API: { fetch: (request) => api.fetch(request) },
      ASSETS: { fetch: () => assert.fail("API request reached static assets") },
    },
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), {
    message: "Welcome to Engineering Workflow Lab!",
  });
});

test("preserves API errors instead of returning the SPA fallback", async () => {
  const response = await worker.fetch(
    new Request("https://web.example/api/missing"),
    {
      API: { fetch: (request) => api.fetch(request) },
      ASSETS: { fetch: () => assert.fail("API request reached static assets") },
    },
  );

  assert.equal(response.status, 404);
});

test("returns a bounded JSON error when the API binding fails", async () => {
  const log = mock.method(console, "error", () => {});
  const response = await worker.fetch(
    new Request("https://web.example/api/message"),
    {
      API: {
        fetch: async () => {
          throw new Error("Private service details");
        },
      },
    },
  );

  assert.equal(response.status, 502);
  assert.deepEqual(await response.json(), { error: "API service unavailable" });
  assert.equal(log.mock.callCount(), 1);
  assert.doesNotMatch(
    JSON.stringify(log.mock.calls),
    /Private service details/,
  );
});

test("serves pages and assets without calling the API", async () => {
  for (const path of ["/", "/assets/main.js", "/apiary"]) {
    const request = new Request(`https://web.example${path}`);
    const asset = new Response("Static asset");
    const response = await worker.fetch(request, {
      API: { fetch: () => assert.fail("Static request reached API") },
      ASSETS: {
        fetch: (received) => {
          assert.equal(received, request);
          return asset;
        },
      },
    });

    assert.equal(response, asset);
  }
});

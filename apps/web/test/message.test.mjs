import assert from "node:assert/strict";
import { afterEach, mock, test } from "node:test";
import { fetchMessage } from "../src/message.ts";

afterEach(() => mock.restoreAll());

test("fetches the message from the same origin", async () => {
  const fetch = mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/api/message");
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ message: "Hello from the API" });
  });

  assert.equal(
    await fetchMessage(new AbortController().signal),
    "Hello from the API",
  );
  assert.equal(fetch.mock.callCount(), 1);
});

test("rejects failed requests and invalid response bodies", async () => {
  for (const response of [
    Response.json({ error: "Unavailable" }, { status: 502 }),
    new Response("<html>Fallback page</html>"),
    Response.json(null),
    Response.json({}),
    Response.json({ message: 123 }),
    Response.json({ message: "   " }),
  ]) {
    mock.method(globalThis, "fetch", async () => response);
    await assert.rejects(fetchMessage(new AbortController().signal));
    mock.restoreAll();
  }
});

test("propagates cancellation to the request", async () => {
  const controller = new AbortController();
  mock.method(globalThis, "fetch", async (_url, { signal }) => {
    controller.abort();
    assert.equal(signal.aborted, true);
    signal.throwIfAborted();
  });

  await assert.rejects(fetchMessage(controller.signal), { name: "AbortError" });
});

test("bounds the request with a timeout", async () => {
  const timeout = AbortSignal.abort(
    new DOMException("Timed out", "TimeoutError"),
  );
  mock.method(AbortSignal, "timeout", (duration) => {
    assert.equal(duration, 10_000);
    return timeout;
  });
  mock.method(globalThis, "fetch", async (_url, { signal }) => {
    signal.throwIfAborted();
  });

  await assert.rejects(fetchMessage(new AbortController().signal), {
    name: "TimeoutError",
  });
});

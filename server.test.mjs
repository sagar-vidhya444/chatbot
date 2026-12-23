import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "./server.mjs";

// A fake AI, so tests need no API key and no internet
const fakeAI = async () => ({ ok: true, json: async () => ({ choices: [{ message: { content: "hi!" } }] }) });

async function withServer(run) {
  const server = createServer({ apiKey: "test", fetchFn: fakeAI });
  await new Promise((r) => server.listen(0, r));
  try { await run(`http://localhost:${server.address().port}`); }
  finally { server.close(); }
}

test("home page and health check work", () => withServer(async (url) => {
  assert.equal((await fetch(url + "/")).status, 200);
  assert.equal((await fetch(url + "/health")).status, 200);
}));

test("chat returns a reply", () => withServer(async (url) => {
  const res = await fetch(url + "/chat", { method: "POST", body: JSON.stringify({ messages: [{ role: "user", content: "hello" }] }) });
  assert.deepEqual(await res.json(), { reply: "hi!" });
}));

test("bad input is rejected", () => withServer(async (url) => {
  const res = await fetch(url + "/chat", { method: "POST", body: "oops" });
  assert.equal(res.status, 400);
}));

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { bridge, digest } from "./bridge.js";
const guild = "123456789012345678";
const job = {
  guild,
  nonce: "1".repeat(64),
  action: "inventory",
  args: {},
  expires: Date.now() + 60000,
};
function req(j) {
  const body = JSON.stringify(j);
  return new Request("https://example.org/bridge", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "content-length": String(body.length),
    },
    body,
  });
}
test("reject altered, foreign, expired and unsupported jobs", async () => {
  for (const patch of [
    { guild: "123456789012345679" },
    { expires: 1 },
    { action: "delete" },
  ]) {
    const j = { ...job, ...patch };
    assert.equal(
      (await bridge(req(j), { GUILDS: guild }, await digest(JSON.stringify(j))))
        .status,
      403,
    );
  }
  assert.equal(
    (
      await bridge(
        req({ ...job, action: "mailbox" }),
        { GUILDS: guild },
        await digest(JSON.stringify(job)),
      )
    ).status,
    403,
  );
});
test("concurrent submissions only execute once, read-only inventory", async (t) => {
  const db = new DatabaseSync(":memory:");
  const env = {
    GUILDS: guild,
    APP: guild,
    DISCORD_TOKEN: "test",
    DB: {
      exec: (s) => db.exec(s),
      prepare: (s) => ({
        bind: (x) => ({ run: async () => ({ meta: db.prepare(s).run(x) }) }),
      }),
    },
  };
  const calls = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(init.method ?? "GET", "GET");
    return Response.json(url.endsWith("@me") ? { id: guild } : []);
  });
  const hash = await digest(JSON.stringify(job));
  const responses = await Promise.all([
    bridge(req(job), env, hash),
    bridge(req(job), env, hash),
  ]);
  assert.deepEqual(responses.map((r) => r.status).sort(), [200, 409]);
  assert.equal(calls.mock.callCount(), 3);
  assert.equal(db.prepare("SELECT state FROM bridge_jobs").get().state, "done");
});

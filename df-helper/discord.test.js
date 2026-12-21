import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { service } from "./discord.js";
const g = "1584351660543574120",
  user = "123456789012345678",
  app = "1583050359201595474";
const db = new DatabaseSync(":memory:");

const env = {
  GUILDS: g,
  APP: app,
  DISCORD_TOKEN: "fake",
  DB: {
    exec: (s) => {
      assert.equal(
        s,
        readFileSync(new URL("./schema.sql", import.meta.url), "utf8").trim(),
      );
      db.exec(s);
    },
    prepare: (s) => ({
      bind: (...args) => {
        const stmt = db.prepare(s);
        return {
          first: () => stmt.get(...args),
          run: () => ({ meta: stmt.run(...args) }),
          all: () => ({ results: stmt.all(...args) }),
        };
      },
    }),
    batch: (arr) => arr.map((x) => x.run()),
  },
};
test("Servergrenze", () => assert.throws(() => service(env, user)));
test("Briefkasten, Rollen, Zugriff und Archiv", async (t) => {
  const channels = [],
    roles = [],
    messages = [];
  let seq = 200000000000000000n;
  t.mock.method(globalThis, "fetch", async (url, { method, body }) => {
    const p = new URL(url).pathname.split("/").pop();
    assert.notEqual(method, "DELETE");
    const list =
      p === "roles"
        ? roles
        : p === "channels"
          ? channels
          : p === "messages"
            ? messages
            : null;
    const obj = channels.find((c) => c.id === p);
    if (method === "GET") return Response.json(list || obj);
    if (method === "PUT") return new Response(null, { status: 204 });
    if (method === "PATCH")
      return Response.json(Object.assign(obj, JSON.parse(body)));
    const x = { id: String(++seq), guild_id: g, ...JSON.parse(body) };
    list.push(x);
    return Response.json(x);
  });
  const { run, ticket } = service(env, g);
  const box = await run("mailbox");
  assert.deepEqual(await run("mailbox"), box);
  assert.equal(messages.length, 1);
  await run("assign", { user, role: box.team });
  await assert.rejects(run("assign", { user, role: g }));
  const i = {
    member: { user: { id: user }, roles: [] },
    id: "345678901234567890",
    message: { id: box.panel },
    channel_id: box.box,
    data: { custom_id: "df_open" },
  };
  await ticket(i);
  const c = channels.at(-1);
  await ticket({ ...i, id: "456789012345678901" });
  assert.equal(channels.length, 3);
  assert.equal(c.permission_overwrites.find((p) => p.id === g).deny, "1024");
  assert.ok(c.permission_overwrites.some((p) => p.id === user));
  await assert.rejects(run("rename", { channel: c.id, name: "fremd" }));
  i.channel_id = c.id;
  i.data.custom_id = "df_close:" + i.id;
  await assert.rejects(ticket(i));
  i.member.roles.push(box.team);
  await ticket(i);
  assert.match(c.name, /^archiv-/);
  assert.equal(c.permission_overwrites.find((p) => p.id === user).deny, "2048");
  const voice = await run("create", { kind: "voice", name: "Treff" });
  await run("rename", { channel: voice, name: "Treffpunkt" });
  await run("access", { channel: voice, role: box.team });
  assert.equal(channels.at(-1).name, "Treffpunkt");
  assert.ok((await run("audit")).length > 5);
  const section = {
    name: "Werkstatt",
    access: "private",
    roleName: "Team",
    channels: [
      { name: "lager", kind: "text" },
      { name: "Besprechung", kind: "voice" },
    ],
  };
  const result = await run("section", section);
  assert.deepEqual(await run("section", section), result);
  for (const obj of channels.slice(-3)) {
    assert.equal(
      obj.permission_overwrites.find((p) => p.id === g).deny,
      "1024",
    );
    assert.ok(obj.permission_overwrites.some((p) => p.id === result.role));
  }
  assert.equal(channels.at(-1).parent_id, result.category);
  await assert.rejects(run("section", { ...section, roleName: "" }));
});

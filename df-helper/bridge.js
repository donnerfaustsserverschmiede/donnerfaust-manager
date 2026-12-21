import { service, check } from "./discord.js";
import { approval } from "./approval.js";
const actions = [
  "inventory",
  "audit",
  "create",
  "section",
  "mailbox",
  "assign",
  "access",
  "rename",
  "announce",
];
export async function digest(raw) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(raw),
  );
  return Array.from(new Uint8Array(bytes), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}
function reply(status, data) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
export async function bridge(request, env, approved = approval) {
  if (request.method !== "POST") return reply(405, { error: "POST required" });
  if (
    request.headers.get("content-type") !== "application/json" ||
    !(Number(request.headers.get("content-length") ?? Infinity) <= 32768)
  )
    return reply(400, { error: "invalid body" });
  const raw = await request.text();
  const hash = await digest(raw);
  if (![approved].flat().includes(hash))
    return reply(403, { error: "not approved" });
  let job, svc;
  try {
    job = JSON.parse(raw);
    check(
      /^[0-9a-f]{64}$/.test(job.nonce) &&
        Number.isSafeInteger(job.expires) &&
        Date.now() < job.expires &&
        job.expires <= Date.now() + 1800000,
    );
    check(
      actions.includes(job.action) &&
        job.args &&
        typeof job.args === "object" &&
        !Array.isArray(job.args),
    );
    svc = service(env, job.guild);
  } catch {
    return reply(403, { error: "expired or invalid job" });
  }
  let claimed = false;
  try {
    if (!env.DB) return reply(503, { error: "missing DB binding" });
    if (!env.DISCORD_TOKEN)
      return reply(503, { error: "missing DISCORD_TOKEN" });
    await env.DB.exec(
      "CREATE TABLE IF NOT EXISTS bridge_jobs(hash TEXT PRIMARY KEY,started TEXT DEFAULT CURRENT_TIMESTAMP,state TEXT)",
    );
    const lock = await env.DB.prepare(
      "INSERT OR IGNORE INTO bridge_jobs(hash,state) VALUES(?, 'running')",
    )
      .bind(hash)
      .run();
    if (!lock.meta.changes) return reply(409, { error: "already claimed" });
    claimed = true;
    const who = await fetch("https://discord.com/api/v10/users/@me", {
      headers: { Authorization: "Bot " + env.DISCORD_TOKEN },
    });
    if (!who.ok) throw Error("Discord HTTP " + who.status);
    check((await who.json()).id === env.APP, "wrong bot");
    const result = await svc.run(job.action, job.args);
    await env.DB.prepare("UPDATE bridge_jobs SET state='done' WHERE hash=?")
      .bind(hash)
      .run();
    return reply(200, { ok: true, result });
  } catch (err) {
    if (claimed)
      await env.DB.prepare("UPDATE bridge_jobs SET state='failed' WHERE hash=?")
        .bind(hash)
        .run()
        .catch(() => {});
    const message = err.message || "";
    return reply(502, {
      error:
        message.match(/^Discord HTTP \d{3}/)?.[0] ||
        (message === "wrong bot"
          ? "wrong bot"
          : message.includes("D1_")
            ? "database error"
            : "job failed"),
      claimed,
    });
  }
}

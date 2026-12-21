import { randomBytes, createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
const [mode, path, guild, action] = process.argv.slice(2);
if (mode === "prepare") {
  const args = JSON.parse(readFileSync(0, "utf8"));
  const body = JSON.stringify({
    nonce: randomBytes(32).toString("hex"),
    expires: Date.now() + 25 * 60000,
    guild,
    action,
    args,
  });
  writeFileSync(path, body, { mode: 0o600, flag: "wx" });
  console.log(
    'export const approval = "' +
      createHash("sha256").update(body).digest("hex") +
      '";',
  );
} else if (mode === "send") {
  const response = await fetch(
    "https://donnerfaust-helper.donnergardfollowers.workers.dev/bridge",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      redirect: "error",
      body: readFileSync(path),
    },
  );
  console.log(response.status, await response.text());
  if (!response.ok) process.exitCode = 1;
} else throw Error("prepare PATH GUILD ACTION < args.json | send PATH");

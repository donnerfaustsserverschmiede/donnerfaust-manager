export function check(ok, msg = "Zugriff verweigert") {
  if (!ok) throw Error(msg);
}
export const valid = (x) => typeof x === "string" && /^\d{17,20}$/.test(x);
const ready = new WeakSet();
async function ensureSchema(db) {
  if (ready.has(db)) return;
  await db.exec(`CREATE TABLE IF NOT EXISTS objects(g TEXT,k TEXT,id TEXT,extra TEXT,PRIMARY KEY(g,k));
CREATE TABLE IF NOT EXISTS audit(at TEXT DEFAULT CURRENT_TIMESTAMP,g TEXT,action TEXT,target TEXT);`);
  ready.add(db);
}
export function service(e, g) {
  check(
    valid(g) &&
      e.GUILDS.split(",")
        .map((x) => x.trim())
        .includes(g),
  );
  const sql = (s, ...a) => e.DB.prepare(s).bind(g, ...a);
  const get = (k) => sql("SELECT * FROM objects WHERE g=? AND k=?", k).first();
  let sectionCache;
  async function api(path, body, method = body ? "POST" : "GET", retries = 2) {
    if (sectionCache && method === "GET" && sectionCache.has(path))
      return sectionCache.get(path);
    check(e.DISCORD_TOKEN);
    const r = await fetch("https://discord.com/api/v10" + path, {
      method,
      headers: {
        Authorization: "Bot " + e.DISCORD_TOKEN,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (r.status === 429 && retries > 0) {
      const seconds = Number(
        r.headers.get("retry-after") ||
          (
            await r
              .clone()
              .json()
              .catch(() => ({}))
          ).retry_after,
      );
      if (seconds > 0 && seconds <= 8) {
        await new Promise((resolve) =>
          setTimeout(resolve, Math.ceil(seconds * 1000) + 300),
        );
        return api(path, body, method, retries - 1);
      }
    }
    check(
      r.ok,
      "Discord HTTP " +
        r.status +
        " – Rechte, Rollenrang oder Anfragelimit prüfen",
    );
    const value = r.status === 204 ? null : await r.json();
    if (sectionCache && method === "GET") sectionCache.set(path, value);
    if (sectionCache && method === "POST" && sectionCache.has(path))
      sectionCache.get(path).push(value);
    return value;
  }
  const guild = "/guilds/" + g;
  async function channel(id) {
    check(valid(id));
    const c = await api("/channels/" + id);
    check(c.guild_id === g);
    return c;
  }
  async function once(k, fn, extra = "") {
    const old = await get(k);
    if (old) {
      check(old.id, "Vorgang gesperrt. Vor Wiederholung Bestand prüfen.");
      return old.id;
    }
    check(
      (
        await sql(
          "INSERT OR IGNORE INTO objects VALUES(?,?,'',?)",
          k,
          extra,
        ).run()
      ).meta.changes,
      "Bereits in Arbeit",
    );
    const { id } = await fn();
    check(valid(id));
    await e.DB.batch([
      sql("UPDATE objects SET id=?2 WHERE g=?1 AND k=?3", id, k),
      sql("INSERT INTO audit(g,action,target) VALUES(?,?,?)", k, id),
    ]);
    return id;
  }
  async function create(
    kind,
    name,
    parent,
    role,
    key,
    member,
    readOnly = false,
  ) {
    check(
      typeof name === "string" &&
        name.trim() === name &&
        name.length > 0 &&
        name.length <= 90,
      "Name prüfen",
    );
    const isRole = kind === "role",
      type = { category: 4, text: 0, voice: 2 }[kind];
    check(isRole || Number.isInteger(type));
    const path = guild + (isRole ? "/roles" : "/channels");
    if (parent)
      check(type !== 4 && !isRole && (await channel(parent)).type === 4);
    if (role)
      check(
        !isRole &&
          role !== g &&
          valid(role) &&
          (await api(guild + "/roles")).some(
            (r) => r.id === role && !r.managed,
          ),
      );
    const k = key || JSON.stringify([kind, name, parent || "", role || ""]);
    const list = await api(path),
      old = await get(k);
    if (old?.id) {
      check(
        list.some((x) => x.id === old.id),
        "Objekt fehlt",
      );
      return old.id;
    }
    check(
      !list.some(
        (x) =>
          x.name.toLowerCase() === name.toLowerCase() &&
          (isRole || (x.parent_id || null) === (parent || null)),
      ),
      "Name belegt. Bestand bleibt unverändert.",
    );
    const body = isRole
      ? { name, permissions: "0" }
      : { name, type, parent_id: parent || null };
    if (key === "box" || readOnly)
      body.permission_overwrites = [
        { id: g, type: 0, allow: "66560", deny: "2048" },
        { id: e.APP, type: 1, allow: "68608" },
      ];
    if (role) {
      const allow = type === 2 ? "3146752" : "68608";
      body.permission_overwrites = [
        { id: g, type: 0, deny: "1024" },
        { id: role, type: 0, allow },
        { id: e.APP, type: 1, allow: "68608" },
      ];
      if (member)
        body.permission_overwrites.push({
          id: member,
          type: 1,
          allow: "68608",
        });
    }
    // Reclaim a stale section reservation only after a fresh name and parent check.
    if (sectionCache && old?.id === "" && !key && !isRole) {
      check(
        (
          await sql(
            "UPDATE objects SET extra=?2 WHERE g=?1 AND k=?3 AND id='' AND extra=''",
            String(Date.now()),
            k,
          ).run()
        ).meta.changes,
      );
      const made = await api(path, body);
      check(valid(made.id));
      await e.DB.batch([
        sql("UPDATE objects SET id=?2 WHERE g=?1 AND k=?3", made.id, k),
        sql("INSERT INTO audit(g,action,target) VALUES(?,?,?)", k, made.id),
      ]);
      return made.id;
    }
    return once(
      k,
      () => api(path, body, "POST"),
      sectionCache ? String(Date.now()) : "",
    );
  }
  const send = (id, content, label, custom_id) =>
    api("/channels/" + id + "/messages", {
      content,
      allowed_mentions: { parse: [] },
      components: label
        ? [{ type: 1, components: [{ type: 2, style: 1, label, custom_id }] }]
        : [],
    });
  async function run(action, a = {}) {
    await ensureSchema(e.DB);
    if (action === "inventory")
      return {
        channels: (await api(guild + "/channels")).map(
          ({ id, name, type, parent_id, permission_overwrites }) => ({
            id,
            name,
            type,
            parent_id,
            permission_overwrites,
          }),
        ),
        roles: (await api(guild + "/roles")).map(
          ({ id, name, permissions, position }) => ({
            id,
            name,
            permissions,
            position,
          }),
        ),
      };
    if (action === "section") {
      sectionCache = new Map();
      check(
        Array.isArray(a.channels) &&
          a.channels.length > 0 &&
          a.channels.length <= 5,
      );
      check(
        a.channels.every(
          (c) =>
            ["text", "voice"].includes(c.kind) &&
            typeof c.name === "string" &&
            c.name.trim().length,
        ),
      );
      check(
        a.access === "public" ||
          (a.access === "private" &&
            typeof a.roleName === "string" &&
            a.roleName.trim()),
      );
      const role =
        a.access === "private" ? await create("role", a.roleName) : null;
      const category = await create("category", a.name, null, role);
      const channels = [];
      for (const c of a.channels)
        channels.push(
          await create(
            c.kind,
            c.name,
            category,
            role,
            undefined,
            undefined,
            !role && c.kind === "text" && c.readOnly === true,
          ),
        );
      return { category, role, channels };
    }
    if (action === "create") return create(a.kind, a.name, a.parent, a.role);
    if (action === "announce") {
      check(
        (await channel(a.channel)).type === 0 &&
          typeof a.text === "string" &&
          a.text.length <= 2000,
      );
      return once("post:" + a.request, () => send(a.channel, a.text));
    }
    if (action === "mailbox") {
      const team = await create("role", "DF Briefkastenteam");
      await create("category", "DF Poststelle", null, team, "staff");
      const parent = a.reception
        ? (await get(JSON.stringify(["category", a.reception, "", ""])))?.id
        : null;
      if (a.reception) check(valid(parent));
      const box = await create("text", "df-briefkasten", parent, null, "box");
      const panel = await once("panel", () =>
        send(
          box,
          "Öffne hier dein privates Ticket. Bitte schreibe dein Anliegen erst im Ticket.",
          "Brief einwerfen",
          "df_open",
        ),
      );
      return { team, box, panel };
    }
    if (action === "rename" || action === "access") {
      const id = a.channel;
      check(valid(id));
      const row = await sql(
        "SELECT * FROM objects WHERE g=? AND id=?",
        id,
      ).first();
      check(row && /^\[\"(text|voice|category)\"/.test(row.k));
      const c = await channel(id);
      if (action === "rename") {
        check(
          typeof a.name === "string" && a.name.trim() && a.name.length <= 90,
        );
        await api("/channels/" + id, { name: a.name }, "PATCH");
      } else {
        check(
          valid(a.role) &&
            a.role !== g &&
            (await api(guild + "/roles")).some(
              (r) => r.id === a.role && !r.managed,
            ),
        );
        check(!(c.permission_overwrites || []).some((p) => p.id === a.role));
        await api(
          "/channels/" + id + "/permissions/" + a.role,
          { type: 0, allow: c.type === 2 ? "3146752" : "68608", deny: "0" },
          "PUT",
        );
      }
      await sql(
        "INSERT INTO audit(g,action,target) VALUES(?,?,?)",
        action,
        id,
      ).run();
      return id;
    }
    if (action === "assign") {
      check(valid(a.user) && valid(a.role));
      const managed = await sql(
        "SELECT * FROM objects WHERE g=? AND id=? AND k LIKE '[\"role\",%' ",
        a.role,
      ).first();
      check(
        managed &&
          (await api(guild + "/roles")).some(
            (r) => r.id === a.role && r.permissions === "0",
          ),
      );
      await api(guild + "/members/" + a.user + "/roles/" + a.role, null, "PUT");
      await sql(
        "INSERT INTO audit(g,action,target) VALUES(?,'assign',?)",
        a.user + "/" + a.role,
      ).run();
      return "Rolle vergeben";
    }
    if (action === "audit")
      return (
        await sql(
          "SELECT * FROM audit WHERE g=? ORDER BY rowid DESC LIMIT 50",
        ).all()
      ).results;
    throw Error("Unbekannte Aktion");
  }
  async function ticket(i) {
    await ensureSchema(e.DB);
    const user = i.member.user.id,
      team = (await get(JSON.stringify(["role", "DF Briefkastenteam", "", ""])))
        ?.id;
    check(valid(user) && valid(team) && valid(i.id));
    if (i.data.custom_id === "df_open") {
      check(
        i.channel_id === (await get("box"))?.id &&
          i.message.id === (await get("panel"))?.id,
      );
      const lock = "open:" + user;
      const prior = await get(lock);
      if (prior) {
        const previous = await get("ticket:" + prior.id);
        check(previous?.id);
        if (!(await get("closed:" + previous.id))?.id)
          return "Dein Ticket <#" + previous.id + ">";
        check(
          (
            await sql(
              "UPDATE objects SET id=?2 WHERE g=?1 AND k=?3 AND id=?4",
              i.id,
              lock,
              prior.id,
            ).run()
          ).meta.changes,
        );
      } else {
        check(
          (
            await sql(
              "INSERT OR IGNORE INTO objects(g,k,id) VALUES(?,?,?)",
              lock,
              i.id,
            ).run()
          ).meta.changes,
        );
      }
      const id = await create(
        "text",
        "brief-" + i.id,
        (await get("staff")).id,
        team,
        "ticket:" + i.id,
        user,
      );
      await once("closebutton:" + id, () =>
        send(
          id,
          "Hier kannst du dein Anliegen schildern. Das Team kann das Ticket abschließen.",
          "Abschließen",
          "df_close:" + i.id,
        ),
      );
      return "Dein Ticket <#" + id + ">";
    }
    const num = i.data.custom_id.split(":")[1],
      id = i.channel_id;
    check(
      valid(num) &&
        i.data.custom_id === "df_close:" + num &&
        i.member.roles.includes(team) &&
        (await get("ticket:" + num))?.id === id,
    );
    const c = await channel(id);
    check(
      c.permission_overwrites.every(
        (p) => [g, e.APP, team].includes(p.id) || p.type === 1,
      ),
    );
    await once("closed:" + id, () =>
      api(
        "/channels/" + id,
        {
          name: "archiv-" + num,
          permission_overwrites: c.permission_overwrites.map((p) =>
            p.id === e.APP
              ? p
              : {
                  ...p,
                  allow: String(BigInt(p.allow || 0) & ~2048n),
                  deny: String(BigInt(p.deny || 0) | 2048n),
                },
          ),
        },
        "PATCH",
      ),
    );
    return "Ticket archiviert. Der Verlauf bleibt erhalten.";
  }
  return { run, ticket };
}

#!/usr/bin/env node
import { createHash, randomUUID } from "node:crypto";
import { existsSync, linkSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const digest = (value) => createHash("sha256").update(value).digest("hex");
const json = (path) => JSON.parse(readFileSync(path, "utf8"));
const save = (path, value) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, JSON.stringify(value, null, 2) + "\n"); };

export function sessionEntry(text, session) {
  const lines = text.replace(/\r/g, "").split("\n");
  // Collapsed hub blocks moved verbatim into an entry carry their own `## ` headings, so only the next
  // heading of this session series ends the entry.
  const prefix = /^(.+?) \d+(?: \[[^\]]+\])?$/.exec(session || "")?.[1];
  const series = prefix && new RegExp("^## " + prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\d+(?: \\[[^\\]]+\\])?(?: —|:|$)");
  let fence = null, start = -1, end = lines.length;
  for (let i = 0; i < lines.length; i++) {
    const marker = /^\s*(`{3,}|~{3,})(.*)$/.exec(lines[i]);
    if (marker) {
      if (!fence) fence = marker[1];
      else if (marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = null;
      continue;
    }
    if (fence || !lines[i].startsWith("## ")) continue;
    if (start >= 0) { if (!series || series.test(lines[i])) { end = i; break; } continue; }
    if (lines[i] === "## " + session || lines[i].startsWith("## " + session + " —") ||
        lines[i].startsWith("## " + session + ":")) start = i;
  }
  if (start < 0) throw new Error("named session entry unavailable");
  return lines.slice(start, end).join("\n").trim() + "\n";
}

export function validateConfig(config) {
  if (config?.schema !== "bosun-progress/v1" || config.enabled !== true ||
      typeof config.authorization !== "string" || !config.authorization.trim()) throw new Error("publication declaration unavailable");
  if (config.transport === "github") {
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]*\/[A-Za-z0-9][A-Za-z0-9_.-]*$/.test(config.repository || "") ||
        // A fixed prefix makes "never pushes a working branch" a property of the code, not of the config.
        !/^bosun-progress(?:\/[A-Za-z0-9_-]+)*$/.test(config.branch || "") ||
        !/^[A-Za-z0-9_-]+(?:\/[A-Za-z0-9_-]+)*$/.test(config.baseBranch || "") ||
        [config.baseBranch, "main", "master"].includes(config.branch)) throw new Error("progress destination invalid");
  } else if (config.transport === "endpoint") {
    const url = new URL(config.endpoint);
    if (url.protocol !== "https:" || url.username || url.password || url.hash || url.search ||
        (config.tokenEnv && !/^[A-Z][A-Z0-9_]*$/.test(config.tokenEnv))) throw new Error("append endpoint invalid");
  } else throw new Error("publication transport unsupported");
  return config;
}

export function ghApi(method, path, body) {
  const args = ["api", "--hostname", "github.com", "--method", method, path];
  if (body) args.push("--input", "-");
  const result = spawnSync("gh", args, { encoding: "utf8", input: body ? JSON.stringify(body) : undefined, timeout: 15000 });
  if (result.error || result.status !== 0) {
    const error = new Error("GitHub request unavailable or refused");
    error.status = Number(/HTTP (\d+)/.exec(result.stderr || "")?.[1]) || 0;
    throw error;
  }
  return JSON.parse(result.stdout);
}

async function github(config, event, api) {
  const prefix = "repos/" + config.repository;
  const refPath = prefix + "/git/ref/heads/" + config.branch;
  try { await api("GET", refPath); }
  catch (error) {
    if (error.status !== 404) throw error;
    const base = await api("GET", prefix + "/git/ref/heads/" + config.baseBranch);
    try { await api("POST", prefix + "/git/refs", { ref: "refs/heads/" + config.branch, sha: base.object.sha }); }
    catch (race) {
      if (![409, 422].includes(race.status)) throw race;
      await api("GET", refPath);
    }
  }
  const path = "SESSION_PROGRESS/" + event.id + "/" + event.hash + ".md";
  const contentPath = prefix + "/contents/" + path;
  const encoded = Buffer.from(event.content).toString("base64");
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const existing = await api("GET", contentPath + "?ref=" + encodeURIComponent(config.branch));
      const remote = existing.type === "file" && existing.encoding === "base64"
        ? Buffer.from(existing.content.replace(/\s/g, ""), "base64").toString("utf8") : null;
      if (remote === event.content) return { state: "published", url: existing.html_url, path, duplicate: true };
      // The path is the body's hash. A same-publisher header carrying another `written` stamp over the
      // identical body is this update already published by an earlier run, not a conflict.
      const header = /^<!-- BOSUN-PROGRESS v1 \| id=([a-f0-9-]{36}) \| hash=([a-f0-9]{64}) \| written=[^ ]+ -->\n\n/.exec(remote || "");
      if (header && header[1] === event.id && header[2] === event.hash && digest(remote.slice(header[0].length)) === event.hash)
        return { state: "published", url: existing.html_url, path, duplicate: true, variant: "written-stamp" };
      throw Object.assign(new Error("immutable progress path contains different content"), { conflict: true });
    } catch (error) {
      if (error.status !== 404) throw error;
    }
    try {
      const result = await api("PUT", contentPath, {
        branch: config.branch, message: "Bosun progress: " + event.session,
        content: encoded,
      });
      return { state: "published", url: result.content.html_url, commit: result.commit.sha, path };
    } catch (error) {
      if (error.status !== 409 || attempt === 2) throw error;
    }
  }
}

async function endpoint(config, event, send) {
  const headers = { "content-type": "application/json", "idempotency-key": event.id + "/" + event.hash };
  if (config.tokenEnv) {
    const token = process.env[config.tokenEnv];
    if (!token) throw new Error("append credential unavailable");
    headers.authorization = "Bearer " + token;
  }
  const response = await send(config.endpoint, {
    method: "POST", headers, body: JSON.stringify(event), redirect: "error", signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw Object.assign(new Error("append request unavailable or refused"), { status: response.status });
  const receipt = await response.json();
  if (receipt.id !== event.id || receipt.hash !== event.hash) throw new Error("append receipt does not identify this update");
  return { state: "published", url: receipt.url || config.endpoint };
}

export async function publishProgress(root, session, options = {}) {
  const configPath = join(root, "BOSUN_PROGRESS.json");
  if (!existsSync(configPath)) return { state: "disabled", detail: "no publication destination configured" };
  let config;
  try {
    config = json(configPath);
    if (config.enabled !== true) return { state: "disabled" };
    validateConfig(config);
  } catch {
    return { state: "pending", reason: "configuration-invalid",
      detail: "publication configuration unavailable or invalid; local work continues" };
  }
  // A head's own input mistake must be distinguishable from an outage, and must not mint an identity.
  let body;
  try {
    if (!session || /[\r\n]/.test(session)) throw new Error("explicit session required");
    const source = options.source || "SESSION_LOG.md";
    if (source !== "SESSION_LOG.md" && !/^SESSION_LOG\.d\/\d+-[A-Za-z0-9_-]+\.md$/.test(source)) throw new Error("log source outside supported paths");
    body = sessionEntry(readFileSync(join(root, source), "utf8"), session);
  } catch {
    return { state: "pending", reason: "session-entry-unavailable",
      detail: "pass --session=\"<Project> N\" (with \" [lane]\" for a lane entry) naming an existing log entry; local work continues" };
  }
  const runtime = join(root, ".bosun", "progress");
  // The queue holds log text and the publisher identity; committed, it would leak one clone's identity
  // to every clone. Read-only check; outside a repository (status 128) there is nothing to commit it into.
  if (spawnSync("git", ["check-ignore", "-q", "--", ".bosun/progress/queue"], { cwd: root, timeout: 5000 }).status === 1)
    return { state: "pending", reason: "queue-not-ignored",
      detail: "add `.bosun/progress/` to .gitignore before publishing; nothing was queued; local work continues" };
  let actor, folder, event, target;
  try {
    const actorPath = join(runtime, "actors", digest(session) + ".json");
    if (existsSync(actorPath)) actor = json(actorPath);
    else {
      actor = { id: randomUUID(), session };
      mkdirSync(dirname(actorPath), { recursive: true });
      try { writeFileSync(actorPath, JSON.stringify(actor) + "\n", { flag: "wx" }); }
      catch (error) { if (error.code !== "EEXIST") throw error; actor = json(actorPath); }
    }
    if (actor.session !== session || !/^[a-f0-9-]{36}$/.test(actor.id)) throw new Error("local actor record invalid");
    const hash = digest(body);
    const destination = digest(JSON.stringify(config.transport === "github"
      ? [config.transport, config.repository, config.branch] : [config.transport, config.endpoint]));
    folder = join(runtime, "queue", actor.id, destination);
    target = join(folder, hash + ".json");
    if (existsSync(target)) event = json(target);
    else {
      const written = new Date().toISOString();
      event = { schema: "bosun-progress-event/v1", id: actor.id, session, hash, written, destination,
        content: "<!-- BOSUN-PROGRESS v1 | id=" + actor.id + " | hash=" + hash + " | written=" + written + " -->\n\n" + body };
      // Exclusive create: a concurrent run must adopt the first payload, or its `written` stamp would
      // make the queued bytes differ from what the first run already published.
      mkdirSync(folder, { recursive: true });
      const staged = target + "." + process.pid + "." + randomUUID() + ".tmp";
      writeFileSync(staged, JSON.stringify(event, null, 2) + "\n", { flag: "wx" });
      try { linkSync(staged, target); }
      catch (error) { if (error.code !== "EEXIST") throw error; event = json(target); }
      finally { unlinkSync(staged); }
    }
    if (options.prepare) return { state: "queued", id: actor.id, hash, file: target };
    // Replay this actor only; a contributor cannot become a publisher for another actor's queue.
    const events = readdirSync(folder).filter(name => name.endsWith(".json") && !name.endsWith(".receipt.json"))
      .map(name => ({ file: join(folder, name), event: json(join(folder, name)) }))
      .sort((a, b) => a.event.written.localeCompare(b.event.written));
    let result, currentResult, conflicts = 0;
    for (const item of events) {
      const queued = item.event;
      const header = "<!-- BOSUN-PROGRESS v1 | id=" + actor.id + " | hash=" + queued.hash + " | written=" + queued.written + " -->\n\n";
      if (queued.schema !== "bosun-progress-event/v1" || queued.id !== actor.id || queued.session !== session || queued.destination !== destination ||
          !/^[a-f0-9]{64}$/.test(queued.hash) || !/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(queued.written) ||
          item.file !== join(folder, queued.hash + ".json") || typeof queued.content !== "string" ||
          !queued.content.startsWith(header) || digest(queued.content.slice(header.length)) !== queued.hash ||
          sessionEntry(queued.content.slice(header.length), session) !== queued.content.slice(header.length))
        throw new Error("queued update identity or content invalid");
      const receiptPath = item.file.replace(/\.json$/, ".receipt.json");
      if (existsSync(receiptPath) && json(receiptPath).destination === destination) {
        result = json(receiptPath).result;
        if (result?.state === "conflict") conflicts++;
        if (queued.hash === hash) currentResult = result;
        continue;
      }
      try {
        result = config.transport === "github"
          ? await github(config, item.event, options.api || ghApi)
          : await endpoint(config, item.event, options.send || fetch);
      } catch (error) {
        // A permanent conflict on an older update is recorded and counted, never retried forever: it
        // must not hold every later checkpoint of this session pending. The current update still fails.
        if (!error.conflict || queued.hash === hash) throw error;
        result = { state: "conflict", detail: error.message };
        conflicts++;
      }
      save(receiptPath, { destination, result, observed: new Date().toISOString() });
      if (queued.hash === hash) currentResult = result;
    }
    return { ...currentResult, id: actor.id, hash, ...(conflicts ? { conflicts } : {}) };
  } catch (error) {
    return { state: "pending", id: actor?.id, hash: event?.hash,
      reason: error.reason || ([401, 403].includes(error.status) ? "access-refused" :
        ["EACCES", "EPERM"].includes(error.code) ? "local-access-refused" : error.conflict ? "conflict" : "unavailable-or-conflicting"),
      status: error.status || undefined,
      detail: "session log remains local; cloud publication pending (unavailable, conflicting or refused); local work continues" };
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), option = name => args.find(x => x.startsWith(name + "="))?.slice(name.length + 1);
  const result = await publishProgress(process.cwd(), option("--session"), { source: option("--source"), prepare: args.includes("--prepare") });
  process.stdout.write(JSON.stringify(result) + "\n");
}

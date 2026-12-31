// What a second review before going online found, each kept as a test.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { start, device, fakeClaude, pause } from "./help.js";
import { openDb } from "../src/db.js";
import { restore } from "../src/restore.js";

const PW = "correct horse battery";
const folder = (t) => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-door-"));
  t.after(() => fs.rmSync(d, { recursive: true, force: true }));
  return d;
};

test("how long a refused sign-in takes does not tell who has an account with Google", async (t) => {
  const s = await start(t);
  s.db.q("INSERT INTO users (id, email, pw, created, google, google_email) VALUES ('g', 'ana@example.com', '', 1, '1', 'ana@example.com')").run();
  let [nobody, ana] = [Infinity, Infinity];
  const time = async (email) => {
    const at = performance.now();
    assert.equal((await device(s.base).post("login", { email, password: PW })).status, 401);
    return performance.now() - at;
  };
  // In turns, so that a busy computer slows both alike.
  for (let i = 0; i < 8; i++) {
    nobody = Math.min(nobody, await time("nobody@example.com"));
    ana = Math.min(ana, await time("ana@example.com"));
  }
  assert.ok(ana > nobody / 2, `${ana.toFixed(1)} ms for an account with Google, ${nobody.toFixed(1)} ms for nobody`);
});

test("a long question in another script, left before the answer starts, counts for what it can cost", async (t) => {
  const c = await fakeClaude(t, (_, res) => res.writeHead(200, { "content-type": "text/event-stream" }).write(": nothing yet\n\n"));
  const s = await start(t, { claude: c.client });
  const a = device(s.base);
  await a.join("a@example.com");
  const used = () => s.db.q("SELECT tokens FROM usage").get()?.tokens || 0;
  const stop = new AbortController();
  const asked = a.raw("POST", "tutor", { messages: [{ role: "user", content: "牌".repeat(30000) }] }, { signal: stop.signal }).catch(() => {});
  for (let i = 0; i < 500 && !c.seen.length; i++) await pause(20);
  assert.equal(c.seen.length, 1);
  const held = used();
  stop.abort();
  await asked;
  for (let i = 0; i < 500 && used() === held; i++) await pause(20);
  assert.ok(used() < held, "the part for the answer is given back");
  assert.ok(used() >= 30000, `${used()} counted for 30,000 characters of at least a token each`);
});

test("sign-ups at the same moment cannot pass the number of accounts", async (t) => {
  const s = await start(t, { env: { MAX_ACCOUNTS: "1" } });
  const all = await Promise.all(["a", "b", "c"].map((x) => device(s.base).post("signup", { email: x + "@example.com", password: PW })));
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 403, 403]);
  assert.equal(s.db.q("SELECT count(*) AS n FROM users").get().n, 1);
});

test("putting an old copy back does not bring back sign-ins that were ended since", async (t) => {
  const s = await start(t);
  const lost = device(s.base);
  await lost.join("a@example.com");
  const dir = folder(t);
  const made = spawnSync(process.execPath, [new URL("../src/backup.js", import.meta.url).pathname, path.join(dir, "restore.db")], { env: { PATH: process.env.PATH, DATA_DIR: s.dir }, encoding: "utf8" });
  assert.equal(made.status, 0, made.stderr);
  const home = device(s.base);
  await home.post("login", { email: "a@example.com", password: PW });
  assert.equal((await home.post("logout-others", {})).status, 200);
  assert.equal((await lost.get("me")).user, null);
  assert.match(restore(dir), /^Restored: 1 account\./);
  const again = await start(t, { change: (c) => (c.dbFile = path.join(dir, "pokey.db")) });
  assert.equal((await device(again.base, { cookie: lost.cookie }).get("me")).user, null, "the lost phone is signed in again");
  assert.equal((await device(again.base).post("login", { email: "a@example.com", password: PW })).status, 200);
});

test("a copy that cannot be made leaves no half of one on the disk", (t) => {
  const dir = folder(t);
  openDb(path.join(dir, "pokey.db")).close();
  const f = path.join(dir, "pokey.db");
  const bytes = fs.readFileSync(f);
  bytes.fill(255, 4096); // damaged behind the first page
  fs.writeFileSync(f, bytes);
  const r = spawnSync(process.execPath, [new URL("../src/backup.js", import.meta.url).pathname], { env: { PATH: process.env.PATH, DATA_DIR: dir }, encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.equal(fs.existsSync(path.join(dir, "backup.db")), false);
});

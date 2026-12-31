// The locked door, Google sign-in, offline use and the owner's page in real browsers, with a pretend Google.
//   NODE_PATH=<folder with playwright>/node_modules node server/test/door.mjs [folder for screenshots] [chromium|webkit]
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { readConfig } from "../src/config.js";
import { createApp } from "../src/app.js";
import { fakeGoogle } from "./google.js";

const playwright = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const kind = process.argv[3] || "chromium";
if (shots) fs.mkdirSync(shots, { recursive: true });
const top = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-door-"));
const port = await new Promise((r) => { const s = net.createServer().listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => r(p)); }); });
const url = `http://localhost:${port}/`;
const g = await fakeGoogle();
let app;
async function up() {
  const cfg = readConfig({ DATA_DIR: top, TUTOR: "off", REQUIRE_ACCOUNT: "1", OWNER_EMAILS: "owner@example.com", INVITE_CODE: "river-rat" });
  Object.assign(cfg.limits, { authPerIp: [1000, 60e3], signupPerIp: [100, 60e3] });
  g.into(cfg, url.slice(0, -1));
  app = await createApp(cfg, { claude: null });
  await new Promise((r) => app.server.listen(port, "127.0.0.1", r));
}
const down = () => (app.server.closeAllConnections(), app.close());
await up();
const browser = await playwright[kind].launch();
const problems = [];
const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 };
const DESK = { viewport: { width: 1280, height: 800 } };

async function device(size = PHONE) {
  const ctx = await browser.newContext(size);
  const page = await ctx.newPage();
  // The solver starts before anything else and is turned away at the door. That is expected, and it starts afresh once somebody is in.
  page.on("pageerror", (e) => !/^The (solver|charts) could not be fetched/.test(e.message) && problems.push(kind + " page error: " + e.message));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|401|403|The (solver|charts) could not be fetched/.test(m.text()) && problems.push(kind + " console: " + m.text()));
  await page.goto(url);
  const d = {
    ctx, page,
    shot: async (n, full) => shots && (await page.waitForTimeout(350), await page.screenshot({ path: path.join(shots, `${kind}-${n}.png`), fullPage: !!full })),
    run: (f, arg) => page.evaluate(`(async () => (${f})(await import("${url}js/store.js"), ${JSON.stringify(arg)}))()`),
    in: () => page.locator("#rail").waitFor({ state: "attached" }),
    synced: async () => {
      for (let i = 0; i < 100; i++) {
        if (await d.run((s) => s.status.state === "synced" && !s.status.pending).catch(() => false)) return;
        await page.waitForTimeout(100);
      }
      throw new Error("not synced: " + JSON.stringify(await d.run((s) => ({ ...s.status }))));
    },
    wide: async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "wider than the screen"),
  };
  return d;
}
const as = (sub, email, name) => (g.person = { sub, email, email_verified: true, name });
const step = async (name, f) => {
  await f();
  console.log(`ok  ${kind}: ${name}`);
};
const EVIL = "<script>window.pwned=1</script><img src=x onerror='window.pwned=2'>";
const hand = (i) => ({ t: Date.now() - i * 60000, k: "pf|f f f", d: "btn-rfi", s: 0, c: [38, 33], b: [], p: "BTN", a: i % 3 ? 1 : 0, acts: ["f", "r2.5"], f: [0, 100], e: null, g: i % 3 ? "best" : "blunder", l: null, pot: 1.5, n: "BTN first in" });

try {
  const a = await device();
  await step("only the door, for somebody without an account", async () => {
    await a.page.getByRole("heading", { name: "Sign in to play" }).waitFor();
    assert.equal(await a.page.locator("#rail").count(), 0);
    await a.wide();
    await a.shot("1-door-phone", true);
    for (const x of ["practice", "study", "friends", "tutor"]) {
      await a.page.evaluate((h) => (location.hash = h), x);
      await a.page.waitForTimeout(80);
      assert.equal(await a.page.locator("#rail, .screen").count(), 0);
    }
    const d = await device(DESK);
    await d.page.getByRole("button", { name: "Continue with Google" }).waitFor();
    await d.shot("1-door-desk");
    await d.page.getByRole("button", { name: "Create account" }).first().click();
    await d.wide();
    await d.shot("2-create-desk", true);
    await d.ctx.close();
  });

  await step("a sign-in screen that does not arrive says so, and opens on the next try", async () => {
    const ctx = await browser.newContext({ ...PHONE, serviceWorkers: "block" });
    const page = await ctx.newPage();
    await page.route("**/js/gate.js*", (r) => r.abort());
    await page.goto(url);
    await page.getByRole("heading", { name: "The sign-in screen could not open" }).waitFor();
    await page.unroute("**/js/gate.js*");
    await page.getByRole("button", { name: "Try again" }).click();
    await page.getByRole("heading", { name: "Sign in to play" }).waitFor();
    await ctx.close();
  });

  await step("Google, the notice, a wrong code, in", async () => {
    await a.run((s, h) => s.put("sessions", "before", { start: 1, drill: "btn-rfi", mode: "drill", hands: [h] }), hand(1));
    await a.page.reload();
    await a.page.getByText("Add what is on this device (1 hand)").waitFor();
    as("1", "ana@example.com", "Ana");
    await a.page.getByRole("button", { name: "Continue with Google" }).click();
    await a.page.getByRole("heading", { name: "Who can see what you do here" }).waitFor();
    assert.equal(new URL(a.page.url()).search, "");
    await a.wide();
    await a.shot("3-notice-phone", true);
    await a.page.getByLabel(/Invite code/).fill("nope");
    await a.page.getByRole("button", { name: "Create my account" }).click();
    assert.equal(app.db.q("SELECT count(*) n FROM users").get().n, 0, "the browser asks for the tick first");
    await a.page.getByLabel(/I understand/).check();
    await a.page.getByRole("button", { name: "Create my account" }).click();
    await a.page.getByText("That invite code is not right.").waitFor();
    await a.page.getByLabel(/Invite code/).fill("river-rat");
    await a.page.getByRole("button", { name: "Create my account" }).click();
    await a.in();
    await a.synced();
    assert.equal(await a.run((s) => !!s.get("sessions", "before")), true, "hands from before went along");
    assert.equal(await a.page.locator('#rail a[href="#friends"]').isVisible(), false);
  });

  await step("the solver works right after signing in, and the notice stays in the settings", async () => {
    assert.equal(await a.page.evaluate(async () => (await import("./js/engine.js")).engine().ready.then(() => true)), true);
    await a.page.evaluate(() => { location.hash = "more"; });
    await a.page.getByRole("button", { name: /Account and data/ }).click();
    await a.page.getByRole("heading", { name: "Who can see what you do here" }).waitFor();
    await a.page.getByText(/You agreed to this on/).waitFor();
    assert.equal(await a.page.getByRole("button", { name: "Change password" }).count(), 0);
    await a.wide();
    await a.shot("4-account-phone", true);
  });

  await step("practice and chats go up", async () => {
    await a.run((s, x) => {
      s.put("sessions", "many", { start: 1, drill: "btn-rfi", mode: "drill", hands: x.hands });
      s.put("chats", "evil", { title: x.evil, facts: [], turns: [{ role: "user", text: x.evil + "\nShould I fold J10?" }, { role: "assistant", text: "No. On the button it is a clear raise." }] });
      s.put("meta", "study", { kind: "study", recent: [{ base: "x", name: "BTN vs BB, raised pot", sub: "Flop K\u2660 7\u2666 2\u2663", opts: {}, t: Date.now() }] });
    }, { evil: EVIL, hands: Array.from({ length: 45 }, (_, i) => hand(i)).reverse() });
    await a.synced();
  });

  if (kind === "chromium") await step("opens and works without a connection once somebody has been in", async () => {
    await a.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 60000 });
    await a.page.reload();
    await a.in();
    await a.page.waitForFunction(async () => {
      const l = await caches.open("pokey-lists");
      return (await l.match(new URL("newest", location.origin).href)) && !(await l.match(new URL("missing", location.origin).href));
    }, null, { timeout: 60000 });
    await down();
    await a.page.goto(url);
    await a.in();
    assert.deepEqual(await a.run(async (s) => {
      while (s.status.state === "starting") await new Promise((r) => setTimeout(r, 50));
      return [s.status.state, s.gate(), s.all("sessions").length];
    }), ["offline", "", 2]);
    assert.equal(await a.page.evaluate(async () => (await import("./js/engine.js")).engine().ready.then(() => true)), true);
    await a.shot("5-offline-phone");
    await up();
    await a.run((s) => s.syncNow());
    await a.synced();
  });
  else await step("a lost connection does not lock anybody out", async () => {
    await down();
    await a.run((s) => s.syncNow());
    await a.page.waitForTimeout(300);
    assert.deepEqual(await a.run((s) => [s.status.state, s.gate()]), ["offline", ""]);
    await up();
    await a.run((s) => s.syncNow());
    await a.synced();
  });

  const boss = await device(DESK);
  await step("the owner's page", async () => {
    as("9", "owner@example.com", "Owner");
    await boss.page.getByRole("button", { name: "Continue with Google" }).click();
    await boss.page.getByLabel(/I understand/).check();
    assert.equal(await boss.page.getByLabel(/Invite code/).count(), 0, "the owner needs no code");
    await boss.page.getByRole("button", { name: "Create my account" }).click();
    await boss.in();
    await boss.page.locator('#rail a[href="#friends"]').click();
    await boss.page.getByRole("button", { name: "Ana" }).waitFor();
    await boss.wide();
    await boss.shot("6-friends-desk", true);
    await boss.page.getByRole("button", { name: "Ana" }).click();
    await boss.page.getByText("Chose raise to 2.5").first().waitFor();
    assert.equal(await boss.page.locator(".fr-hand").count(), 30);
    await boss.shot("7-hands-desk");
    await boss.page.getByRole("button", { name: "Show more" }).click();
    await boss.page.waitForFunction(() => document.querySelectorAll(".fr-hand").length === 46);
    await boss.page.getByLabel("Only mistakes").check();
    await boss.page.waitForFunction(() => document.querySelectorAll(".fr-hand").length === 15);
    await boss.page.getByRole("button", { name: "Leaks", exact: true }).click();
    await boss.page.getByText(/graded hands, in the same way/).waitFor();
    await boss.page.getByRole("button", { name: "Studied", exact: true }).click();
    await boss.page.getByText("BTN vs BB, raised pot").waitFor();
    await boss.shot("8-studied-desk");
  });

  await step("a script in a chat stays text", async () => {
    await boss.page.getByRole("button", { name: "Chats", exact: true }).click();
    await boss.page.getByRole("button", { name: /script/ }).click();
    await boss.page.getByText("On the button it is a clear raise.").waitFor();
    assert.match(await boss.page.locator(".fr-turn.user").textContent(), /<script>window\.pwned=1<\/script><img/);
    assert.deepEqual(await boss.page.evaluate(() => [window.pwned, document.querySelectorAll("#main script, #main img").length]), [undefined, 0]);
    await boss.page.setViewportSize(PHONE.viewport);
    await boss.wide();
    await boss.shot("9-chat-phone");
    await boss.page.goBack();
    await boss.page.getByText("Tutor limit and access").click();
    await boss.wide();
    await boss.shot("10-person-phone", true);
    await boss.page.goBack();
    await boss.page.getByText("Limits", { exact: true }).click();
    await boss.wide();
    await boss.shot("11-friends-phone", true);
  });

  let saved = "";
  await step("on claude.ai the history can be saved as a file where the page may do that", async () => {
    const ctx = await browser.newContext(PHONE);
    const page = await ctx.newPage();
    await page.addInitScript(() => (window.claude = { use: async (x) => (x === "downloads" ? { save: async (v) => void (window.saved = v) } : null) }));
    await page.goto(url);
    await page.locator("#rail").waitFor({ state: "attached" });
    await page.evaluate(async (hands) => {
      const s = await import("./js/store.js");
      for (let i = 0; i < 20; i++) s.put("sessions", "old" + i, { start: 1, drill: "btn-rfi", mode: "drill", hands });
      (await import("./js/app.js")).go("more", { page: "account" });
    }, [hand(1), hand(2)]);
    await page.getByRole("button", { name: "Save my data as a file" }).click();
    saved = await page.evaluate(() => window.saved.data);
    await ctx.close();
  });
  await step("and brought here, from the file or as text", async () => {
    await a.page.evaluate(async () => (await import("./js/app.js")).go("more", { page: "account" }));
    await a.page.getByText("Bring your history here").click();
    await a.page.getByLabel("The copied text").fill(saved.slice(0, 500));
    await a.page.getByRole("button", { name: "Add the pasted text" }).click();
    await a.page.getByText(/not a whole copy/).waitFor();
    await a.page.getByLabel("A file with your data").setInputFiles({ name: "pokey-my-data.json", mimeType: "application/json", buffer: Buffer.from(saved) });
    await a.page.getByText(/Added: 40 practice answers/).waitFor();
    await a.wide();
    await a.shot("11b-bring-phone", true);
    assert.equal(app.db.q("SELECT count(*) n FROM docs WHERE id LIKE 'old%'").get().n, 20);
    await a.page.getByLabel("The copied text").fill(saved);
    await a.page.getByRole("button", { name: "Add the pasted text" }).click();
    await a.page.getByText(/is here already/).waitFor();
    await a.page.getByRole("button", { name: "Sign out my other devices" }).click();
    await a.page.getByText("Your other devices are signed out").waitFor();
    assert.equal(await a.run((s) => s.syncNow()), 0, "this one stays in");
  });

  await step("switched off, and on again", async () => {
    await boss.page.getByRole("button", { name: "Ana" }).click();
    await boss.page.getByText("Tutor limit and access").click();
    await boss.page.getByRole("button", { name: "Switch access off" }).click();
    await boss.page.getByRole("button", { name: "Tap again to switch off" }).click();
    await boss.page.getByText("access is off", { exact: false }).first().waitFor();
    await a.run((s) => s.syncNow());
    await a.page.getByRole("heading", { name: "Your access has been switched off" }).waitFor();
    await a.wide();
    await a.shot("12-off-phone");
    await boss.page.getByText("Tutor limit and access").click();
    await boss.page.getByRole("button", { name: "Switch access on" }).click();
    await boss.page.getByText(/active/).first().waitFor();
    await a.page.reload();
    await a.in();
  });

  await step("an account from before is asked first, and joined with Google by its password", async () => {
    const d = await device();
    await d.page.getByRole("button", { name: "Create account" }).first().click();
    await d.page.getByLabel("Email").fill("ben@example.com");
    await d.page.getByLabel("Password", { exact: true }).fill("correct horse battery");
    await d.page.getByLabel("Invite code").fill("river-rat");
    await d.page.getByLabel(/I understand/).check();
    await d.page.locator("form button[type=submit]").click();
    await d.in();
    await d.synced();
    app.db.q("UPDATE users SET accepted = NULL WHERE email = 'ben@example.com'").run();
    await d.page.reload();
    await d.page.getByRole("heading", { name: "Who can see what you do here" }).waitFor();
    await d.shot("13-ask-old-phone", true);
    await d.page.getByLabel(/I understand/).check();
    await d.page.getByRole("button", { name: "Continue" }).click();
    await d.in();
    await d.synced();
    await d.run((s) => s.signOut());
    await d.page.reload();
    as("2", "ben@example.com", "Ben");
    await d.page.getByRole("button", { name: "Continue with Google" }).click();
    await d.page.getByRole("heading", { name: "You already have an account" }).waitFor();
    await d.shot("14-join-phone");
    await d.page.getByLabel("Password", { exact: true }).fill("correct horse battery");
    await d.page.getByRole("button", { name: "Continue" }).click();
    await d.in();
    await d.ctx.close();
  });

  await step("on a new device, back from Google, the page has the figures that were refused at the door", async () => {
    const d = await device();
    await d.page.getByRole("heading", { name: "Sign in to play" }).waitFor();
    await d.page.waitForTimeout(1500); // the refusals have arrived
    as("1", "ana@example.com", "Ana");
    await d.page.getByRole("button", { name: "Continue with Google" }).click();
    await d.in();
    // As the app's own modules ask: Safari can answer from what an earlier page was refused.
    const got = await d.page.evaluate(() => Promise.all([...document.querySelectorAll("link[rel=preload][as=fetch]")].map(async (l) => `${(await fetch(l.href)).status} ${l.getAttribute("href")}`)));
    assert.ok(got.length > 3);
    assert.deepEqual(got.filter((x) => !x.startsWith("200")), []);
    await d.ctx.close();
  });

  await step("deleting an account that has no password", async () => {
    app.db.q("UPDATE sessions SET proved = 0").run();
    await a.page.evaluate(async () => (await import("./js/app.js")).go("more", { page: "account" }));
    await a.page.getByRole("button", { name: "Delete account" }).click();
    as("1", "ana@example.com", "Ana");
    await a.page.getByRole("button", { name: "Confirm with Google" }).click();
    await a.page.getByRole("button", { name: "Delete for good" }).waitFor();
    await a.shot("15-delete-phone");
    await a.page.getByRole("button", { name: "Delete for good" }).click();
    await a.page.getByRole("heading", { name: "Sign in to play" }).waitFor();
    assert.equal(app.db.q("SELECT count(*) n FROM users WHERE email = 'ana@example.com'").get().n, 0);
  });

  await step("on claude.ai there is no door", async () => {
    const ctx = await browser.newContext(PHONE);
    const page = await ctx.newPage();
    const calls = [];
    page.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
    await page.addInitScript(() => (window.claude = { use: async () => null }));
    await page.goto(url);
    await page.locator("#rail").waitFor({ state: "attached" });
    await page.waitForTimeout(500);
    assert.deepEqual([calls.length, await page.locator(".gt").count()], [0, 0]);
    await ctx.close();
  });
  if (problems.length) console.log("Problems:\n" + [...new Set(problems)].join("\n"));
  process.exitCode = problems.length ? 1 : 0;
} finally {
  await browser.close();
  await down();
  g.close();
  fs.rmSync(top, { recursive: true, force: true });
}

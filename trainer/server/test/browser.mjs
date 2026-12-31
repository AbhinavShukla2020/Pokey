// The whole thing in a real browser: accounts, sync, offline use, updates and changing accounts.
//   NODE_PATH=<folder with playwright>/node_modules node server/test/browser.mjs [folder for screenshots]
// Uses its own free port, a throwaway database and a copy of the app. Never calls Claude.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { readConfig } from "../src/config.js";
import { createApp } from "../src/app.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const shots = process.argv[2];
const top = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-browser-"));
const web = path.join(top, "web");
fs.cpSync(fileURLToPath(new URL("../../web", import.meta.url)), web, { recursive: true });

let port = 0;
let app;
async function up(change) {
  const cfg = readConfig({ DATA_DIR: path.join(top, "data"), WEB_DIR: web, TUTOR: "off" });
  cfg.limits.signupPerIp = [50, 60e3];
  change?.(cfg);
  app = await createApp(cfg, { claude: null });
  await new Promise((r) => app.server.listen(port, "127.0.0.1", r));
  port = app.server.address().port;
}
const down = () => (app.server.closeAllConnections(), app.close());
await up();
const url = `http://localhost:${port}/`;
const browser = await chromium.launch();
const problems = [];

async function device(opt = {}) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...opt });
  const page = await ctx.newPage();
  page.on("pageerror", (e) => problems.push("page error: " + e.message));
  page.on("console", (m) => m.type() === "error" && problems.push("console: " + m.text() + " " + m.location().url));
  await page.goto(url);
  const d = {
    ctx, page,
    /** Run code with the app's own store as `s`. */
    run: (f, arg) => page.evaluate(`(async () => (${f})(await import("${url}js/store.js"), ${JSON.stringify(arg)}))()`),
    until: async (f, arg, what = f.toString()) => {
      for (let i = 0; i < 150; i++) {
        if (await d.run(f, arg)) return;
        await page.waitForTimeout(100);
      }
      throw new Error("never happened: " + what + " " + JSON.stringify(await d.run((s) => ({ ...s.status }))));
    },
    panel: async () => {
      await page.evaluate(async () => {
        const { accountPanel } = await import(new URL("js/account.js", location.origin).href);
        document.getElementById("test-panel")?.remove();
        const box = document.createElement("div");
        box.id = "test-panel";
        box.append(accountPanel());
        document.getElementById("main").prepend(box);
      });
      return page.locator("#test-panel");
    },
    shot: (n) => shots && page.screenshot({ path: path.join(shots, n + ".png") }),
    /** Do something that loads the page again. */
    afresh: async (f) => {
      await Promise.all([page.waitForEvent("load"), f()]);
      await d.settled();
    },
    settled: () => d.until((s) => s.status.state !== "starting"),
    synced: () => d.until((s) => s.status.state === "synced" && !s.status.pending),
  };
  await d.settled();
  return d;
}
const PW = "correct horse battery";
async function login(d, email, tab = "Sign in", pw = PW) {
  const p = await d.panel();
  if (await p.getByRole("group").count()) await p.getByRole("group").getByRole("button", { name: tab }).click();
  await p.getByLabel("Email").fill(email);
  await p.getByLabel("Password", { exact: true }).fill(pw);
  await p.locator("form button[type=submit]").click();
  await p.getByText("Signed in as").waitFor();
  return p;
}
const step = async (name, f) => {
  await f();
  console.log("ok  " + name);
};
const session = (n, hands = 1) => ({ start: n, drill: "x", mode: "drill", hands: Array.from({ length: hands }, (_, i) => ({ t: i })) });

try {
  const a = await device();
  const b = await device({ viewport: { width: 1280, height: 800 } });

  await step("history from before sign-up goes to the new account", async () => {
    await a.run((s, x) => (s.put("sessions", "one", x), s.put("meta", "settings", { stakes: "NL25" })), session(1, 3));
    const p = await a.panel();
    await p.getByText("Add what is on this device (3 hands)").waitFor();
    await a.shot("1-create-phone");
    await login(a, "ana@example.com", "Create account");
    await a.synced();
    await a.shot("2-signed-in-phone");
  });

  await step("a second device gets it, and its own settings do not win", async () => {
    await b.run((s) => s.put("meta", "settings", { stakes: "NL2", theme: "dark" }));
    await b.panel();
    await b.page.waitForSelector("html[data-theme=dark]");
    await b.shot("3-create-desktop-dark");
    await login(b, "ana@example.com");
    await b.synced();
    assert.equal(await b.run((s) => s.get("sessions", "one")?.hands.length), 3);
    assert.equal(await b.run((s) => s.get("meta", "settings").stakes), "NL25");
    await b.run((s, x) => s.put("sessions", "two", x), session(2));
    await b.synced();
    await a.run((s) => s.syncNow());
    assert.equal(await a.run((s) => !!s.get("sessions", "two")), true);
    await a.run((s) => s.remove("sessions", "two"));
    await a.synced();
    await b.run((s) => s.syncNow());
    assert.equal(await b.run((s) => !!s.get("sessions", "two")), false);
  });

  await step("lessons finished on both devices are joined", async () => {
    // The server goes away in this step. The files for offline use come first, or their arrival would be broken off.
    await a.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 90000 });
    await a.run((s) => s.put("meta", "lessons", { done: { x: 1 } }));
    await a.synced();
    await down();
    await b.run((s) => s.put("meta", "lessons", { done: { y: 2 } }));
    await up();
    await b.run((s) => s.syncNow());
    await b.synced();
    await a.run((s) => s.syncNow());
    assert.deepEqual(await a.run((s) => s.get("meta", "lessons").done), { x: 1, y: 2 });
  });

  await step("opens without the server, keeps what is played, and sends it later", async () => {
    await a.page.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 });
    const seen = await a.page.evaluate(async () => (await (await caches.open("pokey-files")).keys()).map((k) => k.url).concat((await (await caches.open("pokey-lists")).keys()).map((k) => k.url)));
    assert.ok(seen.some((u) => u.includes("js/store.js")) && !seen.some((u) => u.includes("/api/")));
    await down();
    await a.page.reload();
    await a.settled();
    assert.deepEqual(await a.run((s) => [s.status.state, s.status.user.email, !!s.get("sessions", "one")]), ["offline", "ana@example.com", true]);
    await a.run((s, x) => (s.put("sessions", "three", x), s.remove("sessions", "one")), session(3));
    await a.page.reload();
    await a.settled();
    assert.deepEqual(await a.run((s) => [s.status.pending, !!s.get("sessions", "three"), !!s.get("sessions", "one")]), [2, true, false]);
    await a.panel();
    await a.shot("4-offline-phone");
    assert.equal(await a.page.evaluate(async () => (await import("./js/engine.js")).engine().ready.then(() => true)), true);
    await up();
    await a.run((s) => s.syncNow());
    await a.synced();
    await b.run((s) => s.syncNow());
    assert.deepEqual(await b.run((s) => [!!s.get("sessions", "three"), !!s.get("sessions", "one")]), [true, false]);
  });

  await step("an update is used from the next launch, never in the middle", async () => {
    const listed = async () => (await (await fetch(url + "precache.json")).json()).version;
    const before = await listed();
    fs.appendFileSync(path.join(web, "js/pages.js"), "\nexport const NEW = 1;\n");
    while ((await listed()) === before) await a.page.waitForTimeout(100); // the server remembers its list for a moment
    const isNew = () => a.page.evaluate(async () => "NEW" in (await import("./js/pages.js")));
    await a.page.reload();
    await a.settled();
    await a.page.waitForFunction(async () => {
      const kept = await (await caches.open("pokey-lists")).match(new URL("newest", location.origin).href);
      return kept && (await kept.text()) === (await (await fetch("precache.json")).json()).version;
    }, null, { timeout: 10000 });
    assert.equal(await isNew(), false);
    await a.page.reload();
    await a.settled();
    assert.equal(await isNew(), true);
  });

  await step("a different account on the same device sees nothing", async () => {
    let p = await a.panel();
    await a.afresh(() => p.getByRole("button", { name: "Sign out", exact: true }).click()); // nothing of the last person stays in the page
    p = await a.panel();
    await p.getByRole("heading", { name: "Your account" }).waitFor();
    assert.deepEqual(await a.page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("pokey"))), []);
    await login(a, "ben@example.com", "Create account");
    await a.synced();
    assert.equal(await a.run((s) => s.all("sessions").length + s.all("meta").length), 0);
    await a.run((s, x) => s.put("sessions", "bens", x), session(9));
    await a.synced();
    await b.run((s) => s.syncNow());
    assert.equal(await b.run((s) => !!s.get("sessions", "bens")), false);
  });

  await step("unsent changes wait for their owner when someone else signs in", async () => {
    await down();
    await a.run((s, x) => s.put("sessions", "late", x), session(10));
    await up();
    app.db.q("DELETE FROM sessions WHERE user = (SELECT id FROM users WHERE email = 'ben@example.com')").run();
    await a.run((s) => s.syncNow());
    await a.until((s) => s.status.state === "signed-out");
    const p = await a.panel();
    await p.getByText("Your sign-in as ben@example.com has ended").waitFor();
    await a.shot("5-ended-phone");
    // The account might be gone for good, so leaving it asks before removing the copy here.
    await p.getByRole("button", { name: "Use another account" }).click();
    await p.getByText("This removes the history on this device.").waitFor();
    await a.page.waitForTimeout(100);
    await a.shot("10-only-copy-phone");
    await p.getByRole("button", { name: "Keep it" }).click();
    assert.equal(await a.run((s) => !!s.get("sessions", "late")), true);
    await p.getByLabel("Email").fill("ana@example.com");
    await p.getByLabel("Password", { exact: true }).fill(PW);
    await a.afresh(() => p.locator("form button[type=submit]").click());
    await a.synced();
    assert.deepEqual(await a.run((s) => [!!s.get("sessions", "three"), !!s.get("sessions", "late"), !!s.get("sessions", "bens")]), [true, false, false]);
    await a.run((s) => s.signOut());
    await a.page.reload(); // the account panel does this by itself
    await a.settled();
    await login(a, "ben@example.com");
    await a.synced();
    assert.deepEqual(await a.run((s) => [!!s.get("sessions", "late"), !!s.get("sessions", "bens"), !!s.get("sessions", "three")]), [true, true, false]);
  });

  await step("another tab follows a change of account", async () => {
    const two = await a.ctx.newPage();
    await two.goto(url);
    const who = () => two.evaluate(async () => { const s = await import("./js/store.js"); return [s.status.user?.email || null, s.status.state].join(); });
    const wait = async (v) => {
      for (let i = 0; i < 100 && (await who().catch(() => "")) !== v; i++) await two.waitForTimeout(100);
      assert.equal(await who(), v);
    };
    await wait("ben@example.com,synced");
    await a.run((s) => s.signOut());
    await a.page.reload(); // the account panel does this by itself
    await a.settled();
    await wait(",local");
    await login(a, "ben@example.com");
    await wait("ben@example.com,synced");
    await two.close();
  });

  await step("signing out warns when something cannot be saved", async () => {
    await down();
    await up((c) => (c.maxDocBytes = 900));
    await a.run((s) => s.put("chats", "big", { title: "x".repeat(1500), turns: [] }));
    await a.until((s) => !!s.status.problem);
    const p = await a.panel();
    await p.getByRole("button", { name: "Sign out", exact: true }).click();
    await p.getByText("1 change has not reached your account").waitFor();
    await a.shot("6-warning-phone");
    await p.getByRole("button", { name: "Stay signed in" }).click();
    await p.getByText("Signed in as").waitFor();
    assert.equal(await a.run((s) => !!s.get("chats", "big")), true);
    await a.run((s) => s.remove("chats", "big"));
    await a.synced();
  });

  await step("changing the password and deleting the account", async () => {
    let p = await a.panel();
    await p.getByRole("button", { name: "Change password" }).click();
    await a.shot("7-password-phone");
    await p.getByLabel("Current password").fill("wrong wrong wrong");
    await p.getByLabel("New password").fill("a brand new one");
    await p.locator("form button[type=submit]").click();
    await p.getByText("That password is not right.").waitFor();
    await p.getByLabel("Current password").fill(PW);
    await p.locator("form button[type=submit]").click();
    await p.getByText("Signed in as").waitFor();
    await p.getByRole("button", { name: "Delete account" }).click();
    await a.shot("8-delete-phone");
    await p.getByLabel("Password", { exact: true }).fill("a brand new one");
    await a.afresh(() => p.locator("form button[type=submit]").click());
    assert.equal(await a.run((s) => s.all("sessions").length), 0);
    assert.equal(app.db.q("SELECT count(*) n FROM users").get().n, 1);
  });

  await step("text from storage or Claude never becomes HTML", async () => {
    const made = await a.page.evaluate(async () => {
      const { h, markdown } = await import("./js/util.js");
      const bad = '<img src="data:,"><script>1</script>';
      const all = [h("p", { innerHTML: [bad] }), h("p", bad), markdown(`# ${bad}\n**${bad}** \`${bad}\` *${bad}*\n- ${bad}\n| ${bad} | [x](javascript:1) |`)];
      return all.map((el) => el.querySelectorAll("img, script, a").length);
    });
    assert.deepEqual(made, [0, 0, 0]);
  });

  await step("install steps, and the panel on claude.ai", async () => {
    await a.panel();
    await a.page.evaluate(async () => {
      const { installHint } = await import("./js/install.js");
      document.getElementById("test-panel").replaceChildren(installHint());
    });
    await a.page.getByText("Choose Add to Home Screen, then Add.").waitFor();
    await a.shot("9-install-phone");
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const calls = [];
    page.on("request", (r) => r.url().includes("/api/") && calls.push(r.url()));
    await page.addInitScript(() => {
      const docs = {};
      window.wrote = docs;
      window.claude = { use: async (n) => (n === "user" ? { id: async () => "u1" } : n === "db" ? { collection: (c) => ({
        doc: (k) => ({ set: async (v) => void (docs[c + "/" + k] = v) }),
        onSnapshot: (f) => setTimeout(() => f({ docs: c.endsWith("/meta") ? [{ id: "settings", data: () => ({ stakes: "NL50", at: 5 }) }] : [] }), 50),
      }) } : null) };
    });
    await page.goto(url);
    const r = await page.evaluate(async () => {
      const s = await import("./js/store.js");
      const { accountPanel } = await import("./js/account.js");
      const { installHint } = await import("./js/install.js");
      const el = accountPanel();
      document.body.append(el);
      while (s.status.state === "starting") await new Promise((r) => setTimeout(r, 50));
      s.put("cards", "k", { box: 1 });
      await new Promise((r) => setTimeout(r, 900));
      return { text: el.textContent, hint: installHint().hidden, stakes: s.get("meta", "settings").stakes, wrote: Object.keys(window.wrote), left: s.status.pending, sw: (await navigator.serviceWorker.getRegistrations()).length };
    });
    assert.match(r.text, /privately with your Claude account/);
    assert.deepEqual([r.hint, r.stakes, r.wrote, r.left, r.sw, calls.length], [true, "NL50", ["data/users/u1/lists/cards/k"], 0, 0, 0]);
    await ctx.close();
  });

  // The browser itself reports refused and failed calls to api/, which these steps cause on purpose.
  // Screens other people are still writing may be missing; everything else counts.
  const real = problems.filter((p) => !/Failed to load resource.*\/(api\/|precache\.json)/.test(p) && !/could not open|Failed to fetch dynamically|js\/(home|practice|study|learn|progress|more|tutor|drills)\.js/.test(p));
  if (real.length) console.log("Console problems:\n" + [...new Set(real)].join("\n"));
  process.exitCode = real.length ? 1 : 0;
} finally {
  await browser.close();
  await down();
  fs.rmSync(top, { recursive: true, force: true });
}

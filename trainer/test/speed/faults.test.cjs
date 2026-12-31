// NODE_PATH=<playwright>/node_modules node faults.test.cjs   What could keep the hosted page from opening: a list of files that does not fit the
// page, a solver that does not start, a script that stops, a file that hangs. Starts its own host (PORT, 8198) and stops it. ENGINE=webkit too.
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawn } = require("child_process");
const { fileOf, like, lose, ours } = require("./ours.cjs");
const pw = require("playwright");
const web = path.join(__dirname, "../../web");
process.exitCode = 1; // until the end is reached: a host that does not start would otherwise end this quietly, as if all were well
const port = process.env.PORT || 8198;
const base = `http://localhost:${port}/`;
const HAND = ".hm-hand button.act, .ld-play"; // the hand on Home, or the button that deals it on a first visit
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

(async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "pokey-faults-"));
  const app = path.join(tmp, "app");
  fs.cpSync(web, app, { recursive: true });
  await (await import("../../pack.mjs")).prepare(app);
  const host = spawn(process.execPath, [path.join(__dirname, "host.mjs"), port], { env: { ...process.env, PLAIN: "1" }, stdio: ["ignore", "pipe", "inherit"] });
  await new Promise((r) => host.stdout.once("data", r));
  const kind = process.env.ENGINE || "chromium";
  const b = await pw[kind].launch().catch((e) => (host.kill(), Promise.reject(e)));
  const set = (x) => fetch(base + "__set", { method: "POST", body: JSON.stringify({ root: app, rtt: 0, mbps: 0, cache: "no-store", cut: "", miss: "", stall: "", swap: {}, ...x }) });
  const view = { viewport: { width: 390, height: 844 } };
  const open = async (c, init, hash = "", known = false) => {
    const p = await c.newPage();
    p.loads = 0;
    p.on("framenavigated", (f) => f === p.mainFrame() && p.loads++);
    if (init) await p.addInitScript(init);
    if (known) await p.addInitScript(() => { if (!localStorage.getItem("pokey:meta:settings")) localStorage.setItem("pokey:meta:settings", JSON.stringify({ at: 1, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 })); });
    await p.goto(base + hash, { waitUntil: "commit" });
    return p;
  };
  const comes = (p, sel, ms = 40000) => p.waitForSelector(sel, { timeout: ms }).then(() => true, () => false);
  const other = (f, change) => {
    const to = path.join(tmp, "other-" + path.basename(f));
    fs.writeFileSync(to, change(fs.readFileSync(path.join(app, f), "utf8")));
    return { [f]: to };
  };
  try {
    /* the list names another version than the page, for as long as the host likes */
    const list = other("files.json", (s) => s.replace('"set":"', '"set":"x'));
    for (const [what, init, most] of [["", undefined, 2], [", with the browser's storage blocked", () => { for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { get() { throw new DOMException("denied", "SecurityError"); } }); }, 1]]) {
      const c = await b.newContext(view);
      await set({ swap: list });
      const p = await open(c, init);
      await comes(p, HAND);
      await p.waitForTimeout(12000);
      ok(p.loads <= most && (await comes(p, HAND)), `a list that does not fit the page: it does not load itself over and over${what} (${p.loads})`);
      await c.close();
    }

    /* the solver's script does not come at first */
    let [c, p] = [];
    for (const [hash, sel] of [["", HAND], ["#study", "#main .grid13"]]) {
      c = await b.newContext(view);
      await set({ miss: "js/worker\\.js" });
      p = await open(c, undefined, hash, true);
      if (hash === "#study") await p.click(".sf-row:has-text('Preflop')");
      const again = p.getByRole("button", { name: "Try again" }).first();
      ok(await again.waitFor({ timeout: 40000 }).then(() => true, () => false), `a solver that does not start: ${hash || "Home"} says so`);
      await set({});
      await again.click({ timeout: 5000 }).catch(() => {}); // Home may have dealt again by itself in the meantime
      ok(await comes(p, sel), '  and "Try again" starts it');
      await c.close();
    }

    /* no screen keeps the shape that stood there before it */
    await set({});
    for (const hash of ["", "#practice", "#study", "#learn", "#tutor", "#progress", "#play", "#quickfire", "#more"]) {
      c = await b.newContext(view);
      p = await open(c, undefined, hash);
      const gone = await p.waitForFunction(() => { const m = document.querySelector("#main .screen"); return m?.firstChild && !m.querySelector(":scope > .waiting"); }, null, { timeout: 40000 }).then(() => true, () => false);
      ok(gone, `${hash || "Home"} takes the place of "Opening"`);
      await c.close();
    }

    /* Home is there before the account has answered */
    c = await b.newContext(view);
    p = await open(c, () => { window.claude = { use: () => new Promise(() => {}) }; });
    ok(await comes(p, ".ld-hero, .hm-head"), "Home opens while the account is still on its way");
    await p.waitForTimeout(3000);
    const early = await p.evaluate(async ([f, n]) => { const s = (await import(new URL(f, document.baseURI).href))[n]; return [s.status.state, !!s.get("meta", "plan")]; }, ours(app, "store.js"));
    ok(early[0] === "starting" && !early[1], `  and makes no plan for a player it does not know yet (${early.join(", ")})`);
    await c.close();

    /* workers are not allowed */
    c = await b.newContext(view);
    p = await open(c, () => { window.Worker = function () { throw new DOMException("denied", "SecurityError"); }; }, "#more");
    ok(await comes(p, "#main .screen.more h1:not(.waiting *)"), "without workers the app opens all the same");
    await c.close();

    /* the solver's script in the browser's store is an old one, which asks for the engine under its plain name */
    c = await pw[kind].launchPersistentContext(path.join(tmp, "profile"), view);
    await set({ cache: "max-age=600", swap: other("js/worker.js", (s) => s.replace("from = m;", "from = m = { ...m, kit: undefined, wasm: m.wasm + '?old' };")), miss: "data/engine\\.wasm" });
    p = await open(c, undefined, "", true);
    await p.waitForTimeout(2500);
    await p.close();
    await set({ cache: "max-age=600", miss: "data/engine\\.wasm" });
    p = await open(c, undefined, "", true);
    ok(await comes(p, HAND), "an old script of the solver is noticed and replaced");
    ok(p.loads === 2, `  with one more load (${p.loads})`);
    await c.close();

    /* a script that stops while the app starts */
    c = await b.newContext(view);
    await set({ swap: other(fileOf(app, "store.js"), (s) => s + "\nnowhere.at.all();\n") });
    p = await open(c);
    const button = p.getByRole("button", { name: "Try again" });
    ok((await button.waitFor({ timeout: 40000 }).then(() => true, () => false)) && /could not start/.test(await p.textContent("#first")), "a script that stops: the page says so instead of waiting for ever");
    ok(p.loads <= 2, `  after trying once by itself (${p.loads})`);
    await set({});
    if (await button.isVisible()) await button.click();
    ok(await comes(p, HAND), '  and "Try again" opens the app once it is mended');
    await c.close();

    /* the page mends itself, and one file never answers */
    const QUIET = ["told.js", "home.js", "drills.js"].map((f) => fileOf(app, f)).find((f) => f !== fileOf(app, "trust.js"));
    c = await b.newContext(view);
    await set({ swap: other(fileOf(app, "trust.js"), () => lose(app, "trust.js")) });
    // The host goes quiet about one file as soon as the page has met the old module.
    p = await c.newPage();
    p.loads = 0;
    p.on("framenavigated", (f) => f === p.mainFrame() && p.loads++);
    await p.exposeFunction("goQuiet", () => set({ stall: QUIET.replace(".", "\\.") }));
    await p.addInitScript(() => { const f = window.fetch; let first = true; window.fetch = async (u, how) => (how?.cache === "reload" && first && ((first = false), await window.goQuiet()), f(u, how)); });
    await p.goto(base, { waitUntil: "commit" });
    await p.waitForFunction((f) => performance.getEntriesByType("resource").some((r) => r.name.endsWith(f)), QUIET);
    for (let i = 0; i < 60 && p.loads < 2; i++) await p.waitForTimeout(500);
    ok(p.loads === 2, `a file that hangs while the page fetches the present ones: it goes on without it (${p.loads})`);
    await c.close();
  } finally {
    await b.close();
    host.kill();
    fs.rmSync(tmp, { recursive: true });
  }
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log(e), process.exit(1)));

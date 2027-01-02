// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node own-flop.test.cjs   A live hand tapped in on a phone, and "Solve this flop properly" under it.
// WAIT=1 lets the solve run to its end (minutes) and prints its time and memory. KIND=webkit takes Safari's engine. SHOTS=folder keeps pictures.
const pw = require("playwright");
const { execSync } = require("node:child_process");
const url = process.env.URL || "http://localhost:8123/";
const kind = process.env.KIND || "chromium";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
/** Memory of the browser and all it started, in MB. */
const held = (pid) => {
  const all = execSync("ps -axo pid=,ppid=,rss=").toString().trim().split("\n").map((l) => l.trim().split(/\s+/).map(Number));
  const mine = new Set([pid]);
  for (let n = 0; n !== mine.size; ) (n = mine.size), all.forEach(([p, up]) => mine.has(up) && mine.add(p));
  return all.filter(([p]) => mine.has(p)).reduce((s, x) => s + x[2], 0) / 1000;
};
(async () => {
  const server = await pw[kind].launchServer();
  const b = await pw[kind].connect(server.wsEndpoint());
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
  await ctx.addInitScript(() => { localStorage["pokey:meta:settings"] ||= JSON.stringify({ stakes: "live1-2" }); });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("pageerror", (e) => !(p.url() === "about:blank" && /localStorage|insecure/.test(e.message)) && errs.push(e.stack)); // the empty page has none
  p.on("dialog", (d) => d.accept());
  const shot = async (n, full) => process.env.SHOTS && (await p.waitForTimeout(350), await p.screenshot({ path: `${process.env.SHOTS}/of-${kind}-${n}.png`, fullPage: !!full }));
  const page = (id) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("more", { page: x })), id);
  await p.goto(url + "#more");
  await p.waitForSelector(".mo-hands");
  let taps = 0;
  const tap = async (sel) => { taps++; await p.locator(sel).first().click(); };
  const pick = async (r, s) => { await tap(`.hb .ranks button:text-is("${r}")`); await tap(`.hb .suits [aria-label=${s}]`); };
  const opt = (t) => tap(`.hb-opts .btn:has-text("${t}")`);
  const fast = (t) => tap(`.hb-fast .chip-btn:text-is("${t}")`);
  const enter = async (open) => {
    taps = 0;
    await tap(open);
    await p.waitForSelector(".hb .ranks");
    await tap(".hb-row .chip-btn:text-is('BB')");
    await pick("K", "hearts"); await pick("9", "hearts");
    await tap(".hb-jump .chip-btn:text-is('CO')");
    await shot("open");
    await fast("$5");
    await tap("text=Everyone folds to you");
    await opt("Call");
    await pick("K", "spades"); await pick("7", "hearts"); await pick("3", "clubs"); // not among the stored ones
    await opt("Check"); await shot("bet"); await fast("$4"); await opt("Call");
    await pick("2", "spades");
    await opt("Check"); await opt("Check");
    await pick("9", "diamonds");
    await fast("$14"); await opt("Call");
    await tap(".hb-foot .main");
    await p.waitForSelector(".hh-room");
  };
  await enter(".mo-hands");
  console.log(`     ${taps} taps from the button to the river`);
  ok(taps <= 36, "a whole hand in at most 36 taps");
  await p.waitForSelector(".of-panel:not([hidden])", { timeout: 20000 }).catch(async () => console.log(await p.innerText(".hh-side"), errs, await p.evaluate(async () => { const m = await import("/js/own-hands.js"); return JSON.stringify(m.kept()[0]); })));
  await p.waitForSelector(".of-panel:not([hidden]) .btn", { timeout: 5000 }).catch(async () => console.log(await p.innerText(".of-panel")));
  ok(/this device can solve it/.test(await p.innerText(".of-panel")), "the solve is offered under a hand whose flop is not stored");
  await p.locator(".of-panel").scrollIntoViewIfNeeded(); await shot("offer");
  await p.click(".of-panel .btn.main");
  await p.waitForSelector(".of-panel :text('This device can do it')");
  console.log("     " + (await p.innerText(".of-panel")).replace(/\n+/g, " | "));
  await shot("estimate");
  await p.click(".of-panel .btn.main");
  await p.waitForSelector(".of-panel :text('so far')");
  ok(true, "it runs");
  await p.waitForTimeout(3000);
  await page("hands");
  await p.waitForSelector(".of-line:not([hidden])");
  await shot("list");
  ok(/Keep Pokey open/.test(await p.innerText(".of-line")), "My hands says so while it runs");
  if (process.env.WAIT) {
    const t0 = Date.now();
    let most = 0;
    let half = false;
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice")));
    for (let on = true; on; ) {
      await new Promise((r) => setTimeout(r, 4000));
      most = Math.max(most, held(server.process().pid));
      const s = await p.evaluate(() => import("/js/flop-job.js").then((m) => { const id = m.busy(); return id ? m.stateOf(id) : null; }));
      on = !!s;
      if (s && !half && s.ms > 60000) { half = true; console.log(`     after a minute it says ${s.left?.low !== undefined ? `${s.left.low.toFixed(1)} to ${s.left.high.toFixed(1)} minutes to go` : "nothing yet"}`); }
    }
    console.log(`     over after ${Math.round((Date.now() - t0) / 1000)} s; the browser held ${Math.round(most)} MB at most`);
    const rec = await p.evaluate(() => import("/js/flop-job.js").then(async (m) => { await m.ready(); const db = await new Promise((r) => { const q = indexedDB.open("pokey-own-flops"); q.onsuccess = () => r(q.result); }); return new Promise((r) => { const q = db.transaction("flops").objectStore("flops").getAll(); q.onsuccess = () => r(q.result.map((x) => ({ id: x.id, exploit: x.exploit, iters: x.iters, ms: x.ms, mb: x.mb }))); }); }));
    console.log("     kept: " + JSON.stringify(rec));
    ok(rec.length === 1, "the solved flop is kept on the device");
    await p.goto("about:blank");
    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    await page("hands");
    await p.click(".hand-row");
    await p.waitForSelector(".hh-after .judged:not(.is-wait)");
    await p.waitForFunction(() => !document.querySelector(".hh-after .is-wait") && document.querySelector(".hh-busy")?.hidden, null, { timeout: 180000 });
    ok(!(await p.locator(".of-panel:not([hidden])").count()), "it is not offered again after a reload");
    const t = await p.innerText(".hh-after");
    console.log(t.replace(/\n+/g, "\n     "));
    ok(/this device solved for your hand/.test(t) && !/put into its range/.test(t), "turn and river are judged behind it");
    await p.locator(".hh-after").scrollIntoViewIfNeeded();
    await shot("graded", true);
    // The paragraph on the whole hand stands behind the solved flop, too: no street is left out for want of a stored flop.
    for (const [w, hh] of [[390, 844], [1280, 800]]) {
      await p.setViewportSize({ width: w, height: hh });
      await p.waitForSelector(".hh-whole:not([hidden])");
      if (process.env.SHOTS) await p.locator(".hh-whole").screenshot({ path: `${process.env.SHOTS}/of-whole-${w}.png` });
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `the whole hand fits at ${w}`);
    }
    console.log("     " + (await p.innerText(".hh-whole")).replace(/\n+/g, "\n     "));
  }
  ok(!errs.length, "no errors" + (errs.length ? ": " + errs.join("\n") : ""));
  await b.close();
  await server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });

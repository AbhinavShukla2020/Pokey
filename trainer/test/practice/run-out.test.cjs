// NODE_PATH=<playwright>/node_modules node run-out.test.cjs   A drill on Hard when its hard hands are used up (first in; "Facing a big open", with a message of its own, is closed): what the player reads and can do, what the summary counts,
// and that Endless goes on with another drill. SHOTS=<folder> keeps pictures.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
  await ctx.addInitScript(() => (globalThis.pokeyAllSpots = false));
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  const errs = [];
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-endless");
  await p.evaluate(() => import("/js/settings.js").then((m) => { for (const [k, v] of [["playOut", false], ["coach", "ask"], ["hardness", "hard"], ["allSpots", false]]) m.setSetting(k, v); }));
  const go = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
  const hands = () => p.evaluate(() => import("/js/store.js").then((m) => m.all("sessions").sort((x, y) => x.start - y.start).flatMap((s) => s.hands)));
  const shot = async (n) => {
    for (const [w, h] of [[390, 844], [1280, 800]]) {
      await p.setViewportSize({ width: w, height: h });
      await p.waitForTimeout(200);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".pr-dock button, .dock button")].every((x) => ((r) => r.left >= 0 && r.right <= innerWidth + 1 && r.bottom <= innerHeight + 1)(x.getBoundingClientRect()))), `${n}, ${w} px: everything fits`);
      if (out) await p.screenshot({ path: `${out}/run-out-${n}-${w}.png` });
    }
    await p.setViewportSize({ width: 390, height: 844 });
  };
  // All but the last few of the hands were played yesterday.
  const n = await p.evaluate(async () => {
    const [D, M, S] = await Promise.all(["drills", "model", "store"].map((x) => import(`/js/${x}.js`)));
    const [list, seen] = [[], new Set()];
    for (let i = 0; i < 700; i++) {
      const d = await D.drill("open").make({ hard: true, avoid: seen }).catch(() => null);
      if (!d) break;
      seen.add(d.sig);
      list.push({ ...M.attempt(d, 0), d: "open", t: Date.now() - 864e5 + i, hc: 1, g: "best", l: 0 });
    }
    S.put("sessions", "before", { start: Date.now() - 864e5, mode: "drill", hands: list.slice(0, -3) });
    return list.length - 3;
  });
  ok(n > 4, `${n} hands had before`);
  await go({ drill: "open" });
  let played = 0;
  for (let i = 0; i < 300; i++) {
    await p.waitForSelector(".act, .pr-opts .btn, .load[role=alert]");
    if (await p.$(".load[role=alert]")) break;
    if (!(await p.$(".pr-opts .btn"))) played++; // a question about two hands comes between, and is no hand
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector(".pr-next"));
  }
  const say = await p.textContent(".load[role=alert]");
  const buttons = () => p.$$eval(".pr-dock button, .dock button", (l) => l.filter((x) => x.offsetParent).map((x) => x.textContent.trim()));
  console.log(`after ${played} more: ${say}\n     buttons: ${(await buttons()).join(" | ")}`);
  ok(/all \d+ hard hands/.test(say), "it says what is used up");
  await shot("end");
  const kept = (await hands()).length - n;
  ok(kept === played, `${kept} of ${played} answers are kept`);
  ok(await p.$("button >> text=Summary, then another drill"), "the way out says that the summary comes first");
  await p.click("button >> text=Play them again");
  await p.waitForSelector(".act, .pr-opts .btn");
  ok(await p.$(".pr-round"), "it says that hands come round again");
  let more = 0;
  for (let i = 0; i < 3; i++) {
    await p.waitForSelector(".act, .pr-opts .btn");
    if (!(await p.$(".pr-opts .btn"))) more++;
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    if (i < 2) await p.keyboard.press("Space"), await p.waitForFunction(() => !document.querySelector(".pr-next"));
  }
  ok((await hands()).length - n === played + more, "and they count");
  await p.click(".pr-end");
  await p.waitForSelector(".pr.over");
  console.log("     summary: " + (await p.textContent(".pr.over")).replace(/\s+/g, " ").slice(0, 400));
  await shot("summary");

  // Endless with this drill and one other: after it has run out only the other one comes, and nobody is told that anything is over.
  await p.evaluate(async () => {
    const D = await import("/js/drills.js");
    D.DRILLS.splice(0, D.DRILLS.length, D.drill("open"), D.drill("bb-defend"));
    D.DRILLS.splice = () => []; // the app fills the list again when a page opens: not here
    const d = D.drill("open");
    const make = d.make;
    window.ranOut = 0;
    d.make = (o) => make(o).catch((e) => { if (e.spent) window.ranOut++; throw e; });
  });
  const was = (await hands()).length;
  await go({ endless: true });
  await p.waitForSelector(".act, .pr-endless, .pr-opts button, .load[role=alert]");
  if (await p.$("button.pr-endless, .pr-endless button")) await p.click("button.pr-endless, .pr-endless button");
  let over = false;
  for (let i = 0; i < 40 && !over; i++) {
    await p.waitForSelector(".act, .pr-review, .pr-opts button, .load[role=alert]");
    if (await p.$(".pr-review")) {
      await p.keyboard.press("Space");
      await p.waitForFunction(() => !document.querySelector(".pr-review"));
      continue;
    }
    if ((over = !!(await p.$(".load[role=alert]")))) break;
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    await p.keyboard.press("Space");
    await p.waitForFunction(() => !document.querySelector(".pr-next") || document.querySelector(".pr-review"));
  }
  const l = (await hands()).slice(was).map((a) => a.d);
  console.log("     Endless dealt: " + l.join(" "));
  ok(!over && l.length > 20 && (await p.evaluate(() => window.ranOut)) > 0 && l.slice(-5).every((x) => x === "bb-defend"), `Endless goes on (${await p.evaluate(() => window.ranOut)} time(s) run out)`);
  ok(!errs.length, "no errors " + errs.slice(0, 2));
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });

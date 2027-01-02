// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node own-flop-phone.test.cjs   "Solve this flop properly" on a phone, and a flop the phone leaves to the computer.
// FULL=1 lets the computer solve it (minutes) and brings the verdicts back. KIND=chromium for Chromium. SHOTS=folder keeps pictures.
const pw = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
(async () => {
  const b = await pw[process.env.KIND || "webkit"].launch();
  const open = async (opt) => {
    const ctx = await b.newContext(opt);
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => ok(false, "no errors: " + e.stack));
    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    return p;
  };
  const shot = async (p, n) => process.env.SHOTS && (await p.waitForTimeout(400), await p.locator(".of-panel:not([hidden]),.of-line:not([hidden])").first().scrollIntoViewIfNeeded().catch(() => {}), await p.screenshot({ path: `${process.env.SHOTS}/ofp-${n}.png` }));
  const go = (p, id) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("more", { page: x })), id);
  const panel = (p) => p.waitForSelector(".of-panel:not([hidden]) .btn").then(() => p.innerText(".of-panel"));
  const phone = await open({ userAgent: IPHONE, viewport: { width: 390, height: 844 }, hasTouch: true });
  const key = await phone.evaluate(async () => {
    const [h, c, s] = await Promise.all(["hand", "cards", "store"].map((m) => import(`/js/${m}.js`)));
    const hand = h.blank({ n: 6, hero: 1, cards: c.parse("Kh9h"), board: c.parse("Ks7h3c2s9d"), acts: "f f f r2.5 f c x b4.1 c x x b5 c".split(" ") });
    const x = h.toHistory(hand, { id: "77", when: Date.now() });
    s.put("meta", "hands-1", { kind: "hands", created: Date.now(), hands: [x] });
    return x.site + x.id;
  });
  await go(phone, "hand:" + key);
  let t = await panel(phone);
  ok(/this device can solve it/.test(t) && /Solve it on my computer/.test(t), "the phone offers both: here, or on the computer");
  await shot(phone, "offer");
  await phone.click(".of-panel .btn.main");
  await phone.waitForSelector(".of-panel :text('This device can do it')").catch(async () => console.log(await phone.innerText(".of-panel")));
  t = await phone.innerText(".of-panel");
  console.log("     " + t.replace(/\n+/g, " | "));
  ok(/only runs while Pokey is in front/.test(t), "it says what a phone does with it");
  await shot(phone, "estimate");
  await phone.click(".of-panel .btn.main");
  await phone.waitForSelector(".of-panel :text('so far')");
  await shot(phone, "running");
  ok(/phone closes Pokey it goes on|no room to write/.test(await phone.innerText(".of-panel")), "it runs, and says that it is written down");
  await phone.click(".of-panel .btn:text-is('Stop')");
  await phone.click(".of-panel .btn:text-is('Solve it on my computer')");
  await phone.waitForSelector(".of-panel :text('Noted for your computer')");
  await shot(phone, "noted");
  // A page that went away twice under the player's eyes.
  const id = await phone.evaluate((k) => import("/js/store.js").then((s) => s.all("meta").find((d) => d.kind === "flop-wish" && d.key === k).flop), key);
  await phone.evaluate((x) => localStorage.setItem("pokey-flop-going", JSON.stringify({ id: x, cut: 2, died: 1, front: true })), id);
  await phone.reload();
  await phone.waitForSelector(".of-panel:not([hidden]) .btn").catch(() => {});
  if (!(await phone.locator(".of-panel").count())) await go(phone, "hand:" + key);
  t = await panel(phone);
  ok(/Not on this phone/.test(t) && !/How long/.test(t), "after that it does not begin again");
  await shot(phone, "not-here");

  const copy = (from, to) => from.evaluate(() => import("/js/store.js").then((s) => s.copyOut())).then((x) => to.evaluate((y) => import("/js/store.js").then((s) => s.copyIn(y)), x));
  const desk = await open({ viewport: { width: 1280, height: 900 } });
  await copy(phone, desk);
  await go(desk, "hands");
  await desk.waitForSelector(".of-line:not([hidden]) .btn");
  ok(/Your phone asked for a flop/.test(await desk.innerText(".of-line")), "the computer says what the phone asked for");
  await shot(desk, "asked");
  await desk.click(".of-line .btn");
  await desk.waitForSelector(".of-line :text('so far')").catch(() => {});
  ok(/Solving the flop/.test(await desk.innerText(".of-line")), "and solves it");
  if (process.env.FULL) {
    const t0 = Date.now();
    const over = () => desk.evaluate((k) => import("/js/hand-results.js").then(async (m) => { const [o, h] = await Promise.all([import("/js/own-hands.js"), import("/js/hand.js")]); const x = o.kept().find((y) => o.keyOf(y) === k); const l = m.known(h.fromHistory(x).hand, k); return !!l?.over && l.some((s) => s.from === "own"); }), key);
    while (!(await over())) await desk.waitForTimeout(2000);
    console.log(`     solved and judged after ${Math.round((Date.now() - t0) / 1000)} s`);
    ok(await desk.evaluate(() => import("/js/store.js").then((s) => !s.all("meta").some((d) => d.kind === "flop-wish"))), "the wish is gone");
    await copy(desk, phone);
    await phone.reload();
    await phone.waitForSelector(".mo-hands, .hh-after");
    await go(phone, "hand:" + key);
    await phone.waitForSelector(".hh-after .judged:not(.is-wait)");
    await phone.waitForTimeout(3000);
    const said = await phone.innerText(".hh-after");
    console.log("     " + said.replace(/\n+/g, "\n     "));
    ok(!(await phone.locator(".of-panel:not([hidden])").count()), "the phone has nothing left to ask");
    ok(await phone.evaluate((k) => import("/js/store.js").then((s) => s.all("meta").find((d) => d.kind === "solved")?.spots.some((x) => x.from === "own")), key), "and keeps the computer's verdicts");
    await shot(phone, "judged");
  }
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.log("FAIL " + e.stack); process.exit(1); });

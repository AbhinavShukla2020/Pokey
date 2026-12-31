// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node whole-hand.test.cjs   The whole hand in one paragraph, on the page of an own hand and in what the tutor is told. WIDE=1: computer width.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: process.env.WIDE ? { width: 1280, height: 800 } : { width: 390, height: 844 }, hasTouch: !process.env.WIDE, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => {
    if (!localStorage["pokey:meta:settings"]) localStorage["pokey:meta:settings"] = JSON.stringify({ theme: "dark", game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 0 });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => errs.push(e.stack));
  const open = (o) => p.evaluate(async (x) => {
    const [{ keepOwn }, { blank }, { parse }, { go }] = await Promise.all(["handhistory.js", "hand.js", "cards.js", "app.js"].map((f) => import("/js/" + f)));
    const key = keepOwn({ ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: x.hero, cards: parse(x.cards), board: parse(x.board), acts: x.acts });
    go("more", { page: "hand:" + key });
    return key;
  }, o);
  const whole = async (name) => {
    await p.waitForFunction(() => !!document.querySelector(".hh-whole:not([hidden])"), null, { timeout: 420000 });
    if (SHOTS) await p.locator(".hh-whole").screenshot({ path: `${SHOTS}/whole-${name}.png` });
    const t = await p.innerText(".hh-whole");
    console.log(`--- ${name}\n${t}\n`);
    return t;
  };
  await p.goto(url + "#more");
  await p.waitForSelector(".mo-hands");
  const HANDS = {
    stored: { hero: 6, cards: "AhJd", board: "Jh7s4s2c9d", acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b3.5", "c", "x", "x", "x", "b13", "c"] },
    "not-stored": { hero: 6, cards: "AhKd", board: "Ks8c5h2s7d", acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5.5", "c", "x", "x", "x", "b16", "c"] },
    preflop: { hero: 6, cards: "Kh4d", board: "", acts: ["f", "f", "f", "f", "r2.5", "f", "f", "r11", "c"] },
  };
  for (const [name, o] of Object.entries(HANDS)) {
    if (process.env.ONLY && !process.env.ONLY.split(",").includes(name)) continue;
    await open(o);
    const t = await whole(name);
    ok(!/\d bb\b|undefined|NaN/.test(t), `${name}: amounts are in dollars`);
    if (name === "not-stored") ok(/not judged|No verdict/.test(t), "what was not judged is named as such");
    if (name === "stored") ok(!/on the flop was not judged/.test(t), "a stored flop is judged");
    await p.reload();
    ok((await whole(name + "-again")) === t, `${name}: the same words after a reload`);
  }
  const facts = await p.evaluate(async (x) => {
    const [{ HandChat }, { blank }, { parse }] = await Promise.all(["hand-chat.js", "hand.js", "cards.js"].map((f) => import("/js/" + f)));
    const c = new HandChat({ ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: x.hero, cards: parse(x.cards), board: parse(x.board), acts: x.acts });
    await c.work();
    return c.more().filter((t) => /whole hand|^At low stakes/.test(t));
  }, HANDS.stored);
  console.log(facts.join("\n"));
  ok(facts.length >= 1 && /from the graded decisions only/.test(facts[0]), "the tutor is told the same about the whole hand");
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits");
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.log("FAIL " + e.stack), process.exit(1)));

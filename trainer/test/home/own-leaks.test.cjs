// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node own-leaks.test.cjs   Patterns in the player's own hands, on My hands and on Progress.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
/** n hands from the big blind: a call on the flop, then a bet on the turn. Every second one folds where the solver calls. The solver's answers are made up. */
const seed = (p, n, every) => p.evaluate(async ([n, every]) => {
  const [store, { blank, toHistory, fromHistory }, { parse }] = await Promise.all(["store.js", "hand.js", "cards.js"].map((f) => import("/js/" + f)));
  const v = `3t|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
  const cards = ["KhQd", "QhJh", "KsTs", "AhTd", "Jh9h", "AdQs", "KhJs", "Ts9s", "Ah9h", "QsTs"];
  const boards = ["Kc8d5s2h", "Qc7s3d2c", "Td8c4h2s", "Ac9c5d3s", "Js6c4d2h", "Qd9h6c2c"];
  const hands = [];
  for (let i = 0; i < n; i++) {
    const fold = i % every === 0;
    const hand = { ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: 1, cards: parse(cards[i % 10]), board: parse(boards[i % 6]), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5", "c", "x", "b14", fold ? "f" : "c"] };
    if (hand.cards.some((c) => hand.board.includes(c))) hand.board = parse("Jc8d5c2d");
    const x = toHistory(hand, { id: "t" + i, when: Date.now() - i * 864e5 / 3 });
    hands.push(x);
    const h = fromHistory(x).hand;
    const g = (good, loss) => ({ grade: good ? "best" : "mistake", score: good ? 100 : 25, loss });
    const spot = (at, chosen, o) => ({ at, from: "solver", i: chosen, g: g(chosen > 0 || o.first, chosen > 0 || o.first ? 0 : 1.6), pot: 15.5, call: 5, acts: [{ t: "f" }, { t: "c", to: 5 }, { t: "r", to: 16 }], f: [0.03, 0.9, 0.07], e: [0, 1.6, 1.4], m: 0.005, exploit: 0.0002, why: "", ...o.more });
    store.put("meta", "hs-Enteredbyyout" + i, { kind: "solved", v, over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: [
      spot(8, 0, { first: true, more: { from: "library", acts: [{ t: "x" }, { t: "b", to: 5 }], f: [0.98, 0.02], e: [2, 1], call: 0 } }), spot(10, 1, {}), spot(11, 0, { first: true, more: { acts: [{ t: "x" }, { t: "b", to: 9 }], f: [0.98, 0.02], e: [2, 1], call: 0 } }), spot(13, fold ? 0 : 1, {})] });
  }
  store.put("meta", "hh-test", { kind: "hands", created: Date.now(), hands });
}, [n, every]);
(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [width, height, theme] of [[360, 740, "dark"], [390, 844, "dark"], [1440, 900, "dark"], [390, 844, "light"], [1440, 900, "light"]]) {
    const ctx = await b.newContext({ viewport: { width, height }, hasTouch: width < 760, deviceScaleFactor: 2 });
    await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
    await ctx.addInitScript((t) => {
      localStorage.setItem("pokey-theme", t);
      if (!localStorage["pokey:meta:settings"]) localStorage["pokey:meta:settings"] = JSON.stringify({ theme: t, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 });
    }, theme);
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    const at = `${width} ${theme}: `;
    const shot = async (n) => SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${SHOTS}/${n}-${width}-${theme}.png`, fullPage: true }));
    const fits = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const page = async () => (await p.evaluate(() => import("/js/app.js").then((m) => m.go("home"))), await p.waitForSelector(".hh", { state: "detached" }), await p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "hands" }))), await p.waitForSelector(".hh-habits:not([hidden])"), p.innerText(".hh-habits"));

    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    await seed(p, 6, 2);
    const few = await page();
    ok(/about \d+ more hands|About \d+ more hands/.test(few) && !/again and again\n/.test(few.split("\n")[0]), at + "a few hands: nothing is called a pattern, and it says how many more it takes: " + few.replace(/\s+/g, " ").slice(0, 220));
    await shot("own-few");
    await seed(p, 30, 2);
    const many = await page();
    ok(/^What goes wrong again and again/.test(many) && /bet/i.test(many) && /Do this instead/.test(many) && !/\d%/.test(many), at + "many: the pattern in words, with what to do: " + many.replace(/\s+/g, " ").slice(0, 160));
    await p.waitForSelector(".hh-habit .btn.main");
    ok(await fits(), at + "it fits");
    await shot("own-many");
    const beside = (await p.locator(".hh-habits").innerText()).replace(/\s+/g, " ");
    ok(!/undefined|NaN|per hour|win rate/.test(beside) && /with the same cards|Your table beside the solver/i.test(beside), at + "the table beside the solver, or how far it is: " + beside.slice(0, 700));
    const n = +/See (\d+) hands/.exec(many)[1];
    await p.click(".hh-habit .btn:not(.main)");
    await p.waitForFunction((k) => document.querySelectorAll(".hands .hand-row").length === Math.min(40, k), n);
    ok(n === 15 && (await p.locator(".hands .hh-badge").allInnerTexts()).every((t) => /^Turn: mistake$/i.test(t)), at + "it opens its own hands, each with the decision it is about: " + n + " " + [...new Set(await p.locator(".hands .hh-badge").allInnerTexts())]);
    await shot("own-picked");
    await p.locator(".hands .hand-row").first().click();
    await p.waitForSelector(".hh-after .judged .hh-grade");
    await p.waitForFunction(() => /perfect play/.test(document.querySelector(".hh-sure")?.textContent || ""));
    const one = await p.innerText(".hh-side");
    ok((one.match(/perfect play/g) || []).length === 1 && /less than 0\.1%/.test(one) && !/within 0\.0/.test(one), at + "how exact it is stands there once");
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("progress")));
    await p.waitForFunction(() => /in 15 of them/.test(document.querySelector(".pg-own")?.textContent || ""));
    ok(await fits(), at + "one line on Progress: " + (await p.innerText(".pg-own")).replace(/\s+/g, " "));
    await shot("own-progress");
    await p.click(".pg-own");
    await p.waitForSelector(".hh-habit .btn.main");
    await p.click(".hh-habit .btn.main");
    await p.waitForFunction(() => /practice/.test(location.hash) || document.querySelector(".pr"));
    ok(true, at + "it starts a drill: " + (await p.evaluate(() => location.hash)));
    await ctx.close();
  }
  // A hand nobody opened yet is worked out from the list, and the list hears of it.
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on"));
  p.on("pageerror", (e) => errs.push(e.stack));
  await p.goto(url + "#more");
  await p.waitForSelector(".mo-hands");
  await p.evaluate(async () => {
    const [{ keepOwn }, { blank }, { parse }, { go }] = await Promise.all(["handhistory.js", "hand.js", "cards.js", "app.js"].map((f) => import("/js/" + f)));
    keepOwn({ ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: 6, cards: parse("AhJd"), board: parse("Jh7s4s2c9d"), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b3.5", "c", "x", "x", "b13", "f"] }); // a stored flop, and top pair folded on the river: a mistake by far, whatever the line is
    go("more", { page: "hands" });
  });
  await p.click(".hh-chores .btn:has-text('Work it out')");
  await p.waitForFunction(() => /You can go on/.test(document.querySelector(".hh-chores").textContent));
  if (SHOTS) await p.screenshot({ path: `${SHOTS}/own-chores.png` });
  await p.waitForFunction(() => document.querySelector(".hh-chores").hidden && /(Flop|Turn|River): /.test(document.querySelector(".hands .hh-badge").textContent), null, { timeout: 420000 });
  ok(true, "worked out from the list: " + (await p.innerText(".hands .hh-badge")));
  // One whose flop is not stored is worked out as well, and shows no mark for its turn and river.
  await p.evaluate(() => import("/js/app.js").then((m) => m.go("home")));
  await p.waitForSelector(".hh", { state: "detached" });
  await p.evaluate(async () => {
    const [{ keepOwn }, { blank }, { parse }, { go }] = await Promise.all(["handhistory.js", "hand.js", "cards.js", "app.js"].map((f) => import("/js/" + f)));
    keepOwn({ ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: 6, cards: parse("AhKd"), board: parse("Ks8c5h2s7d"), acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5.5", "c", "x", "x", "x", "b16", "c"] });
    go("more", { page: "hands" });
  });
  await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === 2).catch(async (e) => (console.log(await p.innerText("main")), Promise.reject(e)));
  await p.click(".hh-chores .btn:has-text('Work it out')");
  await p.waitForFunction(() => document.querySelector(".hh-chores").hidden, null, { timeout: 420000 });
  const marks = await p.locator(".hands .hand-row").allInnerTexts();
  ok(marks.length === 2 && marks.filter((t) => /(Flop|Turn|River): /.test(t)).length === 1, "a flop that is not stored: no mark after the flop in the list: " + marks.map((t) => t.replace(/\s+/g, " ")).join(" | "));
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(String(e).slice(0, 900)), process.exit(1)));

// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ [ENGINE=webkit] [SHOTS=folder] node find-hands.test.cjs   Finding one's own hands: filters, order, tags, and what they lead to.
const pw = require("playwright");
const { entries } = require("../../web/js/stored.js");
const url = process.env.URL || "http://localhost:8123/";
const { SHOTS, ENGINE = "chromium" } = process.env;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
/** 60 live hands: big blind calls and button opens, some gone wrong on the flop or turn; 12 from a site, without a word from the solver; practice answers. The solver's answers are made up. */
const seed = (p) => p.evaluate(async () => {
  const [store, { blank, toHistory, fromHistory }, { parse }] = await Promise.all(["store.js", "hand.js", "cards.js"].map((f) => import("/js/" + f)));
  const v = `3t|${(globalThis.pokeyData?.tables || []).map((f) => String(f).slice(-24)).join(",")}`;
  const cards = ["KhQd", "QhJh", "KsTs", "AhTd", "Jh9h", "AdQs"];
  const boards = ["Kc8d5s2h", "Qc7s3d2c", "Td8c4h2s", "8c8h5d3s", "Js6c4d2h"];
  const g = (w, loss) => ({ grade: w, score: { best: 100, unsure: 100, inaccuracy: 60, mistake: 25, blunder: 0 }[w], loss });
  const hands = [];
  const when = (i) => Date.now() - i * 864e5 / 2;
  for (let i = 0; i < 60; i++) {
    const button = i % 3 === 2;
    const h0 = { ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: button ? 7 : 1, cards: parse(cards[i % 6]), board: parse(boards[i % 5]), acts: ["f", "f", "f", "f", "f", "r4", "f", "c", "x", "b5", "c", "x", "b14", i % 2 ? "f" : "c"] };
    if (h0.cards.some((c) => h0.board.includes(c))) h0.board = parse("Jc9d5c2d");
    const x = toHistory(h0, { id: "t" + i, when: when(i) });
    hands.push(x);
    const h = fromHistory(x).hand;
    const face = { acts: [{ t: "f" }, { t: "c", to: 5 }, { t: "r", to: 16 }], f: [0.9, 0.03, 0.07], e: [0, -1.6, -2.4] };
    const free = { acts: [{ t: "x" }, { t: "b", to: 5 }], f: [0.6, 0.4], e: [2, 2], call: 0 };
    const spot = (at, i, grade, more) => ({ at, from: "solver", i, g: grade, pot: 9, call: 5, m: 0.005, exploit: 0.0002, why: "", ...more });
    const flop = i % 5 === 0 ? g("mistake", 0.4 + i / 20) : i % 5 === 1 ? g("unsure", null) : g("best", 0);
    if (i !== 59) store.put("meta", "hs-Enteredbyyout" + i, { kind: "solved", v, over: true, of: JSON.stringify([h.n, h.hero, h.cards, h.board, h.acts, h.stacks.map((q) => Math.round(q * 100))]), spots: button
      ? [spot(9, 1, flop, free), spot(12, 1, i % 4 ? g("best", 0) : g("blunder", 3.2), free)]
      : [spot(8, 0, g("best", 0), free), spot(10, 1, flop, face), spot(11, 0, g("best", 0), free), spot(13, i % 2 ? 0 : 1, g("best", 0), { acts: [{ t: "f" }, { t: "c", to: 14 }], f: [0.5, 0.5], e: [0, 0] })] });
  }
  for (let i = 0; i < 12; i++) hands.push({ ...toHistory({ ...blank({ n: 6, sb: 0.05, bb: 0.1 }), hero: 3, cards: parse("7c2d"), board: [], acts: ["f", "f", "f", "f", "f"] }, { id: "s" + i, when: when(40 + i) }), site: "PokerStars" });
  for (let i = 0; i < hands.length; i += 40) store.put("meta", "hh-test" + i, { kind: "hands", created: 1, hands: hands.slice(i, i + 40) });
  store.put("sessions", "pr1", { start: Date.now() - 9e6, drill: "vs-cbet", mode: "drill", hands: Array.from({ length: 6 }, (_, i) => ({ t: Date.now() - 9e6 + i * 6e4, k: "btn-bb-Kd8c5h|0.1", d: "vs-cbet", s: 1, c: parse(cards[i]), b: parse("Kd8c5h"), p: "BB", a: i % 2, acts: ["f", "c", "r12"], f: [5, 88, 7], e: [0, 1.4, 1.1], g: i % 2 ? "best" : "mistake", l: i % 2 ? 0 : 1.4, pot: 8, tc: 3, off: 0.001, n: "BB vs BTN, raised pot" })) });
});
(async () => {
  const b = await pw[ENGINE].launch();
  const { list: more } = await import("../flops/listed.mjs"); // the pots a drill can be offered for
  const errs = [];
  for (const [width, height, theme] of [[360, 740, "dark"], [390, 844, "dark"], [1440, 900, "dark"], [390, 844, "light"], [1440, 900, "light"]].filter((x) => !process.env.ONLY || process.env.ONLY === x[0] + x[2])) {
    const ctx = await b.newContext({ viewport: { width, height }, hasTouch: width < 760, deviceScaleFactor: 2 });
    await ctx.addInitScript((t) => {
      localStorage.setItem("pokey-theme", t);
      if (!localStorage["pokey:meta:settings"]) localStorage["pokey:meta:settings"] = JSON.stringify({ theme: t, game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 });
    }, theme);
    await ctx.route("**/data/flops/index.json*", async (r) => r.fulfill({ json: [...entries(await (await r.fetch()).json()), ...more] }));
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack || String(e)));
    const at = `${ENGINE} ${width} ${theme}: `;
    const shot = async (n, full = true) => SHOTS && (await p.waitForTimeout(350), await p.screenshot({ path: `${SHOTS}/${n}-${ENGINE}-${width}-${theme}.png`, fullPage: full }));
    const fitsPage = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
    const count = () => p.locator(".hands .hand-row").count();
    const said = () => p.innerText(".hf-said");
    const chip = (group, t) => p.locator(`.hf-body [aria-label="${group}"] .chip-btn`, { hasText: new RegExp(`^${t}$`) }).click();
    const openIt = () => p.evaluate(() => import("/js/app.js").then((m) => m.go("more", { page: "hands" })));

    await p.goto(url + "#more");
    await p.waitForSelector(".mo-hands");
    await seed(p);
    await openIt();
    await p.waitForSelector(".hands .hh-badge");
    ok((await count()) === (await p.evaluate(() => (innerWidth < 760 ? 15 : 40))) && (await p.locator(".hf-on").isHidden()) && /72/.test(await p.innerText(".hh-sum")), at + "all hands to begin with, nothing set");
    await shot("find-all");
    // What the player asked for: big blind calls, single raised, a mistake on the flop, costliest first.
    await p.click(".hf-open");
    await p.waitForSelector(".hf-body");
    await shot("find-sheet", false);
    await chip("Your seat", "BB");
    await chip("What you did before the flop", "Called a raise");
    await chip("Pot", "Single raised");
    await chip("Where it went wrong", "Flop");
    const small = await p.evaluate(() => [...document.querySelectorAll(".hf-body button,.hf-body input,.hf-foot button")].filter((x) => x.offsetHeight < 43.5).map((x) => x.outerHTML.slice(0, 80) + x.offsetHeight));
    ok(!small.length && (await p.evaluate(() => { const x = document.querySelector(".hf-body"); return x.scrollWidth <= x.clientWidth; })), at + "everything in the filter can be tapped and fits " + small.slice(0, 3));
    const button = await p.innerText(".hf-foot .main");
    await p.locator(".hf-body").evaluate((x) => (x.scrollTop = x.scrollHeight / 2.6));
    await shot("find-sheet-2", false);
    await p.click(".hf-foot .main");
    await p.selectOption(".hf-bar select", "cost");
    await p.waitForSelector(".hf-cost");
    const costs = (await p.locator(".hf-cost").allInnerTexts()).map((t) => parseFloat(t.replace(/[^\d.]/g, "")));
    const badges = await p.locator(".hands .hh-badge").allInnerTexts();
    ok(costs.length > 3 && costs.every((c, i) => !i || c <= costs[i - 1]) && badges.every((t) => /^Flop: mistake$/i.test(t)), at + `costliest first: ${costs.join(" ")}`);
    ok(button === `Show ${costs.length} hands` && (await said()).startsWith(`${costs.length} of 72 hands, costliest mistake first`), at + "it says how many: " + (await said()));
    ok((await p.locator(".hf-part-on").allInnerTexts()).join() === "Big blind,You called a raise,Single raised pot,Wrong on the flop", at + "and what is set");
    await p.waitForSelector(".hf-line .link-slot .btn");
    ok(/Practise: Facing a flop bet/.test(await p.innerText(".hf-line .link-slot")), at + "with the drill for it");
    ok(await fitsPage(), at + "the result fits");
    await shot("find-result");
    // To the hand and back to the same place.
    const third = p.locator(".hf-row").nth(2);
    const key = await third.getAttribute("data-key");
    await third.locator(".hand-row").click();
    await p.waitForSelector(".hh-after .judged .hh-grade");
    await p.waitForSelector(".hh-tags .chip-btn");
    await shot("find-hand");
    await p.click(".hh-bar .back");
    await p.waitForFunction((k) => document.activeElement?.closest(".hf-row")?.dataset.key === k, key);
    ok((await said()).startsWith(`${costs.length} of`), at + "the way back leads to the same list and row");
    // Tags: one that is offered, one of their own with letters that must stay letters.
    await third.locator(".hf-dots").click();
    await third.locator(".hf-tags .chip-btn", { hasText: "Tough spot" }).click();
    await third.locator(".hf-own input").fill("<img src=x onerror=alert(1)>");
    await third.locator(".hf-own .btn").click();
    ok((await third.locator(".hh-sub .hf-tag").allInnerTexts()).join() === "Tough spot,<img src=x onerror=alert" && !(await third.locator(".hh-sub img").count()), at + "tags are on the row, as plain letters");
    await p.waitForTimeout(200);
    ok((await third.locator(".hf-under .wrap .btn").count()) >= 3 && (await fitsPage()), at + "the hand, the tutor and a drill: " + (await third.locator(".hf-under > .wrap .btn").allInnerTexts()).join(", "));
    await shot("find-actions");
    await p.reload();
    await p.waitForSelector(".hf-bar, .mo-hands");
    if (!(await p.locator(".hf-bar").count())) await openIt();
    await p.waitForSelector(".hands .hh-badge");
    await p.click(".hf-open");
    await chip("Your tags", "Tough spot");
    await p.click(".hf-foot .main");
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === 1);
    ok(true, at + "tags are kept and find the hand again");
    await p.locator(".hf-part-on").click();
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === (innerWidth < 760 ? 15 : 40));
    ok(await p.locator(".hf-on").isHidden(), at + "one tap takes it away");
    // Mistakes at a tap; close and ungraded ones are not among them.
    await p.click(".hf-bar .chip-btn");
    await p.waitForSelector(".hf-part-on");
    await p.waitForSelector(".hf-note:not([hidden])");
    const all = await p.locator(".hands .hh-badge").allInnerTexts();
    ok(all.length > 5 && all.every((t) => /inaccuracy|mistake|blunder/i.test(t)) && !all.some((t) => /close|uncertain|not sure/i.test(t)), at + "only mistakes: " + [...new Set(all)].join(", "));
    ok(/no answer after the flop yet/.test(await p.innerText(".hf-note")), at + "a hand that was not worked out is named: " + (await p.innerText(".hf-note")).split("\n")[0]);
    await shot("find-mistakes", false);
    // Practice answers.
    await p.click(".hf-open");
    await p.click(".hf-foot .btn.quiet");
    await chip("Where the hand is from", "Practice and Play");
    await p.click(".hf-foot .main");
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === 6);
    await p.locator(".hands .hand-row").last().click();
    await p.waitForSelector(".hf-was .mix");
    ok(/You chose to fold\. The solver would call/.test(await p.innerText(".hf-was")) && /Play it again/.test(await p.innerText(".hf-row.open .hf-under")) && !(await p.locator(".hh > div:last-child .btn", { hasText: "Delete" }).count()), at + "practice answers open in the list, and cannot be deleted here");
    await shot("find-practice");
    // A wrong word, a filter nothing fits.
    await p.click(".hf-open");
    await p.fill(".hf-body input[type=text]", "KJz");
    ok(/Write hands like/.test(await p.innerText(".hf-err")), at + "a hand that is none is said to be none");
    await p.fill(".hf-body input[type=text]", "32o");
    ok((await p.innerText(".hf-foot .main")) === "No hand fits", at + "it says so before one looks");
    await p.keyboard.press("Escape");
    await p.waitForSelector(".hh-none");
    await p.click(".hf-on .btn");
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === (innerWidth < 760 ? 15 : 40));
    // Deleting takes what is shown and nothing else.
    await p.click(".hf-open");
    await chip("Where the hand is from", "From a poker site");
    await p.click(".hf-foot .main");
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === 12);
    await p.locator(".btn", { hasText: "Delete these 12 of your hands" }).click();
    ok(/Delete 12 hands from your account\? The others stay\./.test(await p.innerText(".hh")), at + "it asks first");
    await p.locator(".btn", { hasText: "Delete them" }).click();
    await p.waitForFunction(() => document.querySelectorAll(".hands .hand-row").length === (innerWidth < 760 ? 15 : 40));
    const left = await p.evaluate(() => import("/js/own-hands.js").then((m) => m.kept().map((x) => x.site)));
    ok(left.length === 60 && !left.includes("PokerStars"), at + "the other hands stay");
    await ctx.close();
  }
  // Room: past the most, and in a browser that is full, the player is told and nothing that was kept goes.
  const { many } = await import("./many-hands.mjs");
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errs.push(e.stack || String(e)));
  await p.goto(url + "#more");
  await p.waitForSelector(".mo-hands");
  const r = await p.evaluate(async (full) => {
    const [store, { keepOwn, dropHands, MOST }, { kept, keyOf }, { blank }, T] = await Promise.all(["store.js", "handhistory.js", "own-hands.js", "hand.js", "hand-tags.js"].map((f) => import("/js/" + f)));
    const toast = () => document.body.innerText.match(/Only 2,000 hands are kept|no room left/)?.[0] || "";
    const one = () => keepOwn({ ...blank({ n: 8, live: true }), hero: 1, cards: [40, 45], acts: ["f", "f", "f", "f", "f", "f", "f"] }, { session: "" });
    for (let i = 0; i < full.length; i += 40) store.put("meta", "hh-f" + i, { kind: "hands", created: 1, later: "x", hands: full.slice(i, i + 40) });
    const o = { most: MOST, before: kept().length, key: one(), after: kept().length, said: toast() };
    const gone = kept().slice(3, 9).map(keyOf);
    T.setTags(gone[0], ["Bluff"]);
    dropHands(gone);
    Object.assign(o, { left: kept().length, still: kept().some((x) => gone.includes(keyOf(x))), field: store.get("meta", "hh-f0").later, tags: T.tagsOf(gone[0]).length });
    for (const size of [50000, 1000, 20]) for (let i = 0; i < 400; i++) try { localStorage["fill" + size + i] = "x".repeat(size); } catch { break; }
    document.querySelectorAll(".toast").forEach((x) => x.remove());
    o.last = one();
    o.lastHere = kept().some((x) => keyOf(x) === o.last);
    o.lastSaid = toast();
    o.disk = Object.keys(localStorage).filter((k) => /:hh-/.test(k)).reduce((t, k) => t + JSON.parse(localStorage[k]).hands.length, 0);
    return o;
  }, many(2000));
  ok(r.most === 2000 && r.before === 2000 && r.key === "" && r.after === 2000 && /Only 2,000/.test(r.said), "past 2,000 it says so and keeps the ones that are there");
  ok(r.left === 1994 && !r.still && r.field === "x" && r.tags === 0, "deleting some takes them, their tags and nothing else");
  ok(r.last && r.lastHere && /no room left/.test(r.lastSaid) && r.disk === 1994, "a full browser: the hand just told stays for the visit, it says so, and all others are still stored: " + JSON.stringify(r));
  await p.evaluate(async () => {
    for (const k of Object.keys(localStorage)) if (k.startsWith("fill")) localStorage.removeItem(k);
    (await import("/js/app.js")).go("more", { page: "hands" });
  });
  await p.waitForSelector(".hh-sum .bignums");
  ok(true, "the list opens with all of them");
  await ctx.close();
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => (console.error(String(e.stack || e).slice(0, 1200)), process.exit(1)));

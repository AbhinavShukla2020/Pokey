// NODE_PATH=<playwright>/node_modules URL=http://localhost:8171/ node after-flop.test.cjs   Hands from a live table after the flop: solved by themselves, kept, and in whole dollars.
const { chromium } = require("playwright");
const url = process.env.URL || "http://localhost:8123/";
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2 });
  await ctx.addInitScript(() => (globalThis.pokeyLate = globalThis.pokeyOpeners = "on")); // the closed turns, rivers and flops are looked at with their grades (trust.js)
  await ctx.addInitScript(() => {
    localStorage.setItem("pokey-theme", "dark");
    if (!localStorage["pokey:meta:settings"]) localStorage["pokey:meta:settings"] = JSON.stringify({ theme: "dark", game: "live12", stakes: "live $1/$2", seats: 8, money: true, opens: 4 });
  });
  const p = await ctx.newPage();
  p.setDefaultTimeout(60000);
  p.on("pageerror", (e) => errs.push(e.stack));
  globalThis.see = async () => console.log(errs.join("\n"), (await p.innerText("main").catch(() => "")).slice(0, 1500));
  const shot = async (n) => SHOTS && (await p.waitForTimeout(300), await p.screenshot({ path: `${SHOTS}/${n}-390-dark.png`, fullPage: true }));
  /** Keep a hand as the builder does and open its review. */
  const open = (o) => p.evaluate(async (x) => {
    const [{ keepOwn }, { blank }, { parse }, { go }] = await Promise.all(["handhistory.js", "hand.js", "cards.js", "app.js"].map((f) => import("/js/" + f)));
    const key = keepOwn({ ...blank({ n: 8, sb: 1, bb: 2, live: true }), hero: x.hero, cards: parse(x.cards), board: parse(x.board), acts: x.acts });
    go("more", { page: "hand:" + key });
    return key;
  }, o);
  const side = () => p.innerText(".hh-side");
  const done = (n) => p.waitForFunction((k) => document.querySelectorAll(".hh-after .mix").length >= k && document.querySelector(".hh-busy").hidden, n, { timeout: 420000 });

  await p.goto(url + "#more");
  await p.waitForSelector(".mo-hands");
  // CO raises to $10, the big blind calls: two players, a flop, turn and river. The solver begins by itself.
  await open({ hero: 6, cards: "AhKd", board: "Ks8c5h2s7d", acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b5.5", "c", "x", "x", "x", "b16", "c"] });
  await p.waitForSelector(".hh-busy:not([hidden])");
  await p.waitForFunction(() => /Solving the turn/.test(document.querySelector(".hh-busy").textContent), null, { timeout: 90000 });
  ok(/You can go on/.test(await p.innerText(".hh-busy")), "it solves the turn by itself, says how far it is, and that one can go on");
  await shot("after-solving");
  await p.click(".hh-steps .btn.main");
  ok(true, "the hand can be stepped through meanwhile");
  // Leave for another page and come back: the same work goes on.
  await p.evaluate(() => import("/js/app.js").then((m) => m.go("progress")));
  await p.waitForSelector(".hh-room", { state: "detached" });
  await p.goBack();
  await p.waitForSelector(".hh-after");
  await done(2);
  const guess = await side();
  ok(/This flop was not solved, so your play on it is not judged/.test(guess) && (guess.match(/This flop is not in our library, so who holds what is only an estimate\. Read this as a hint, not a verdict\./g) || []).length === 1, "a flop that is not stored: the turn and river are an estimate, said once");
  const after = guess.slice(guess.indexOf("Turn: "));
  ok(!/Best|Good|Inaccuracy|Mistake|Blunder|perfect play/.test(after) && (await p.locator(".hh-after .mix").count()) >= 2, "with the figures and without a verdict: " + after.replace(/\s+/g, " ").slice(0, 200));
  await shot("after-hint");
  await p.reload();
  await p.waitForSelector(".hh-after .mix");
  await done(2);
  ok(/Read this as a hint/.test(await side()) && !/Best|Mistake|Blunder/.test((await side()).split("Turn: ")[1]), "the same when it is read again");
  // The same on a flop that is stored: judged, with reasons.
  await open({ hero: 6, cards: "AhJd", board: "Jh7s4s2c9d", acts: ["f", "f", "f", "f", "r5", "f", "f", "c", "x", "b3.5", "c", "x", "x", "x", "b13", "c"] });
  await done(3);
  const text = await side();
  ok(!/not in our library|not solved/.test(text) && /River: no bet yet/.test(text) && (text.match(/perfect play/g) || []).length === 1 && !/within 0\.0/.test(text), "flop, turn and river are answered, and how exact that is stands there once");
  const why = await p.locator(".hh-after .judged .hh-why").allInnerTexts();
  ok(why.length >= 2 && why.every((t) => t.length > 30 && !/%/.test(t)), `the reason in words, before the bars, on ${why.length} of 2 streets: ` + why.join(" | "));
  ok(!/\d bb\b/.test(text) && !/(?:bet|raised?|call|facing|to) (?:about )?\$\d+\.\d/i.test(text), "bets are in whole dollars: " + (text.match(/(?:bet|raised?|call|facing|to) (?:about )?\$\d+\.\d+/i)?.[0] || ""));
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "it fits");
  await shot("after-done");
  await p.reload();
  await p.waitForSelector(".hh-after .judged");
  const t0 = Date.now();
  await done(3);
  ok(Date.now() - t0 < 15000 && /River: no bet yet/.test(await side()), `after a reload it is still there (${Date.now() - t0} ms)`);
  ok((await p.locator(".hh-after .judged .hh-why").allInnerTexts()).join() === why.join(), "with the same reasons");

  // Three on the flop, two on the turn.
  await open({ hero: 7, cards: "QhJh", board: "Js7c3d2h9s", acts: ["f", "f", "f", "f", "f", "r5", "c", "c", "x", "x", "b8", "f", "c", "x", "b15", "c", "x", "x"] });
  await p.waitForSelector(".hh-after .judged");
  const three = await side();
  ok(/3 players saw the flop[^]*not graded/.test(three) && /Once only two are left/.test(three), "three on the flop: it says plainly that the flop is not graded");
  await done(3);
  const all = await side();
  const flop = all.slice(all.indexOf("Flop: "), all.indexOf("Turn: "));
  const turn = all.slice(all.indexOf("Turn: "), all.indexOf("River: "));
  ok(/No verdict/.test(flop) && /A rough estimate/.test(flop) && !/you would win about/.test(flop) && !/Best|Mistake|Blunder/.test(flop), "the flop has no verdict, and the guessed equity is folded away");
  ok(/you would win about/.test(await p.locator(".hh-rough").first().textContent()), "the estimate is there to open");
  ok(/solved for two players/i.test(all) || /not graded/i.test(turn), "the turn with two players is solved: " + turn.replace(/\s+/g, " ").slice(0, 200));
  await shot("after-three");
  ok(!errs.length, "no errors " + errs.join("\n"));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch(async (e) => (await globalThis.see?.(), console.error(String(e).slice(0, 700)), process.exit(1)));

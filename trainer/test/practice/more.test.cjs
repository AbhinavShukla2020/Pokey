// NODE_PATH=<playwright>/node_modules node more.test.cjs   The daily session, hands played on, answers without sizes,
// questions about ranges and drills built by hand. SHOTS=<folder> keeps pictures, light and dark, phone and computer.
const { chromium } = require("playwright");
const { fake } = require("./fake-library.cjs");
const url = process.env.URL || "http://localhost:8123/";
const out = process.env.SHOTS;
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

async function main() {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await fake(ctx, url);
  const p = await ctx.newPage();
  const errs = [];
  p.on("console", (m) => m.type() === "error" && !/404|Failed to load|ERR_/.test(m.text()) && errs.push(m.text()));
  p.on("pageerror", (e) => errs.push(e.stack));
  /** One picture for each size and theme of what is on screen now. */
  const shot = async (n) => {
    if (!out) return;
    for (const [w, h] of [[390, 844], [1280, 800]]) for (const t of ["light", "dark"]) {
      await p.setViewportSize({ width: w, height: h });
      await set("theme", t);
      await p.waitForTimeout(150);
      await p.screenshot({ path: `${out}/${n}-${w}-${t}.png` });
    }
    await p.setViewportSize({ width: 390, height: 844 });
    await set("theme", "light");
  };
  const play = (o) => p.evaluate((x) => import("/js/app.js").then((m) => m.go("practice", x)), o);
  const docs = (k) => p.evaluate((x) => import("/js/store.js").then((m) => m.all(x)), k);
  const set = (k, v) => p.evaluate(([x, y]) => import("/js/settings.js").then((m) => m.setSetting(x, y)), [k, v]);
  const ready = (q, ms = 90000) => p.waitForSelector(q, { timeout: ms }).catch(async (e) => {
    console.log("on screen: " + (await p.innerText("main, body")).replace(/\s+/g, " ").slice(0, 900), errs.slice(0, 3));
    throw e;
  });
  const wide = () => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const answers = async () => (await docs("sessions")).reduce((x, s) => x + s.hands.length, 0);
  await p.goto(url + "#practice");
  await ready(".pr-day");
  await set("coach", "ask");

  // Today's session.
  ok(/Today's session/.test(await p.textContent(".pr-day")) && /Common spots to begin with/.test(await p.textContent(".pr-whys")), "the list opens with today's session and says why");
  await shot("list");
  await p.click(".pr-day .btn.main");
  let asks = 0;
  const one = async (i) => {
    await ready(".pr-dock .act, .pr-opts .btn");
    if (await p.$(".pr-opts")) {
      if (!asks++) await shot("question");
      await p.keyboard.press("1");
      await ready(".pr-next");
      if (asks === 1) await shot("question-done");
    } else {
      await p.keyboard.press(i % 3 ? "2" : "1");
      await ready(".pr-next");
    }
  };
  for (let i = 0; i < 6; i++) {
    await one(i);
    await p.keyboard.press("Space");
  }
  await p.waitForTimeout(400);
  await p.evaluate(() => (location.hash = "#home"));
  await p.waitForTimeout(300);
  const today = async () => (await docs("meta")).find((m) => m.id === "daily");
  let day = await today();
  ok(day.done > 2 && day.done <= 6 && day.todo.length === day.size - day.done, `leaving keeps what is done (${day.done} of ${day.size})`);
  await play({});
  await ready(".pr-day");
  ok(/Carry on/.test(await p.textContent(".pr-day")), "and offers to carry on");
  await play({ mode: "daily" });
  await ready(".pr-dock .act, .pr-opts .btn");
  ok((await p.textContent(".pr-stats")).includes(`${day.done} of ${day.size}`), "counting on from where it was");
  // Spots dealt while a flop is being solved come on top of the plan, so go on until the summary.
  for (let i = 6; i < 60; i++) {
    await one(i);
    const last = /summary/i.test(await p.textContent(".pr-next"));
    if (last) ok(true, `the last spot leads to the summary, ${i + 1 - day.size} extra on the way`);
    await p.keyboard.press("Space");
    if (last) break;
  }
  await ready(".pr-work, .co-run");
  day = await today();
  ok(!day.todo.length && day.done === day.size && day.work?.text.length > 20, `one thing to work on: ${day.work?.drill}: ${day.work?.text}`);
  ok(asks === 2, "two questions about whole ranges");
  const said = (await docs("sessions")).flatMap((s) => s.asks || []);
  ok(said.length === 2 && said.every((x) => x.k && x.t && [0, 1].includes(x.ok)), "their answers are stored");
  const keys = (await docs("sessions")).filter((s) => s.mode === "daily").flatMap((s) => s.hands).map((h) => h.k);
  ok(!(await p.evaluate((l) => import("/js/drills.js").then((m) => l.some((k) => m.isWide({ k }))), keys)), "no pots with a 3-bet from a blind");
  await shot("daily-summary");
  await play({});
  await ready(".pr-day");
  ok(/is done/.test(await p.textContent(".pr-day")), "the list says the session is done");

  // A flop decision goes on to the river, for who asks for that: by itself it is off while turns have no grade.
  await set("playOn", true);
  await play({ spec: { name: "Raised flops", street: "flop", pot: ["raised"], facing: "bet" } });
  for (let tries = 0; ; tries++) {
    await ready(".pr-dock .act");
    await p.keyboard.press("c");
    await ready(".pr-next");
    if (/Play on/.test(await p.textContent(".pr-next"))) break;
    if (tries > 5) throw new Error("no hand to play on");
    await p.keyboard.press("Space");
  }
  await shot("play-on");
  const before = await answers();
  const spots = await p.textContent(".pr-stats");
  const t0 = Date.now();
  await p.keyboard.press("Space");
  let streets = 0;
  for (let k = 0; k < 10; k++) {
    await ready(".pr-dock .act, .pr-review");
    if (await p.$(".pr-review")) break;
    if (!streets++) {
      console.log(`     the turn came after ${Date.now() - t0} ms`);
      await shot("turn");
    }
    await p.keyboard.press("c");
    await ready(".pr-next");
    await p.keyboard.press("Space");
  }
  await ready(".pr-review");
  const rows = (await p.$$(".pr-review .pr-list button")).length;
  ok(streets > 0 && rows >= 2, `the hand is looked at as a whole, ${rows} decisions`);
  ok((await answers()) > before, "every street is graded and stored");
  ok((await p.textContent(".pr-stats")).match(/\d+ spots?/)[0] === spots.match(/\d+ spots?/)[0], "and it counts as one spot");
  await shot("hand-review");
  await p.keyboard.press("Space");
  await ready(".pr-dock .act");
  ok(true, "then comes the next spot");

  // Answers without sizes.
  await set("simple", true);
  await play({ drill: "cbet-ip" });
  for (let i = 0; i < 6; i++) {
    await ready(".pr-dock .act");
    if (/Check/.test(await p.textContent(".pr-dock"))) break;
    await p.keyboard.press("1"); // a decision before the flop while this one is being solved
    await ready(".pr-next");
    await p.keyboard.press("Space");
  }
  ok((await p.$$eval(".pr-dock .act", (l) => l.map((x) => x.firstChild.textContent))).join() === "Check,Bet", "check or bet, no sizes");
  await shot("simple");
  await p.keyboard.press("2");
  await ready(".pr-next");
  ok((await p.$$(".told .tell")).length === 2, "the answer is shown the same way");
  await shot("simple-done");
  const last = (await docs("sessions")).sort((x, y) => y.start - x.start)[0].hands.pop();
  ok(last.sm === 1 && last.acts.length > 2, "stored with the full choices");
  await p.click(".pr-bar [aria-label='Practice settings']");
  await shot("menu");
  await set("simple", false);

  // Sure and not sure.
  await set("askConfidence", true);
  await play({ drill: "open" });
  for (let i = 0; i < 25; i++) {
    await ready(".pr-dock .act");
    await p.keyboard.press(i % 2 ? "r" : "f");
    await p.click("text=Not sure");
    await ready(".pr-next");
    if (/not sure/.test(await p.textContent(".pr-side"))) break;
    await p.keyboard.press("Space");
  }
  ok((await docs("cards")).some((c) => c.box === 1 && c.attempt.conf === "unsure"), "right but not sure comes back in three days");
  await set("askConfidence", false);

  // Questions on their own.
  await play({ mode: "ranges" });
  let fits = true;
  let bluff = false;
  for (let i = 0; i < 6; i++) {
    await ready(".pr-opts .btn");
    fits &&= await wide();
    if (!bluff && (bluff = !!(await p.$(".pr-opts.four")))) await shot("question-bluff");
    await p.keyboard.press("2");
    await ready(".pr-next");
    if (i < 5) await p.keyboard.press("Space");
  }
  ok(fits, "questions fit a phone");
  await p.click(".pr-end");
  ok(/of 6/.test(await p.textContent(".pr-sum")), "six questions make a summary");

  // A drill of one's own.
  await play({});
  await ready(".pr-day");
  // The number of seats is one choice, however many buttons it is made of, and so is what Endless deals.
  // The playbook in the heading is a look-up, not a way to practise.
  // The day's own panel stands above the list; once the day is done it has two buttons for what comes next.
  const choices = await p.locator(".practice button:visible:not(.pr-seatrow button, .pr-endless .seg button, .pr-mybook, .pr-recent button, .pr-day button)").evaluateAll((l) => l.map((x) => x.innerText.replace(/\s+/g, " ").slice(0, 30)));
  ok(choices.length <= 9, `the list opens with a handful of choices${choices.length > 9 ? `: ${choices.join(" | ")}` : ""}`);
  await p.click("text=One kind of decision");
  await p.fill(".pr-find input", "bluff");
  ok((await p.locator(".pr-line").count()) > 1 && (await p.locator(".pr-line", { hasText: "Calling a river bet" }).count()) === 1, "search finds drills in every subject");
  await p.fill(".pr-find input", "");
  await p.click(".pr-goals >> text=Your own drills");
  await p.click(".pr-found >> text=Build a drill");
  await p.fill(".pr-form input[maxlength]", "Big pots");
  await p.click(".pr-form .seg >> text=\"Flop\"");
  const chip = (t) => p.click(`.pr-form .chip-btn >> text="${t}"`);
  // The server of these tests has every kind of spot on. With it the builder only speaks of the blinds' 3-bets; as players have it, it warns.
  const loose = () => p.textContent(".pr-loose");
  await chip("3-bet");
  ok(/from the blinds/.test(await loose()), "with every kind of spot on, pots with a 3-bet from the blinds come with a warning");
  await chip("Raised");
  await chip("3-bet");
  ok((await loose()) === "", "which goes away");
  await chip("Raised");
  await p.evaluate(() => (globalThis.pokeyAllSpots = false));
  await chip("3-bet");
  ok(/not among those we checked most/.test(await loose()), `spots the solver is not sure of come with a warning: "${await loose()}"`);
  await shot("builder");
  await chip("3-bet");
  await chip("4-bet"); // the pot of the stored flop
  await p.click("text=Save and play");
  await p.click("text=Deal them anyway"); // asked first, since Practice deals only sure spots by itself
  await ready(".pr-dock .act", 20000);
  await p.evaluate(() => (globalThis.pokeyAllSpots = true));
  ok((await p.locator(".board .deal").count()) >= 3, "a stored flop is dealt");
  await shot("lead-up");
  await play({});
  await ready(".pr-day");
  ok(await p.$(".pr-line >> text=Big pots"), "the drill is kept, and the subject is still open");
  for (const w of [360, 390, 1280]) {
    await p.setViewportSize({ width: w, height: 800 });
    ok(await wide(), `${w} px: no sideways scroll`);
  }
  ok(!errs.length, "no console errors " + errs.slice(0, 3));
  await b.close();
  process.exit(failed ? 1 : 0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});

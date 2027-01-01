// NODE_PATH=<playwright>/node_modules URL=... node screen.test.cjs   Tables of seven and eight on the real screens, and
// money in Study and Play. Knows both states: charts trained for seven and eight seats, and charts that borrow them from six.
const { chromium } = require("playwright");
const { LINES, put, clashes, clashesAt } = require("./tables.cjs");
const url = process.env.URL || "http://localhost:8123/";
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await chromium.launch();
  const errs = [];
  const open = async (width, height) => {
    const p = await (await b.newContext({ viewport: { width, height } })).newPage();
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url);
    await p.waitForSelector(".su-game");
    p.go = (s, o) => p.evaluate(([x, y]) => import("/js/app.js").then((m) => m.go(x, y)), [s, o]);
    return p;
  };
  const p = await open(390, 844);
  await p.click(".su-game:nth-child(2)"); // Live 2/5
  const big = await p.evaluate(() => import("/js/seats.js").then((m) => m.bigTables()));
  console.log(`     charts for seven and eight seats: ${big ? "trained" : "borrowed"}`);

  await p.go("practice", {});
  await p.waitForSelector(".pr-big");
  await p.click(".pr-door:has-text('Options')");
  await p.waitForFunction((x) => !document.querySelector(".pr-seatrow:not(.pr-which)")?.hidden === x, big);
  ok(true, big ? "the number of players can be chosen" : "no choice of seats that the charts cannot follow");
  await p.click(".pr-door.morerow");
  await p.click(".pr-goals button:has-text('Before the flop')");
  ok(!/Limpers and big opens|Playing against limpers|Squeezing/.test(await p.innerText(".pr-found")), "drills in which nothing is graded are not listed");
  const seats = async (drill, n) => {
    await p.go("practice", { drill });
    await p.waitForSelector(".act", { timeout: 30000 });
    return (await p.locator(".felt .seat").count()) === n;
  };
  ok(await seats("open", big ? 8 : 6), "opening is dealt at the player's table");
  if (big) {
    await p.go("practice", {});
    if (!(await p.isVisible(".pr-seatrow"))) await p.click(".pr-door:has-text('Options')");
    await p.click(".pr-seatrow button:has-text('7')");
    ok(await seats("bb-defend", 7), "seven after choosing seven");
    ok(await seats("big-opens", 7), "the drill for big opens follows too");
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next");
    ok(/\$/.test(await p.innerText(".pr-stage, .felt")), "in dollars");
  }

  // Money in Study and Play.
  await p.go("study", { mode: "preflop", line: ["f", "f", "f", "r2.5"], players: 6 });
  await p.waitForSelector(".board13");
  await p.waitForTimeout(300);
  const study = await p.innerText(".wk.pf");
  ok(/\$13\b/.test(study) && !/(?:Raise to|Pot|to call) \$\d+\.\d/.test(study) && !/\d bb\b/.test(study.replace(/\d+ bb (deep|stacks)/g, "")), "Study writes its amounts in dollars" + (/\d bb\b/.exec(study) ? `: ${/.{20}\d bb\b.{10}/s.exec(study)}` : ""));
  const was = p.viewportSize();
  for (const width of [360, 844, 1000, 1140, 1280]) {
    await p.setViewportSize({ width, height: width === 844 ? 390 : 800 });
    const cut = await p.evaluate(() => [...document.querySelectorAll(".study-bar button, .study-bar select")].filter((e) => e.offsetParent && e.tagName !== "SELECT" && e.scrollWidth > e.clientWidth + 1 || (e.offsetParent && e.parentElement.scrollWidth > e.parentElement.clientWidth + 1)).map((e) => e.textContent.slice(0, 20)));
    ok(!cut.length, `the bar above the chart fits at ${width}` + (cut.length ? `: ${cut}` : ""));
  }
  await p.setViewportSize(was);
  await p.go("play", {});
  await p.waitForSelector(".playlobby");
  await p.waitForFunction((x) => document.querySelectorAll(".playsize-pick button").length === x, big ? 4 : 3);
  ok((await p.locator(".playart .seat").count()) === 8, "Play sets the player's table");
  await p.click(".playsit");
  await p.waitForSelector(".playacts, .nexthand", { timeout: 60000 });
  ok((await p.locator(".playstage .seat").count()) === 8, "and deals it");
  ok(/\$/.test(await p.innerText(".playstage")), "with stacks in dollars");
  if (await p.locator(".playsize input").count()) {
    // Hands are dealt at random: after a raise the least one allowed can be more than $60.
    await p.fill(".playsize input", "60");
    const least = +(/Raise to \$(\d+), the least/.exec(await p.innerText(".playacts"))?.[1] ?? 0);
    const typed = least ? least + 10 : 60;
    if (least) await p.fill(".playsize input", String(typed));
    ok((await p.innerText(".playacts")).includes("$" + typed), `a size typed in dollars is that size ($${typed}): ` + (await p.innerText(".playacts")).replace(/\s+/g, " "));
    await p.locator(".playsize input").blur(); // or the keys below are typed into the box, and nobody plays
  }
  // A whole orbit, with whatever happens in it.
  const t0 = Date.now();
  const orbit = big ? 9 : 3;
  let hands = 0;
  while (hands < orbit && Date.now() - t0 < 150000) {
    await p.waitForSelector(".playacts, .nexthand, .playdock .btn.main.big", { timeout: 60000 });
    if (await p.locator(".nexthand").count()) hands++, await p.keyboard.press("n");
    else if (await p.locator(".playacts").count()) await p.keyboard.press("c");
    else await p.locator(".playdock .btn.main.big").click({ timeout: 2000 }).catch(() => {});
    await p.waitForTimeout(80);
  }
  ok(!(await p.innerText(".playroom")).includes("The table stopped"), "a round is played");
  ok(hands >= orbit, `every hand of it to its end${hands >= orbit ? "" : `: only ${hands} of ${orbit}`}`);
  await p.context().close();

  // Full tables: nothing lies on anything else. The drawing does not depend on the charts, so it is checked in both states.
  for (const [w, h] of [[360, 640], [360, 740], [390, 844], [430, 932], [844, 390], [1280, 800]]) {
    const q = await open(w, h);
    await q.click(".su-game:nth-child(2)");
    for (const money of [true, false]) {
      await q.evaluate((m) => import("/js/settings.js").then((s) => s.setSetting("money", m)), money);
      await q.go("practice", { drill: "open" });
      await q.waitForSelector(".act", { timeout: 30000 });
      const bad = [];
      for (const l of LINES) {
        await put(q, l);
        const r = await clashes(q);
        if (r.out.length || r.small < 13) bad.push(`${l[0]}: ${r.out.join("; ")} ${r.small}`);
      }
      // The words above and below the table wrap as the font and the dealt spot have it, and the table takes what is left. So its height is
      // no fixed one on a phone: every height from the smallest to a tall one.
      if (w < 480) for (const l of LINES) {
        await put(q, l);
        const tall = Array.from({ length: 126 }, (_, i) => 224 + 3 * i); // to 599
        (await clashesAt(q, tall)).forEach((r, i) => (r.out.length || r.small < 13) && bad.push(`${l[0]}, ${tall[i]} px high: ${r.out.join("; ")} ${r.small}`));
      }
      ok(!bad.length, `full tables at ${w} px in ${money ? "dollars" : "big blinds"}${bad.length ? "\n       " + bad.join("\n       ") : ""}`);
    }
    await q.context().close();
  }
  ok(!errs.length, "no errors on the page" + (errs.length ? "\n" + errs.slice(0, 4).join("\n") : ""));
  await b.close();
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

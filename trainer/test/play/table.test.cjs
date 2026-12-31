// NODE_PATH=<playwright>/node_modules URL=... node table.test.cjs   Hands really played in Play on phones, upright and on the side,
// at tables of two to eight. Every table drawn on the way, showdowns included, is looked at: nothing on a bet, the pot, the
// dealer button or a card, nothing cut off, no writing under 13 px, and the page never scrolls sideways.
// SIZES=390x844 SEATS=6,8 HANDS=5 narrow it down, PART=2/4 is a quarter of it, SHOTS=<folder> takes pictures.
const pw = require("playwright");
const { watch, seen } = require("../eight/tables.cjs");
const { choose } = require("../theme/dark.cjs");
const { share } = require("../run/part.cjs");
const { SIZES, SEATS, SHOTS, DARK } = process.env;
const url = process.env.URL || "http://localhost:8123/";
const HANDS = +process.env.HANDS || 4;
const sizes = (SIZES || "360x640,360x740,390x844,430x932,740x360,844x390,932x430").split(",").map((x) => x.split("x").map(Number));
const seats = (SEATS || "2,3,4,5,6,7,8").split(",").map(Number);
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));
(async () => {
  const b = await pw[process.env.ENGINE || "chromium"].launch();
  const errs = [];
  for (const [w, h, n] of share(sizes.flatMap((x) => seats.map((n) => [...x, n])))) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, reducedMotion: "reduce", hasTouch: true, isMobile: true });
    await choose(ctx, DARK);
    // This is about how the table looks, so the bots do not get their time to think (0.65 s and more for each solve). They still play every
    // street, and the player's own answers are solved and told as always. THINK=1 gives them their time.
    if (!process.env.THINK) await ctx.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (m, ...more) {
        if (/^(think|decide)$/.test(m?.req?.do) && m.req.ms > 40) m = { ...m, req: { ...m.req, ms: 40 } };
        return send.call(this, m, ...more);
      };
    });
    const p = await ctx.newPage();
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errs.push(e.stack));
    p.on("console", (m) => m.type() === "error" && !/404|Failed to load/.test(m.text()) && errs.push(m.text()));
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(2)"); // dollars, the longer writing
    // A table of any size, whether or not the lobby offers it.
    await p.evaluate(async (n) => {
      const s = await import("/js/store.js");
      s.put("meta", "play", { v: 1, cfg: { n, kind: "station", fast: false, auto: false, speed: "quick" }, no: 0, button: 0, stats: {}, run: [], sid: null, g: null, players: Array.from({ length: n }, (_, i) => ({ kind: i ? "station" : "you", stack: 10000 })) });
      await (await import("/js/app.js")).go("play");
    }, n);
    await p.waitForSelector(".playstage .felt");
    await watch(p);
    let sized = false;
    // The player's own size, by thumb: chips, slider and the number pad, which must not push the buttons off the screen.
    const size = async () => {
      sized = true;
      const box = p.locator(".playsize input");
      const says = () => p.locator(".playacts .act").last().innerText();
      const inside = () => p.evaluate(() => [...document.querySelectorAll(".playdock button")].filter((e) => e.offsetWidth).every((e) => {
        const r = e.getBoundingClientRect();
        return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && r.height >= 43.5 && r.width >= 43.5;
      }));
      await p.waitForTimeout(400); // for 350 ms after an action the table ignores taps, so that a double tap plays once
      const fits = await inside();
      await box.tap();
      const open = await p.locator(".playpad").isVisible();
      for (const k of ["6", "4"]) await p.locator(".playpad button", { hasText: k }).tap();
      const typed = await says();
      const room = await inside();
      if (SHOTS) await p.screenshot({ path: `${SHOTS}/${w}x${h}-${n}-pad.png` });
      await p.locator(".playpad button[aria-label=Delete]").tap();
      await p.locator(".playpad button", { hasText: "9" }).tap();
      const again = await says();
      await p.tap(".paddone");
      const kept = (await box.inputValue()) === "69" && !(await p.locator(".playpad").isVisible());
      await p.locator(".playslide input[type=range]").evaluate((e) => ((e.value = 1000), e.dispatchEvent(new Event("input"))));
      const most = await says();
      await p.locator(".playsizes .chip-btn").first().tap();
      const good = fits && open && /\$64/.test(typed) && room && /\$69/.test(again) && kept && /All-in/.test(most) && !/All-in/.test(await says());
      ok(good, `${w}x${h}, ${n} seats: a size by pad, slider and chip${good ? "" : ` ${JSON.stringify({ fits, open, typed, room, again, kept, most })}`}`);
    };
    let hands = 0;
    let shows = 0;
    let turns = 0;
    let wide = 0;
    const shot = (name) => SHOTS && p.screenshot({ path: `${SHOTS}/${w}x${h}-${n}-${name}.png` });
    for (let i = 0; hands < HANDS && i < 140; i++) {
      await p.waitForFunction(() => (document.querySelector(".playdock .playacts .act") && document.querySelector(".seat.hero.turn")) || document.querySelector(".playdock .nexthand") || document.querySelector(".playover"));
      wide = Math.max(wide, await p.evaluate(() => document.documentElement.scrollWidth - innerWidth));
      if (await p.locator(".playdock .nexthand").count()) {
        hands++;
        await p.waitForTimeout(120);
        const s = await p.locator(".playstage .theirs .card:not(.back)").count();
        if (s) await shot("showdown" + ++shows);
        else if (hands === 1) await shot("over");
        await p.click(".playdock .nexthand").catch(() => {});
        continue;
      }
      if (!sized && (n === 6 || n === 2) && (await p.locator(".playslide").count()) && (await p.locator(".playsizes .chip-btn").count()) > 2) await size();
      if (++turns < 4 || turns % 4 === 0) await shot("turn" + turns);
      // Raise now and then, so that large sums come up; otherwise go along.
      const acts = p.locator(".playdock .playacts .act");
      const raise = turns % 5 === 2 && (await acts.count()) === 3 && !/All-in/.test(await acts.nth(2).innerText());
      await (raise ? acts.nth(2) : acts.filter({ hasText: /call|check/i }).first()).click({ timeout: 3000 }).catch(() => {});
      await p.waitForTimeout(30);
    }
    const r = await seen(p);
    const bad = Object.entries(r.faults).map(([k, v]) => `${k} (${v})`);
    ok(hands === HANDS && r.tables > 8 && !bad.length && wide <= 0, `${w}x${h}, ${n} seats: ${hands} hands, ${shows} showdowns, ${r.tables} tables looked at${wide > 0 ? `, ${wide} px wide` : ""}${bad.length ? "\n       " + bad.join("\n       ") : ""}`);
    await ctx.close();
  }
  ok(!errs.length, "no errors on the page" + (errs.length ? "\n" + errs.slice(0, 4).join("\n") : ""));
  await b.close();
  console.log(failed ? `${failed} failed` : "all good");
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

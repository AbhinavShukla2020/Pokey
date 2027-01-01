// NODE_PATH=<playwright>/node_modules URL=... node bets.test.cjs   Bets of every length on tables of every size: two to eight seats, the player in
// each of them, every combination of who has bet, with and without a board, asked and answered. No chips, cards, plates, board or pot may lie on
// another, in Practice before and after the answer and at the table against bots. Each combination gets three of the twelve pairs of amount and board, in turn; FULL=1 gives it all twelve. SIZES="390x844,360x640" picks
// the screens, ENGINE=webkit the browser.
const { chromium, webkit } = require("playwright");
const { look } = require("./tables.cjs");
const { share } = require("../run/part.cjs");
const url = process.env.URL || "http://localhost:8123/";
const SCREENS = (process.env.SIZES || "360x740,390x844,430x932,844x390,1280x800").split(",").map((x) => x.split("x").map(Number));
let failed = 0;
const ok = (x, what) => (x ? console.log("ok   " + what) : (failed++, console.log("FAIL " + what)));

const run = async ([look, every]) => {
  const find = (0, eval)(`(${look})`);
  const [{ SEATS }, T, { writer }] = await Promise.all(["model", "table", "table-money"].map((f) => import(`/js/${f}.js`)));
  const AMOUNTS = [["short", (i) => [2.5, 1, 8, 3][i % 4], writer(0)], ["long", (i) => [102.5, 127.5, 110.5][i % 3], writer(0)], ["dollars", (i) => [250, 400][i % 2], writer(5, null, { sb: 2, bb: 5 })], ["cents", (i) => [68.75, 52.25][i % 2], writer(0.25)]];
  const pairs = [0, 3, 5].flatMap((cards) => AMOUNTS.map((a) => [cards, a]));
  let el = document.querySelector(".playstage .felt, .pr-stage .felt");
  const put = (d, num) => { const next = T.pokerTable(d, { num, deal: true }); el.replaceWith(next); el = next; };
  const faults = [];
  let tables = 0, k = 0;
  for (let n = 2; n <= 8; n++) for (let me = 0; me < n; me++) for (let set = 0; set < 2 ** n; set++) {
    k += 5; // 5 and 12 share no factor, so every pair has its turn
    for (let j = 0; j < pairs.length; j += every) {
      const [cards, [name, amount, unit]] = pairs[(k + j) % pairs.length];
      const seats = SEATS[n].map((s, i) => ({ name: s, bet: (set >> i) & 1 ? amount(i) : 0, stack: name === "short" ? 97.5 : 397.5, button: i === (n === 2 ? 0 : n - 1), folded: false, hero: i === me }));
      put({ street: cards ? cards - 2 : 0, board: [3, 17, 33, 40, 8].slice(0, cards), pot: 12.5 + seats.reduce((a, s) => a + s.bet, 0), hero: { seat: me, cards: [51, 46] }, seats }, unit.num);
      T.settle(el);
      tables++;
      const { out } = find();
      if (out.length) faults.push(`${n} seats, ${SEATS[n][me]}, bets ${set.toString(2).padStart(n, "0")}, ${cards} cards, ${name}: ${out[0]}`);
    }
  }
  // And nobody has to ask for it: a table that is put on the screen sorts itself out before it is seen.
  const seats = SEATS[8].map((s, i) => ({ name: s, bet: 127.5, stack: 397.5, button: i === 7, folded: false, hero: i === 7 }));
  put({ street: 0, board: [], pot: 1000, hero: { seat: 7, cards: [51, 46] }, seats }, writer(0).num);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  return { tables, faults, alone: find().out };
};

(async () => {
  const b = await (process.env.ENGINE === "webkit" ? webkit : chromium).launch();
  for (const [width, height] of share(SCREENS)) {
    const p = await (await b.newContext({ viewport: { width, height }, reducedMotion: "reduce" })).newPage();
    p.setDefaultTimeout(60000);
    await p.goto(url);
    await p.waitForSelector(".su-game");
    await p.click(".su-game:nth-child(2)");
    await p.evaluate(() => import("/js/settings.js").then((m) => (m.setSetting("playOut", false), m.setSetting("coach", "ask"))));
    await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "open" })).then(() => 0));
    await p.waitForSelector(".pr-dock .act");
    await p.waitForTimeout(500);
    for (const state of (process.env.STATES || "asked,answered,bots").split(",")) {
      if (state === "bots") {
        await p.evaluate(() => import("/js/app.js").then((m) => m.go("play", {})).then(() => 0));
        await p.click(".playsit");
        await p.waitForSelector(".playacts, .nexthand");
        await p.waitForTimeout(800);
      }
      if (state === "answered") {
        await p.evaluate(() => import("/js/app.js").then((m) => m.go("practice", { drill: "bb-defend" })).then(() => 0));
        await p.waitForSelector(".pr-dock .act");
        await p.waitForTimeout(500);
        await p.keyboard.press("1");
        await p.waitForSelector(".pr-next");
        await p.waitForTimeout(500);
      }
      const r = await p.evaluate(run, [String(look), process.env.FULL ? 1 : 4]);
      ok(!r.faults.length, `${width}x${height} ${state}: nothing overlaps on ${r.tables} tables${r.faults.length ? `, ${r.faults.length} faults: ${r.faults.slice(0, 5).join(" | ")}` : ""}`);
      ok(!r.alone.length, `${width}x${height} ${state}: a table with eight bets sorts itself out ${r.alone.join("; ")}`);
    }
    await p.context().close();
  }
  await b.close();
  console.log(failed ? `${failed} failed` : "all passed");
  process.exit(failed ? 1 : 0);
})();

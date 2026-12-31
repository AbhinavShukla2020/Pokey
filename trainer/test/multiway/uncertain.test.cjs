// NODE_PATH=<playwright>/node_modules APP=http://localhost:PORT/ node uncertain.test.cjs [folder for pictures]
// Pots with three or more players in Practice: an answer closer than the solution can tell is "Uncertain", the text says why in one
// sentence, and nothing is graded where DOUBT (multiway-lib.js) has no line: flops with three or four players, limped pots,
// a bet to answer or none. A stored turn with three players has no answer to grade at all: it says so and names the plays, and practice cannot ask it.
const { chromium } = require("playwright");
const url = process.env.APP || process.env.URL || "http://localhost:8123/";
const dir = process.argv[2];
let bad = 0;
const ok = (x, t) => (console.log(`${x ? "ok  " : "FAIL"} ${t}`), x || bad++);
const FLOP = /Uncertain: with three players on the flop, our solution is too rough to say which choice is right\. It would/;
const CASES = [
  ["close", "co-btn-bb-Kd8c5h", "2.0.0", 3, /Too close to call: .* With three players on the river, this solution cannot tell differences under [\d.]+ bb/],
  ["four", "co-btn-sb-bb-Kd8c5h", "0", 4, /Uncertain: with four players on the flop, our solution is too rough to say which choice is right\. It would|With four players on the flop, this solution cannot tell/],
  ["three", "btn-sb-bb-Kd8c5h", "0.0.0", 3, FLOP],
  ["limped", "limp3-Kd8c5h", "0", 3, FLOP],
  ["facing", "btn-sb-bb-Kd8c5h", "0.0.0.1", 3, FLOP],
];
(async () => {
  const b = await chromium.launch();
  for (const [name, id, place, many, text] of CASES) for (const [width, height, theme] of [[390, 844, "light"], [1280, 800, "dark"]]) {
    const p = await b.newPage({ viewport: { width, height }, colorScheme: theme });
    p.on("pageerror", (e) => ok(false, e.message));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    const found = await p.evaluate(async ([id, place, dark]) => {
      if (dark) document.documentElement.dataset.theme = "dark";
      (await import("/js/settings.js")).setSetting("playOut", false);
      const [D, L, W, M, C] = await Promise.all(["drills", "multiway-lib", "multiway", "model", "cards"].map((f) => import(`/js/${f}.js`)));
      const v = (await L.openPot(id)).place(place);
      const top = Math.max(...v.reach[v.p]);
      const c = [...v.hands].find(([c, x]) => v.reach[v.p][c] > top / 2 && !W.gradable(v, x) && x.ev.every((e) => Number.isFinite(e)))?.[0];
      if (c === undefined) return null;
      const make = async () => W.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-bet" });
      D.drill("mw-bet").make = make;
      const d = await make();
      const i = d.ev.indexOf(Math.max(...d.ev));
      (await import("/js/app.js")).go("practice", { drill: "mw-bet" });
      return { many: v.many, grade: M.grade(d, i).grade, key: d.acts[i].t };
    }, [id, place, theme === "dark"]);
    ok(found?.many === many && found.grade === "unsure", `${name}: such a hand is there, and uncertain (${JSON.stringify(found)})`);
    await p.waitForFunction(() => document.querySelector(".pr-dock .act") && !document.querySelector(".pr-next"), null, { timeout: 60000 });
    await p.waitForTimeout(400);
    await p.keyboard.press("1");
    await p.waitForSelector(".pr-next", { timeout: 60000 });
    ok((await p.innerText(".pr-grade h3")) === "Uncertain", `${name} at ${width}: the grade says uncertain`);
    // In plain words at once, and exactly under "The numbers".
    await p.waitForSelector('[data-fold="numbers-hand"]');
    ok(/too rough to say which choice is right|too close here for our solution to tell apart|hardly looked at/.test(await p.innerText(".co-lead")), `${name} at ${width}: and why, in plain words`);
    await p.click('[data-fold="numbers-hand"] summary');
    ok(text.test((await p.innerText(".pr-fb")).replace(/\s+/g, " ")), `${name} at ${width}: and exactly why`);
    ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "nothing sticks out");
    if (name === "limped" || name === "facing") {
      // An answer from before, when such flops were graded: opened again it is uncertain, and nothing is said about the old grade.
      await p.evaluate(async ([id, place]) => {
        const [L, W, M, C] = await Promise.all(["multiway-lib", "multiway", "model", "cards"].map((f) => import(`/js/${f}.js`)));
        const v = (await L.openPot(id)).place(place);
        const c = [...v.hands.keys()].find((c) => v.reach[v.p][c] > 0.5);
        const attempt = { ...M.attempt(W.decision(v, [...C.COMBOS[c]].reverse(), { drill: "mw-limp" }), 0), g: "blunder", l: 2 };
        (await import("/js/app.js")).go("practice", { attempt });
      }, [id, place]);
      await p.waitForFunction(() => /Hand from your history/.test(document.querySelector(".pr-name")?.textContent) && document.querySelector(".pr-grade h3"), null, { timeout: 60000 });
      const said = (await p.innerText(".pr-fb")).replace(/\s+/g, " ");
      ok((await p.innerText(".pr-grade h3")) === "Uncertain" && !/Blunder|when you played it/.test(said), `${name} at ${width}: an old answer there is uncertain as well`);
    }
    if (dir) await p.screenshot({ path: `${dir}/mm-${name}-${width}-${theme}.png` });
    await p.close();
  }
  // A river hand that longer solves turned around: that is said once, in the reason, and neither the verdict nor the figures say it again.
  for (const hand of ["3c3d", "7c7d"]) {
    const p = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: "dark" });
    p.on("pageerror", (e) => ok(false, e.message));
    await p.goto(url + "#practice");
    await p.waitForSelector(".pr-day");
    await p.evaluate(async (hand) => {
      const [L, W, M, C] = await Promise.all(["multiway-lib", "multiway", "model", "cards"].map((f) => import(`/js/${f}.js`)));
      const v = (await L.openPot("co-btn-bb-Kd8c5h")).place("2.0.2");
      (await import("/js/app.js")).go("practice", { attempt: M.attempt(W.decision(v, C.parse(hand).reverse(), { drill: "mw-river" }), 1) });
    }, hand);
    await p.waitForSelector(".pr-fb .co-lead");
    await p.click('[data-fold="numbers-hand"] summary');
    const said = (await p.innerText(".pr-fb")).replace(/\s+/g, " ");
    ok((said.match(/Solved again for longer/g) || []).length === 1 && /^Solved again for longer/.test(await p.innerText(".co-lead")), `${hand}: that it was solved again is said once, first in the reason`);
    ok(/Uncertain This does not count for or against you/.test(said), `${hand}: the verdict says what follows from it: ${said.slice(0, 60)}`);
    if (dir) await p.screenshot({ path: `${dir}/mm-again-${hand}.png` });
    await p.close();
  }
  // Turns with several players are hidden on purpose: no share, no price and no grade can come out of one, and what is said names the plays only.
  const p = await b.newPage();
  await p.goto(url + "#practice");
  await p.waitForSelector(".pr-day");
  const turn = await p.evaluate(async () => {
    const [L, W, C] = await Promise.all(["multiway-lib", "multiway", "cards"].map((f) => import(`/js/${f}.js`)));
    const v = (await L.openPot("co-btn-bb-Kd8c5h")).place("1.0.0");
    let said = null;
    try {
      W.decision(v, [...C.COMBOS[C.combo(44, 25)]].reverse(), { drill: "mw-bet" });
    } catch (e) {
      said = { ungraded: e.ungraded, text: e.message };
    }
    return { street: v.street, many: v.many, plays: v.acts?.length || 0, said };
  });
  ok(turn.street === 2 && turn.many === 3 && turn.plays > 1, `the turn with three is stored, with its plays (${turn.plays})`);
  ok(turn.said?.ungraded === true && /not exact enough/.test(turn.said.text) && /no solution here/.test(turn.said.text), "and there is nothing to answer or to grade on it, in plain words");
  await b.close();
  process.exit(bad ? 1 : 0);
})();

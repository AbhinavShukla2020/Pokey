// Hands to be played out on the table, step by step, for tests: six, seven and eight seats, every place the first raise can come from, and
// each of the two who go on as the player. `hands()` gives decisions as js/playout.js reads them. `walk` runs in the page: it draws every
// step as Practice does and says what lies on something else, what lies nearer to another seat than to its own, and what moves though nothing happened to it.
const SEATS = { 6: ["SB", "BB", "UTG", "HJ", "CO", "BTN"], 7: ["SB", "BB", "UTG", "LJ", "HJ", "CO", "BTN"], 8: ["SB", "BB", "UTG", "UTG1", "LJ", "HJ", "CO", "BTN"] };
const SAY = { f: "folds", x: "checks", c: "calls", b: "bets", r: "raises to" };
const BOARD = [3, 17, 33, 40, 8];
/** One hand: `pre` in the order of play ("f f r2.5 f c"), `later` a list of streets, each ["BB x", "BTN b3.5"]. `me` is the player. */
function hand(n, me, pre, later) {
  const names = SEATS[n];
  const bet = names.map((_, i) => (i === 0 ? 0.5 : i === 1 ? 1 : 0));
  const put = [...bet];
  const folded = names.map(() => false);
  const history = [];
  const act = (i, t) => {
    const [k, to] = [t[0], +t.slice(1)];
    if (k === "f") folded[i] = true;
    const now = k === "c" ? Math.max(...bet) : to || bet[i];
    put[i] += now - bet[i];
    bet[i] = now;
    history.push(`${names[i]} ${SAY[k]}${to ? " " + to : ""}${put[i] >= 100 ? ", all-in" : ""}`);
  };
  let at = 2;
  for (const t of pre.split(" ")) {
    while (folded[at % n]) at++;
    act(at++ % n, t);
  }
  later.forEach((l, s) => {
    history.push(["Flop K♦ 8♣ 5♥", "Turn 2♠", "River 9♥"][s]);
    bet.fill(0);
    for (const x of l) act(names.indexOf(x.split(" ")[0]), x.split(" ")[1]);
  });
  const hero = names.indexOf(me);
  const r = (x) => Math.round(x * 100) / 100;
  return { name: `${n}: ${me}, ${history.filter((x) => !/folds$/.test(x)).join(", ")}`, street: later.length, board: BOARD.slice(0, later.length + 2), pot: r(put.reduce((x, y) => x + y)), toCall: 0, history, hero: { seat: hero, cards: [51, 46] },
    seats: names.map((name, i) => ({ name, stack: r(100 - put[i]), bet: r(bet[i]), folded: folded[i], button: i === n - 1, hero: i === hero })) };
}
function hands() {
  const out = [];
  for (const n of [6, 7, 8]) {
    const names = SEATS[n];
    const order = [...names.slice(2), "SB", "BB"];
    for (let k = 0; k < n - 1; k++) {
      const [him, fold] = [order[k], (x) => Array(x).fill("f")];
      const alone = [...fold(k), "r2.5", ...fold(n - 2 - k), "c"].join(" ");
      const [a, z] = him === "SB" ? ["SB", "BB"] : ["BB", him]; // who acts first and last
      const line = him === "SB" ? [["SB b3.75", "BB c"], ["SB x", "BB b12.5", "SB c"], ["SB b32.5", "BB r81.25"]] : [["BB x", `${him} b3.75`, "BB r12.5", `${him} c`], ["BB b22.5", `${him} c`], ["BB x", `${him} b62.5`]];
      for (const me of [a, z]) out.push(hand(n, me, alone, line));
      // Reraised by the big blind: long sums before the flop.
      out.push(hand(n, him, [...fold(k), "r2.5", ...fold(n - 2 - k), "r11.25", "c"].join(" "), him === "SB" ? [["SB x", "BB b7.75"]] : [["BB b7.75", `${him} c`], ["BB b22.5"]]));
      // Called by everybody behind: the fullest table there is.
      if (him !== "SB" && k < n - 3) out.push(hand(n, "BB", [...fold(k), "r2.5", ...Array(n - 1 - k).fill("c")].join(" "), [["SB x", "BB b11.25", `${him} c`]]));
      // Reraised by a seat that is not a blind, to the river; and a reraise that a blind comes along for: three players with long sums.
      if (k < n - 3) {
        const [back, next] = [n - 3, order[n - 3]]; // the button
        const line = [...fold(k), "r2.5", ...fold(back - k - 1), "r8", ...fold(2)];
        for (const me of [him, next]) out.push(hand(n, me, [...line, "c"].join(" "), [[`${him} x`, `${next} b5.75`, `${him} r17.25`, `${next} c`], [`${him} b27.5`, `${next} c`], [`${him} x`, `${next} b40`]]));
        const both = [...fold(k), "r2.5", ...fold(back - k - 1), "r8", "f", "c", "c"].join(" ");
        for (const me of ["BB", next]) out.push(hand(n, me, both, [["BB x", `${him} x`, `${next} b8.25`, "BB c", `${him} c`], ["BB x", `${him} x`, `${next} b24.5`, "BB c", `${him} c`], ["BB x", `${him} b33`, ...(me === next ? [] : [`${next} f`])]]));
        // Three see the river for a small pot.
        out.push(hand(n, "BB", [...fold(k), "r2.5", ...fold(back - k - 1), "c", "f", "c"].join(" "), [["BB x", `${him} b2.75`, `${next} c`, "BB c"], ["BB x", `${him} x`, `${next} b10.75`, "BB c", `${him} f`], ["BB b18.25", `${next} r55`]]));
      }
    }
    out.push(hand(n, "BTN", [...Array(n - 1).fill("c"), "x"].join(" "), [["SB x", "BB x", ...names.slice(2).map((x, i) => `${x} ${i ? "c" : "b4.5"}`)]]));
  }
  return out;
}
/** In the page. `look` is the source of tables.cjs look(), `felt` a height to hold the table at, or 0. */
const walk = async ([list, find, felt, money]) => {
  const see = (0, eval)(`(${find})`);
  const [T, P, S] = await Promise.all(["table", "playout", "setup"].map((f) => import(`/js/${f}.js`)));
  const bad = [];
  let seen = 0;
  const box = (e) => e.getBoundingClientRect();
  const stage = document.querySelector(".pr-stage");
  for (const d of list) {
    let last = null;
    const steps = P.playout(d);
    if (!steps) throw new Error("cannot be followed: " + d.name);
    for (const s of [...steps, d]) {
      const old = stage.querySelector(".felt");
      const el = T.stepTable(s, { num: S.unit().num, was: last && old });
      if (felt) el.style.cssText = `flex:0 0 ${felt}px;height:${felt}px`;
      old.replaceWith(el);
      T.settle(el);
      seen++;
      const say = (x) => bad.push([`${(s.line || ["the question"]).join(", ") || "blinds"} (${Math.round(box(el).width)}x${Math.round(box(el).height)})`, x, d.name]);
      const f = see();
      f.out.forEach(say);
      if (f.small < 13) say(`writing of ${f.small} px`);
      // In front of whoever bet: nearer to that seat than to any other.
      const seats = [...el.querySelectorAll(".seat")];
      const mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2];
      const far = (r, q) => Math.hypot(Math.max(0, r.left - q.right, q.left - r.right), Math.max(0, r.top - q.bottom, q.top - r.bottom));
      const near = (r, i) => Math.min(...[...seats[i].querySelectorAll(".plate, .cards .card")].map(box).filter((q) => q.width).map((q) => far(r, q)));
      const now = {};
      for (const b of el.querySelectorAll(".bet")) {
        const i = +b.dataset.seat;
        const r = box(b);
        const own = near(r, i);
        seats.forEach((_, j) => j !== i && near(r, j) < own - 6 && say(`bet ${b.textContent} of ${d.seats[i].name} is nearer to ${d.seats[j].name}`));
        now[`${d.seats[i].name} bet ${b.textContent}`] = mid(r);
      }
      const dealer = el.querySelector(".seat .button");
      if (dealer) now.dealer = mid(box(dealer));
      for (const k in now) if (last?.[k] && !s.fresh && Math.hypot(now[k][0] - last[k][0], now[k][1] - last[k][1]) > (box(el).height < 280 ? 16 : 8)) say(`${k} moved by ${Math.round(Math.hypot(now[k][0] - last[k][0], now[k][1] - last[k][1]))} px`);
      last = now;
    }
  }
  return { bad, seen };
};
module.exports = { hands, hand, walk };

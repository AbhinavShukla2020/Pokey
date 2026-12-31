// Full tables at every size the app is used at, drawn on the real screens, and a check that nothing lies on anything else.
// Returned to screen.test.cjs; pictures go to SHOTS.
const LINES = [
  ["first in", 8, ""], ["bb", 8, "f f f f f r2.5 f"], ["limpers", 8, "c c c c c"], ["limpers bb", 8, "c c c c c c c"],
  ["callers", 8, "r4 c c c c f f"], ["iso", 8, "c c r6.5 c f f"], ["4-bet", 8, "f r2.5 f r8 f f f r22"], ["4-bet far", 8, "r2.5 f f f f f r12.5 f r27.5"], ["utg1", 8, "f"], ["limpers 7", 7, "c c c c"], ["callers 7", 7, "r4 c c c f f"],
];
// The same for two and for six, and every size of table once there is a board: [name, seats, line, board cards, their bet, the player's bet].
const SMALL = [
  ["two, first in", 2, ""], ["two, facing a raise", 2, "r2.5"], ["two, facing a 3-bet", 2, "r2.5 r8"],
  ["six, first in", 6, ""], ["six, blind against button", 6, "f f f r2.5 f"], ["six, blind against first", 6, "r2.5 f f f f"], ["six, limpers", 6, "c c c c"], ["six, 3-bet", 6, "r2.5 f f r8 f f"],
  ["six, callers", 6, "r2.5 c c c f"], ["six, 4-bet", 6, "f f r2.5 r8 f f r22"], ["six, 3-bet by the blind", 6, "f f f r2.5 r11"], ["six, across", 6, "f f r2.5 f f"],
];
const BOARDS = [2, 6, 7, 8].flatMap((n) => {
  const line = { 2: "r2.5", 6: "f f f r2.5 f", 7: "f f f f r2.5 f", 8: "f f f f f r2.5 f" }[n];
  const early = { 6: "r2.5 f f f f", 7: "f r2.5 f f f f", 8: "f f f r2.5 f f f" }[n]; // from another side of the table
  return [[`${n}, flop`, n, line, 3, 0, 0], [`${n}, flop bet`, n, line, 3, 3.5, 0], [`${n}, turn raise`, n, line, 4, 27.5, 8.5], [`${n}, river bet`, n, line, 5, 41, 0],
    ...(early ? [[`${n}, early flop bet`, n, early, 3, 3.5, 0], [`${n}, early river raise`, n, early, 5, 41, 12.5]] : [])];
});
/** Puts a decision made from `line` on the table that is on the screen now. */
const put = (p, [, n, line, cards = 0, theirs = 0, mine = 0]) => p.evaluate(async ([seats, t, cards, theirs, mine]) => {
  const [M, E, T, S] = await Promise.all(["model", "engine", "table", "setup"].map((f) => import(`/js/${f}.js`)));
  const l = t ? t.split(" ") : [];
  const pf = await E.preflop(l, { players: seats });
  let d = M.preflopDecision({ ...pf, grid: pf.grid || [] }, l, [51, 46]);
  if (cards) d = { ...d, street: cards - 2, board: [3, 17, 33, 40, 8].slice(0, cards), pot: d.pot + theirs + mine, seats: d.seats.map((s) => ({ ...s, bet: s.hero ? mine : s.folded ? 0 : theirs })) };
  const old = document.querySelector(".pr-stage .felt, .felt");
  old.replaceWith(T.pokerTable(d, { num: S.unit().num }));
}, [n, line, cards, theirs, mine]);
/** Pairs of things on the table that overlap by more than a hair, and things that stick out. */
const look = () => {
  const felt = document.querySelector(".felt");
  const box = (e) => e.getBoundingClientRect();
  const shown = (e) => box(e).width > 0 && getComputedStyle(e).visibility !== "hidden";
  const all = [];
  felt.querySelectorAll(".seat").forEach((s, i) => {
    const name = s.querySelector("b").textContent;
    for (const e of s.querySelectorAll(".plate, .cards.mine .card, .cards.theirs .card, .button, .did")) if (shown(e)) all.push({ who: i, what: `${name} ${e.classList[0]}`, r: box(e), text: e.matches(".plate, .did") });
  });
  felt.querySelectorAll(".bet").forEach((e, i) => shown(e) && all.push({ who: "bet" + i, what: `bet ${e.textContent}`, r: box(e), text: true }));
  felt.querySelectorAll(".pot, .board .card").forEach((e) => shown(e) && all.push({ who: "middle", what: e.className, r: box(e), text: true }));
  const out = [];
  const f = box(felt);
  for (const a of all) if (a.r.left < f.left - 1 || a.r.right > f.right + 1 || a.r.top < f.top - 1 || a.r.bottom > f.bottom + 1) out.push(`${a.what} sticks out`);
  all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
    if (a.who === b.who) return;
    const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
    const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
    if (w > 2 && h > 2) out.push(`${a.what} on ${b.what} (${w.toFixed(0)}x${h.toFixed(0)})`);
  }));
  // A seat's own cards and button may touch its plate, not the writing on it.
  felt.querySelectorAll(".seat").forEach((s) => s.querySelectorAll(".plate b, .plate span:not(.did, .pr-did)").forEach((t) => {
    if (!shown(t)) return;
    const g = document.createRange();
    g.selectNodeContents(t);
    const r = g.getBoundingClientRect();
    for (const e of s.querySelectorAll(".theirs .card, .button")) {
      const c = box(e);
      if (Math.min(r.right, c.right) - Math.max(r.left, c.left) > 2 && Math.min(r.bottom, c.bottom) - Math.max(r.top, c.top) > 3) out.push(`${e.classList[0]} on its own ${t.textContent}`);
    }
  }));
  const small = [...felt.querySelectorAll(".plate b, .plate span, .bet b, .button, .did:not(.think), .pot, .pot b, .pot small")].filter(shown).map((e) => parseFloat(getComputedStyle(e).fontSize));
  return { out, felt: `${f.width.toFixed(0)}x${f.height.toFixed(0)}`, small: Math.min(...small) };
};
// A table sorts itself out once a frame (settle in js/table.js). A test that changes its height again and again is quicker than the frames, and
// would look at the places of the height before; so it asks for what the next frame does. That tables do it unasked: bets.test.cjs.
const clashes = async (p) => {
  await p.evaluate(() => import("/js/table.js").then((T) => T.settle(document.querySelector(".felt"))));
  return p.evaluate(look);
};
/** The same for the table on the screen at each of these heights in turn, all in one go: asking the page for each took longer than the looking. */
const clashesAt = (p, heights) => p.evaluate(async ([f, l]) => {
  const find = (0, eval)(`(${f})`);
  const { settle } = await import("/js/table.js");
  return l.map((x) => {
    const felt = document.querySelector(".felt");
    Object.assign(felt.style, { flex: "none", height: `${x}px` });
    settle(felt);
    return find();
  });
}, [look.toString(), heights]);
/** Looks at every table drawn from now on, once its cards and chips lie still. `seen(p)` returns what was wrong: {what: how often}. */
const watch = (p) => p.evaluate((f) => {
  const find = (0, eval)(`(${f})`);
  window.tableFaults = {};
  window.tablesSeen = 0;
  let due = 0;
  const see = () => {
    due = 0;
    const felt = document.querySelector(".playstage .felt");
    if (!felt) return;
    if (felt.getAnimations({ subtree: true }).some((a) => a.effect.getTiming().iterations !== Infinity && a.playState === "running")) return void (due = setTimeout(see, 40));
    const x = find();
    window.tablesSeen++;
    const street = ["before the flop", "", "", "flop", "turn", "river"][felt.querySelectorAll(".board .card").length];
    for (const o of [...x.out, ...(x.small < 13 ? [`writing of ${x.small} px`] : [])]) {
      const k = `${street}: ${o}`;
      if (!window.tableFaults[k] && window.onFault) window.onFault(k);
      window.tableFaults[k] = (window.tableFaults[k] || 0) + 1;
    }
  };
  new MutationObserver(() => due || (due = setTimeout(see, 30))).observe(document.querySelector(".playstage"), { childList: true });
}, look.toString());
const seen = (p) => p.evaluate(() => ({ faults: window.tableFaults, tables: window.tablesSeen }));
module.exports = { LINES, SMALL, BOARDS, watch, seen, put, clashes, clashesAt, look };

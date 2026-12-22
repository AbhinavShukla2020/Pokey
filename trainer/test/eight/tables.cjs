// Full tables at every size the app is used at, drawn on the real screens, and a check that nothing lies on anything else.
// Returned to screen.test.cjs; pictures go to SHOTS.
const LINES = [
  ["first in", 8, ""], ["bb", 8, "f f f f f r2.5 f"], ["limpers", 8, "c c c c c"], ["limpers bb", 8, "c c c c c c c"],
  ["callers", 8, "r4 c c c c f f"], ["iso", 8, "c c r6.5 c f f"], ["4-bet", 8, "f r2.5 f r8 f f f r22"], ["4-bet far", 8, "r2.5 f f f f f r12.5 f r27.5"], ["utg1", 8, "f"], ["limpers 7", 7, "c c c c"], ["callers 7", 7, "r4 c c c f f"],
];
/** Puts a decision made from `line` on the table that is on the screen now. */
const put = (p, [, n, line]) => p.evaluate(async ([seats, t]) => {
  const [M, E, T, S] = await Promise.all(["model", "engine", "table", "setup"].map((f) => import(`/js/${f}.js`)));
  const l = t ? t.split(" ") : [];
  const pf = await E.preflop(l, { players: seats });
  const d = M.preflopDecision({ ...pf, grid: pf.grid || [] }, l, [51, 46]);
  const old = document.querySelector(".pr-stage .felt, .felt");
  old.replaceWith(T.pokerTable(d, { num: S.unit().num }));
}, [n, line]);
/** Pairs of things on the table that overlap by more than a hair, and things that stick out. */
const clashes = (p) => p.evaluate(() => {
  const felt = document.querySelector(".felt");
  const box = (e) => e.getBoundingClientRect();
  const shown = (e) => box(e).width > 0 && getComputedStyle(e).visibility !== "hidden";
  const all = [];
  felt.querySelectorAll(".seat").forEach((s, i) => {
    const name = s.querySelector("b").textContent;
    for (const e of s.querySelectorAll(".plate, .cards.mine .card, .cards.theirs .card, .button")) if (shown(e)) all.push({ who: i, what: `${name} ${e.classList[0]}`, r: box(e), text: e.matches(".plate") });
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
  const small = [...felt.querySelectorAll(".plate span, .bet b")].filter(shown).map((e) => parseFloat(getComputedStyle(e).fontSize));
  return { out, felt: `${f.width.toFixed(0)}x${f.height.toFixed(0)}`, small: Math.min(...small) };
});
module.exports = { LINES, put, clashes };

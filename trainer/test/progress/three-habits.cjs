// A made-up player with three habits: folds rivers, bets flops that should be checked, and folds hands before the flop that should open. Turns go well. (how many answers) to session documents.
module.exports = (count = 720) => ({ three: { start: Date.now() - 36e5, drill: "mixed", mode: "endless", at: 1, hands: Array.from({ length: count }, (_, i) => {
  const n = Math.floor(i / 4);
  const bad = n % 5 < 2 && i % 4 < 3;
  const c = [48 - (n % 5), 30 + (n % 6)];
  const base = { t: Date.now() - 36e5 + i * 1000, off: 5e-4, c, g: bad ? "blunder" : "best" };
  const b = [26, 24, 3, 0, 5];
  if (i % 4 === 0) return { ...base, k: `btn-bb-x|${n}`, d: "river-call", s: 3, b, p: "BB", a: bad ? 0 : 1, acts: ["f", "c", "r30"], f: [2, 95, 3], e: [0, 3, 1], l: bad ? 3 : 0, pot: 18, n: "BB vs BTN, raised pot" };
  if (i % 4 === 1) return { ...base, k: `btn-bb-y|${n}`, d: "cbet-ip", s: 1, b: b.slice(0, 3), p: "BTN", a: bad ? 1 : 0, acts: ["x", "b3"], f: [96, 4], e: [2, 1], l: bad ? 1 : 0, pot: 6, n: "BTN vs BB, raised pot" };
  if (i % 4 === 2) return { ...base, k: "pf|f f f", d: "open", s: 0, b: [], p: "BTN", a: bad ? 0 : 1, acts: ["f", "r2.5"], f: [1, 99], e: null, hd: 1, l: null, pot: 1.5, n: "BTN, first to act" };
  return { ...base, k: `btn-bb-z|${n}`, d: "turn-defence", s: 2, b: b.slice(0, 4), p: "BB", a: 1, acts: ["f", "c", "r20"], f: [2, 95, 3], e: [0, 3, 1], l: 0, pot: 12, n: "BB vs BTN, raised pot" };
}) } });

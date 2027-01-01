// Is it so what the words say about a decision that gets no grade because only our chart speaks for it (aloneSay in trust.js)? Told from the seats and the betting, not from the app's own sorting.
export const ALONE = /^(With stacks much shorter or deeper than 100 big blinds|At a table of two before the flop|For the small blind when everybody folds to it|Blind against blind before the flop|Against this 3-bet before the flop|With a raise and a 3-bet in front of you|After a 4-bet before the flop), our charts are only a rough guide\.$/;
export function aloneIs(text, d) {
  const m = ALONE.exec(text);
  if (!m || d.street) return false;
  const n = d.seats.length;
  const ups = d.line.filter((t) => /^[ra]/.test(t)).length;
  const me = d.seats[d.hero.seat];
  const all = d.seats.map((s) => s.stack + s.bet);
  const deep = Math.min(all[d.hero.seat], Math.max(...all.filter((_, i) => i !== d.hero.seat && !d.seats[i].folded)));
  const passed = d.line.slice(0, n - 2).every((t) => t === "f"); // everybody in front of the blinds folded
  const acted = d.line.length >= n; // in a pot nobody called, whoever has to answer after a full round has put money in before
  switch (m[1].split(" ").slice(0, 2).join(" ")) {
    case "With stacks": return deep < 66 || deep > 140;
    case "At a": return n === 2;
    case "For the": return me.name === "SB" && d.line.length === n - 2 && passed;
    case "Blind against": return n > 2 && /^[SB]B$/.test(me.name) && passed && d.line.length > n - 2;
    case "Against this": return ups === 2 && acted && !passed;
    case "With a": return ups === 2 && !acted && !passed;
    case "After a": return ups >= 3 && !passed;
  }
  return false;
}

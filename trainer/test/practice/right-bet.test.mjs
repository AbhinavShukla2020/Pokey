// Under "Bet: right" no word may be against betting: a few hundred right bets on solved flops, each with the text Practice shows, and every reason in it counted again
// from the solution.   node --test trainer/test/practice/right-bet.test.mjs     KEYS=<file of stored answers> takes those spots, turns and rivers too (they are solved: minutes)
import "../tutor/library.mjs";
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const { drills, load, stop, model: M, cards: C } = await import("../tutor/app.mjs");
const [Z, W, D] = await Promise.all(["size-mark.js", "why.js", "dealer.js"].map(load));
after(() => stop?.());

/** Words that speak for a check, a call or a fold, or against a bet. */
export const AGAINST = /\bCheck(?= and| here|,|\.| with| nearly)|\b[Ss]o check\b|: check nearly|\b[Ss]o (?:call|fold)\b|[Aa] (?:bet|raise) (?:only makes|gains nothing|builds|gives|needs|would|has little)|A bluff gives|(?:bet|bett|rais)\w* (?:is|would be) (?:a )?(?:big )?mistake|does not fold|fold, and mostly better \w+(?: like [^.]*)? (?:call|stay)|calls a bet: mostly better|The trouble with|hecking is the better|mostly hands you beat|when you are behind|nearly every hand checks|A check keeps|The solver (?:checks|calls|folds) more often|(?:Checking|Calling|Folding) is the solver's play|chase away|let .* do the betting/;
const dir = new URL("../tutor/claims/", import.meta.url);
const stored = process.env.KEYS ? JSON.parse(fs.readFileSync(process.env.KEYS)).flatMap((s) => s.hands || s).filter((a) => a.s > 0 && !/^mw/.test(a.k))
  : fs.readdirSync(dir).filter((f) => f.endsWith(".hands.json")).flatMap((f) => JSON.parse(fs.readFileSync(new URL(f, dir)))).filter((a) => !/[2-9TJQKA][cdhs]/.test(a.k.split("|")[1]));
const sum = (l) => l.reduce((a, b) => a + b, 0);

/** Is the reason for the bet true? Counted from the solution alone. */
async function holds(d, i, text) {
  const m = /^(?:Betting|Raising) is right.*\. (Most hands that stay in|Your (?:bet|raise) makes many better|\S+ folds often enough)/.exec(text)?.[1];
  if (!m) return true;
  const v = d.view, mine = D.strength([...d.hero.cards, ...d.board]), told = [];
  for (const j of d.acts.map((_, k) => k).filter((k) => d.acts[k].t === d.acts[i].t)) {
    if (v.next(j) !== "node" || !d.tree.has([...d.steps, j])) continue;
    const n = await d.tree.node([...d.steps, j]);
    let [all, over, stay, worse, gone, folds] = [0, 0, 0, 0, 0, 0];
    v.reach[1 - v.player].forEach((w, c) => {
      const x = n.at(c);
      if (!(w > 0) || !x || C.COMBOS[c].some((y) => d.hero.cards.includes(y) || d.board.includes(y))) return;
      const f = sum(x.freq.filter((_, k) => n.acts[k].t === "f")), s = D.strength([...C.COMBOS[c], ...d.board]);
      all += w; folds += w * f; stay += w * (1 - f);
      if (s < mine) worse += w * (1 - f);
      if (s > mine) (over += w), (gone += w * f);
    });
    const risk = d.acts[j].to - v.bets[v.player];
    told.push(/^Most/.test(m) ? worse >= 0.58 * stay : /better$/.test(m) ? gone >= 0.33 * over : folds / all >= risk / (risk + d.pot) - 0.02);
  }
  return !told.length || told.includes(true);
}
test("no word against betting under a right bet, and the reason for it is true", { timeout: 9e5 }, async () => {
  const n = {}, eg = {}, seen = new Set(), bad = [];
  for (const a of stored) {
    if (seen.has(a.k)) continue;
    seen.add(a.k);
    const at = await drills.replay(a).catch(() => null);
    if (!at?.view || !at.acts.some(M.isAggro)) continue;
    const reach = at.view.reach[at.view.player], top = Math.max(...reach);
    const hands = [...at.view.hands.keys()].filter((c) => reach[c] > 0.05 * top);
    for (let k = 0; k < hands.length; k += Math.max(1, Math.floor(hands.length / 20))) {
      const d = await drills.replay({ ...a, c: [...C.COMBOS[hands[k]]] }).catch(() => null);
      if (!d) continue;
      for (const i of d.acts.keys()) {
        const g = Z.gradeAnswer(d, i);
        if (!g.size) continue;
        await drills.rangeEquity(d);
        const p = W.why(d, i, { simple: Z.playOnly(d, i, g), sized: g.size.mark }).plain;
        if (!p) continue;
        const kind = `${g.size.mark}, ${M.kindOf(d.acts[M.mainOf(d)]) === "raise" ? "bets" : "checks"} more often`;
        n[kind] = (n[kind] || 0) + 1;
        const where = `${a.k} ${C.names(d.hero.cards)} play ${i} (${kind}): ${p.text} / ${p.tip}`;
        (eg[kind] ??= []).push(where);
        if (AGAINST.test(p.text) || /check nearly everything|^Check|Do not bet/.test(p.tip)) bad.push(where);
        if (g.size.mark === "wrong" && !/^(?:Betting|Raising) is right|^The right idea, but|itself is not\./.test(p.text)) bad.push("does not begin with the right bet: " + where);
        if (!(await holds(d, i, p.text))) bad.push("not true: " + where);
        assert.ok(p.text.length < 430, where);
      }
    }
  }
  const all = sum(Object.values(n));
  console.log(all, "right bets", JSON.stringify(n));
  if (process.env.SHOW) for (const [k, l] of Object.entries(eg)) console.log(`\n-- ${k}\n` + l.filter((_, j) => j % Math.ceil(l.length / 7) === 0).join("\n"));
  assert.ok(all > 200, `${all} right bets`);
  assert.deepEqual(bad.slice(0, 12), [], `${bad.length} of ${all}`);
});

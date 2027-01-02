// "Street by street" in Study (js/hand-river.js): every sentence is counted again from the solution, on stored flops with a turn and a river solved after them.
//   node --test trainer/test/study/hand-river.test.mjs   (SHOW=1 prints the sentences)
import "../core/late-on.mjs"; // looks at kinds of spots that are closed for players now (trust.js), for itself
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

process.env.FLOPS = fileURLToPath(new URL("../tutor/claims/", import.meta.url));
const { truth } = await import("../tutor/claims.mjs");
const { against } = await import("../tutor/parts-truth.mjs");
const { cards: C, load, stop, model } = await import("../tutor/app.mjs");
const [R, T] = [await load("hand-river.js"), await load("tree.js")];
after(stop);
const WORDS = [["almost all", 0.85, 1.01], ["most", 0.6, 0.85], ["about half", 0.4, 0.6], ["less than half", 0.15, 0.4], ["almost none", 0, 0.15]];
const inWord = (w, x) => WORDS.some(([t, a, b]) => t === w && x >= a - 0.012 && x < b + 0.012);
const was0 = (d) => model.kindOf(d.acts[model.mainOf(d)]);
const tally = {};
const best = (l) => l.reduce((a, x, i) => (x > l[a] ? i : a), 0);

/** The line on by the most usual play that is no fold, through the given cards. */
async function line(tree, cards) {
  const st = [];
  let left = [...cards];
  for (;;) {
    const v = await tree.node(st);
    const i = best(v.mix.map((x, j) => (v.acts[j].t === "f" ? -1 : x)));
    st.push(i);
    const next = v.next(i);
    if (next === "node") continue;
    if (next !== "card" || !left.length) return st;
    st.push(left.shift());
  }
}

test("what is said about a hand on each street is what the solution shows", async () => {
  let n = 0;
  const seen = {};
  for (const [id, cards] of [["btn-bb4-Kd8c5h", ["9c", "2s"]], ["co-bb-TsTd6c", ["Kh", "7d"]], ["btn-sb3-Jh7s4s", ["2s", "Qd"]]]) {
    const tree = await T.openFlop(id);
    const steps = await line(tree, cards);
    const names = ["Ann", "Bob"];
    for (const p of [0, 1]) {
      const first = await tree.node(p ? steps.slice(0, 1) : []);
      const hands = [...first.reach[p]].map((w, c) => [c, w]).filter((x) => x[1] > 0.3).filter((_, i) => i % 23 === 0).map((x) => x[0]);
      for (const c of hands) {
        const { rows, open } = await R.storyOf({ tree, steps, names, title: "", p, c });
        assert.ok(open >= 1 && rows.length >= 1);
        let was = null;
        for (const row of rows) {
          if (row.end) { assert.match(row.end, /never gets here|your own cards/); if (/never/.test(row.end)) { const v = await tree.node(steps.slice(0, row.j)); assert.ok(!(v.reach[p][c] > 0) || !v.at(c)); } break; }
          const at = `${id} ${steps.slice(0, row.j)} ${C.prettyAll(C.COMBOS[c])}: ${row.play}. ${row.text}`;
          if (process.env.SHOW) console.log(at);
          const { d, r } = row.facts;
          const v = await tree.node(steps.slice(0, row.j));
          assert.equal(v.player, p, at);
          if (/uncertain/.test(row.text)) { assert.ok(v.hint || v.rare < 0.05, at); was = null; continue; }
          const t = await truth(d);
          const by = {};
          v.acts.forEach((a, i) => (by[model.kindOf(a)] = (by[model.kindOf(a)] || 0) + v.at(c).freq[i]));
          for (const [say, k] of [["bets", "raise"], ["raises", "raise"], ["checks", "check"], ["calls", "call"], ["folds", "fold"]]) {
            if (new RegExp(`mostly ${say}`, "i").test(row.play)) assert.ok(by[k] >= 0.6, at);
            if (new RegExp(`often ${say}`, "i").test(row.play)) assert.ok(by[k] >= 0.25, at);
          }
          if (/again/.test(row.play)) assert.equal(was.main, "raise", at);
          if (/Slows down/.test(row.play)) assert.equal(was.main, "raise", at);
          if (/Still|Now mostly/.test(row.play)) assert.equal(was.main, "check", at);
          // Whom it beats, now and before.
          const m = /beats? (almost all|most|about half|less than half|almost none) of (the hands (Ann|Bob) (?:bets|raises) here|(Ann|Bob)'s hands)/.exec(row.text);
          if (m) {
            assert.ok(inWord(m[1], t.beats), `${at} (${t.beats})`);
            assert.equal(m[3] || m[4], names[1 - p], at);
            assert.equal(!!m[3], v.toCall > 0, at);
          } else {
            assert.match(row.text, /behind most of .* for now/, at);
            assert.ok(t.beats < 0.41 + 0.09 && v.street < 3 && r.draws.some((x) => x.k !== "backdoor"), at);
          }
          const then = /, not (almost all|most|about half|less than half|almost none) as on the (flop|turn)/.exec(row.text);
          if (then) assert.ok(was && inWord(then[1], was.t.beats) && v.toCall < 0.01 && was.v.toCall < 0.01 && model.STREETS[was.v.street].toLowerCase() === then[2], at);
          // What the card did.
          const lead = /^The (\S+) (gives you (.+?)|helps the board|is higher than your pair|makes your hand worth less|misses your ([a-z ]+)|does not improve your hand), and/.exec(row.text);
          assert.equal(!!lead, !!was && was.v.street < v.street, at);
          if (lead) {
            assert.equal(lead[1], C.pretty(v.board.at(-1)), at);
            const old = C.read(C.COMBOS[c], v.board.slice(0, -1));
            const has = (x, k) => x.draws.some((y) => y.k === k);
            if (lead[3]) assert.ok(/^an? (flush draw|straight draw|gutshot)$/.test(lead[3]) ? has(r, lead[3].replace(/^an? /, "")) && !has(old, lead[3].replace(/^an? /, "")) : lead[3] === r.text && r.group > old.group, at);
            if (lead[4]) assert.ok(has(old, lead[4]) && !r.draws.some((y) => y.k === lead[4]), at);
            if (/higher than/.test(lead[2])) assert.ok(r.group < old.group || r.cat !== old.cat, at);
            if (/worth less/.test(lead[2])) assert.ok(r.group < old.group, at);
            if (/does not improve/.test(lead[2])) assert.ok(r.group <= old.group || r.cat === old.cat, at);
            seen[lead[2].replace(/gives you.*/, "gives").replace(/misses.*/, "misses")] = 1;
          }
          // Why. A reason needs a lead over every other kind of play that is more than the solution can be off.
          const why = row.text.split(": ").at(-1).replace(/\.$/, "").replace(/, (for a small gain|and the gain is small) at most$/, "");
          const small = /small( gain)? at most\.$/.test(row.text);
          if (!/more than one way/.test(why)) assert.equal(small, v.acts.some((a, i) => model.kindOf(a) !== was0(d) && (v.at(c).ev[model.mainOf(d)] - v.at(c).ev[i]) / t.pot < model.margin(d)), at);
          tally[why.replace(/ (Ann|Bob)/, "")] = (tally[why.replace(/ (Ann|Bob)/, "")] || 0) + 1;
          if (/more than one way/.test(why)) assert.ok(Object.values(by).every((x) => x < 0.6), at);
          else if (why !== "no single reason stands out") {
            const main = model.mainOf(d);
            assert.ok(by[model.kindOf(v.acts[main])] >= 0.6, at);
            if (!small) assert.ok(t.gap >= model.margin(d) - 1e-6, `${at} (${t.gap})`);
            const b = t.bets[main];
            const others = Object.values(t.bets);
            if (/still pay/.test(why)) assert.ok(b.beatsStay > 0.5 && b.eqStay >= 0.49, at);
            else if (/makes better hands fold/.test(why)) assert.ok(b.foldsBetter >= 0.39, at);
            else if (/still overtake/.test(why)) assert.ok(v.street < 3 && b.foldsEq >= 0.19 && b.foldsBetter < 0.51, at);
            else if (/called by better hands/.test(why)) assert.ok(others.some((x) => x.beatsStay <= 0.46 && x.foldsBetter < 0.26), at);
            else if (/would fold to a bet/.test(why)) assert.ok(t.beats >= 0.39 && others.some((x) => x.worseFold >= 0.59), at);
            else if (/even a call is good/.test(why)) assert.ok(v.street < 3 && b.called > v.pot, at);
            else if (/often bets worse/.test(why)) assert.ok(t.check.bets >= 0.39 && t.check.beats >= 0.54 && why.startsWith(names[1 - p]), at);
            else if (/too few hands would fold/.test(why)) assert.ok(t.beats < 0.41 && others.some((x) => x.fold < x.need), at);
            else if (/gains? most against|give up most against/.test(why)) {
              // Counted again hand by hand: what the bet brings against each of theirs, less what the other play brings against the same one.
              const won = /gains most/.test(why);
              const [, who, reply] = /against (worse hands|better hands|hands as good as yours) that (fold|call|raise)$/.exec(why);
              const top = (ok) => v.acts.map((a, j) => j).filter((j) => ok(model.kindOf(v.acts[j]))).reduce((a, j) => (a < 0 || d.ev[j] > d.ev[a] ? j : a), -1);
              const [bet, rest] = won ? [main, top((k) => k !== "raise")] : [top((k) => k === "raise"), main];
              assert.ok(v.street === 3 && t.play, at);
              const sides = against(d, t.play, bet, rest);
              const sum = sides.of[`${reply} ${{ "worse hands": 1, "better hands": -1, "hands as good as yours": 0 }[who]}`].sum;
              const sums = Object.values(sides.of).map((q) => q.sum);
              assert.ok(won ? sides.gap > 0 && sum >= Math.max(...sums) - 1e-3 : sides.gap < 0 && sum <= Math.min(...sums) + 1e-3, `${at} (${JSON.stringify(sums)})`);
              assert.ok(Math.abs(sum) > 0.0095 * t.pot, at);
            } else if (/often enough/.test(why)) assert.ok(t.equity > t.need && model.kindOf(v.acts[main]) === "call", at);
            else if (/too seldom/.test(why)) assert.ok(t.equity < t.need && model.kindOf(v.acts[main]) === "fold", at);
            else assert.fail(`unknown reason: ${at}`);
            if (/price/.test(why)) assert.equal(/if nobody bets again/.test(why), v.street < 3 && v.stacks.every((s, q) => s - (q === p ? v.toCall : 0) > 0.01), at);
            seen[why.replace(/ (raise|bet)$/, "")] = 1;
          }
          assert.doesNotMatch(row.text, /\d%|EV|\bclose\b/, at);
          was = { v, t, main: model.kindOf(v.acts[model.mainOf(d)]) };
          n++;
        }
      }
    }
  }
  console.log(`${n} sentences`, Object.keys(seen), tally);
  assert.ok(n > 60 && Object.keys(seen).length >= 6);
});

test("a street that is not solved is left out, and the way on ends at the next card", async () => {
  const tree = await T.openFlop("co-btn3-Jh7s4s");
  const v = await tree.node([]);
  const c = [...v.reach[0]].reduce((a, w, i) => (w > v.reach[0][a] && v.at(i) ? i : a), [...v.hands.keys()][0]);
  const x = await R.onward(tree, [], 0, c);
  assert.ok(x.end || x.steps.length);
  if (x.steps && !x.over) {
    const free = tree.deck(tree.board).find((y) => !C.COMBOS[c].includes(y));
    const s = await R.storyOf({ tree, steps: [...x.steps, C.name(free)], names: ["Ann", "Bob"], title: "", p: 0, c });
    assert.equal(s.open, x.steps.length);
    assert.ok(s.rows.length && s.rows.every((r) => r.street === 1));
    const own = await R.storyOf({ tree, steps: [...x.steps, C.name(C.COMBOS[c][0])], names: ["Ann", "Bob"], title: "", p: 0, c });
    assert.match(own.rows.at(-1).end, /your own cards/);
  }
});

// "Remember from this flop" and "Side by side" (js/flop-notes.js): every sentence is worked out anew from the stored solutions, by code of its own. A sentence without a rule here fails.
//   node --test trainer/test/study/notes.test.mjs        some flops of every pot; EVERY=1 takes all of them, EVERY=5 one in five
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { install, stopWorkers } from "../core/shim.mjs";
install({ library: "bare" });
const { libraryIndex, openFlop } = await import("../../web/js/tree.js");
const { COMBOS, CLASS, names, parse, prettyAll } = await import("../../web/js/cards.js");
const { seatsOf, isAggro, grade, counts } = await import("../../web/js/model.js");
const { KINDS, kindOn, withHand } = await import("../../web/js/range-score.js");
const { spotAt } = await import("../../web/js/range-spots.js");
const { equity } = await import("../../web/js/engine.js");
const { times } = await import("../../web/js/plain.js");
const { listSay } = await import("../../web/js/hands.js");
const { sureEntry } = await import("../../web/js/drills.js");
const N = await import("../../web/js/flop-notes.js");
after(stopWorkers);
const all = await libraryIndex();

const STRONG = ["big", "set", "two", "over", "top"];
const add = (l) => l.reduce((a, b) => a + b, 0);
const clash = (a, b) => COMBOS[a].some((x) => COMBOS[b].includes(x));
const MANY = Object.fromEntries(KINDS.map(([k, , m]) => [m, k]));
/** "about 35%", "less than 5%" as a range of numbers. */
const span = (t) => (/less than 5%/i.test(t) ? [0, 0.025] : /more than 95%/i.test(t) ? [0.975, 1] : ((x) => [x / 100 - 0.0251, x / 100 + 0.0251])(+/(\d+)%/.exec(t)[1]));
const within = (x, t, why) => { const [a, b] = span(t); assert.ok(x >= a - 1e-9 && x <= b + 1e-9, `${why}: ${x} is not ${t}`); };
const whole = (x, t, why) => assert.ok(Math.abs(x * 100 - t) <= 0.51, `${why}: ${x} is not ${t}%`);

/** Weights of a player's hands, each as often as it is dealt against the other range. The slow and plain way. */
function weights(reach, p, board) {
  const foe = [...reach[1 - p]].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !COMBOS[c].some((x) => board.includes(x)));
  const out = new Map();
  reach[p].forEach((w, c) => { if (w > 0 && !COMBOS[c].some((x) => board.includes(x))) out.set(c, w * add(foe.map(([d, y]) => (clash(c, d) ? 0 : y)))); });
  const t = add([...out.values()]);
  for (const [c, w] of out) out.set(c, w / t);
  return out;
}
const part = (m, ok) => add([...m].filter(([c]) => ok(c)).map(([, w]) => w));
/** One decision, hand by hand: shares and marks by kind. */
async function look(x, steps) {
  const d = await spotAt(x, steps);
  const v = d.view;
  const w = weights(v.reach, v.player, v.board);
  const by = {};
  let [bet, stop] = [0, 0];
  const rest = v.acts.findIndex((a) => a.t === "x" || a.t === "f");
  for (const [c, m] of w) {
    const q = v.at(c);
    if (!q) continue;
    const t = add(q.freq);
    const o = (by[kindOn(COMBOS[c], v.board)] ??= { w: 0, bet: 0, stop: 0, stopWrong: 0, goWrong: 0, both: 0, lossStop: 0, lossGo: 0 });
    const f = q.freq.map((y) => y / t);
    const g = v.acts.map((_, i) => grade(withHand(d, c), i));
    const wrong = g.map((y) => counts(y) && y.score < 100);
    const right = g.map((y) => counts(y) && y.score >= 100);
    const go = v.acts.map((_, i) => i).filter((i) => i !== rest);
    o.w += m; o.bet += m * add(f.filter((_, i) => isAggro(v.acts[i]))); o.stop += m * f[rest];
    if (wrong[rest]) (o.stopWrong += m), (o.lossStop += m * g[rest].loss);
    if (go.every((i) => wrong[i])) (o.goWrong += m), (o.lossGo += m * Math.min(...go.map((i) => g[i].loss)));
    if (right[rest] && go.some((i) => right[i])) o.both += m;
    bet += m * add(f.filter((_, i) => isAggro(v.acts[i])));
    stop += m * f[rest];
  }
  return { v, by, bet, stop, both: add(Object.values(by).map((o) => o.both)) };
}
const eqOf = (a, b, board) => equity({ a, b, board: names(board) }).then((r) => r.equity);
const list = (r) => [...r].map((w, c) => [c, w]).filter(([, w]) => w > 0);

async function truth(x) {
  const b = N.bettor(x);
  const { reach, board } = await (await openFlop(x.id)).node([]);
  const [A, D] = [b, 1 - b].map((p) => seatsOf(x)[x.seats[p]]);
  const isStrong = (c) => STRONG.includes(kindOn(COMBOS[c], board));
  return { x, b, A, D, reach, board, eq: await eqOf(list(reach[b]), list(reach[1 - b]), board), sA: part(weights(reach, b, board), isStrong), sD: part(weights(reach, 1 - b, board), isStrong), first: await look(x, b ? [0] : []) };
}
const flopBet = (y, b) => { const n = b ? y.reply : y.root; return add(n.mix.filter((_, i) => n.acts[i].t === "b")); };

const HOW = [["bets nearly everything", 0.85, 1.01], ["bets most hands", 0.6, 0.85], ["bets about half of its hands", 0.4, 0.6], ["checks most hands and bets some", 0.15, 0.4], ["checks nearly everything", -1, 0.15]];
const FOLD = [["folds most hands", 0.6, 1.01], ["folds about half of its hands", 0.4, 0.6], ["keeps most hands and folds some", 0.15, 0.4], ["folds hardly anything", -1, 0.15]];
const inside = (l, t, x) => { const r = l.find(([w]) => t.endsWith(w)); assert.ok(r, `no rule for "${t}"`); assert.ok(x >= r[1] - 1e-9 && x < r[2] + 1e-9, `"${t}" but it is ${x}`); };

/** Rows of kinds: each kind common enough stands in exactly the right one. */
function rows(r, by, yes, [a, z, m]) {
  const is = { [a]: [], [z]: [], [m]: [] };
  for (const [k] of KINDS) if (by[k]?.w >= 0.01) { const f = yes(by[k]) / by[k].w; is[f >= 0.65 ? a : f <= 0.35 ? z : m].push(k); }
  const full = Object.entries(is).filter(([, l]) => l.length);
  assert.equal(r.length, full.length, "a row is missing");
  for (const [t, said] of r) {
    if (said === "Every kind of hand") assert.equal(full.length, 1);
    else if (said === "Everything else") assert.ok(r.at(-1)[0] === t && is[t].length >= 5);
    else assert.equal(said.toLowerCase(), listSay(is[t]).toLowerCase(), t);
  }
}

/** Takes known sentences away one by one; what is left has no rule. */
function reader(text) {
  let left = text;
  return { take(re) { const m = re.exec(left); if (m) left = (left.slice(0, m.index) + left.slice(m.index + m[0].length)).trim(); return m; }, done: (of) => assert.equal(left, "", `no rule for this in ${of}`) };
}

async function checkNotes(x) {
  const f = await N.factsOf(x, all);
  if (!f) return assert.ok(N.bettor(x) && x.root.mix[0] < 0.05), null;
  const t = await truth(x);
  const l = N.notes(f);
  assert.ok(l.length <= 6 && l.length >= 2, `${l.length} notes`);
  const { A, D, first } = t;
  const answer = l.find((n) => n.id === "answer");
  const second = answer && (await look(x, answer.steps));
  for (const n of l) {
    const r = reader(n.text);
    if (n.id === "ahead") {
      const who = /^(\w+) is ahead/.exec(n.head)?.[1];
      assert.ok(who ? (who === A ? t.eq : 1 - t.eq) >= 0.5395 : t.eq > 0.4595 && t.eq < 0.5405, n.head);
      const m = r.take(/^(?:But it is not a matter of strong hands: |But )?(\w+) (?:has|also has) more of the strong hands \(a good top pair or better\)\.$/);
      if (m) {
        const gap = m[1] === A ? t.sA - t.sD : t.sD - t.sA;
        assert.ok([A, D].includes(m[1]) && gap >= 0.0395, n.text);
        assert.equal(/also/.test(n.text), m[1] === who); // "also" only for the player who is ahead
      } else assert.ok(r.take(/^(?:But it is not a matter of strong hands: both|Both) have about as many strong hands \(a good top pair or better\)\.$/) && Math.abs(t.sA - t.sD) < 0.0405, n.text);
      const g = /^Equity: \w+ (\d+)%, \w+ (\d+)%\. Strong hands: \w+ (\d+)%, \w+ (\d+)%\.$/.exec(n.figures);
      [t.eq, 1 - t.eq, t.sA, t.sD].forEach((y, i) => whole(y, +g[i + 1], n.figures));
    } else if (n.id === "bet") {
      assert.equal(n.head.startsWith("After a check "), !!t.b);
      inside(HOW, n.head, first.bet);
      const pot = all.filter((y) => y.w > 0 && y.match === x.match);
      const W = add(pot.map((y) => y.w));
      const mean = add(pot.map((y) => y.w * flopBet(y, t.b))) / W;
      const mine = flopBet(x, t.b);
      const edge = (t.eq >= 0.54) - (t.eq <= 0.46) + (t.sA - t.sD >= 0.04) - (t.sD - t.sA >= 0.04);
      if (r.take(/That fits: the stronger range can bet often\./)) assert.ok(edge > 0 && first.bet >= 0.6);
      if (r.take(/That fits: with the weaker range, checking comes first\./)) assert.ok(edge < 0 && first.bet < 0.4);
      if (r.take(/Being stronger is no order to bet\./)) assert.ok(edge > 0 && first.bet < 0.4);
      if (r.take(/That is not for strength: many of these bets want a fold\./)) assert.ok(edge <= 0 && first.bet >= 0.6 && second.stop >= second.v.toCall / (second.v.pot + second.v.toCall) - 1e-9);
      const m = r.take(/This is one of the flops \w+ bets (more|less) than usual\./);
      if (m) {
        const s = m[1] === "more" ? 1 : -1;
        assert.ok(s * (mine - mean) >= 0.07 && add(pot.filter((y) => s * (flopBet(y, t.b) - mine) > 0.007).map((y) => y.w)) / W <= 0.25, n.text);
      }
      if (r.take(/That is about as often as on other flops\./)) assert.ok(Math.abs(mine - mean) < 0.09, n.text);
      if (r.take(/With most hands a bet and a check are both right, so do not agonise over it\./)) assert.ok(sureEntry(x) && first.both >= 0.6);
      const g = /^Bets (.+?) here(?:, (.+?) on average over (\d+) flops)?\.$/.exec(n.figures);
      within(first.bet, g[1], n.figures);
      if (g[2]) within(mean, g[2], n.figures), assert.equal(+g[3], pot.length);
      rows(n.rows, first.by, (o) => o.bet, ["Mostly bet", "Mostly check", "Either way"]);
    } else if (n.id === "lead") {
      const y = flopBet({ root: x.root }, 0);
      assert.ok(t.b === 1 && y >= 0.15 && /often/.test(n.head) === y >= 0.5 && n.head.startsWith(D));
      assert.ok(r.take(new RegExp(`^So a check from ${D} is not automatic here\\. As ${A}, know what you do against a bet, too\\.$`)));
      within(y, n.figures, "lead");
    } else if (n.id === "pairs") {
      const weak = (c) => ["mid", "low", "topweak"].includes(kindOn(COMBOS[c], t.board));
      const o = ["mid", "low", "topweak"].map((k) => first.by[k]).filter(Boolean);
      assert.ok(add(o.map((y) => y.stop)) / add(o.map((y) => y.w)) >= 0.6, "they do not mostly check");
      const mine = list(first.v.reach[t.b]).filter(([c]) => weak(c));
      const foe = list(second.v.reach[1 - t.b]);
      const stay = foe.map(([c, w]) => { const q = second.v.at(c); return [c, q ? w * (1 - q.freq[0] / add(q.freq)) : 0]; }).filter(([, w]) => w > 0);
      const [e, s] = [await eqOf(mine, foe, t.board), await eqOf(mine, stay, t.board)];
      assert.ok(e >= 0.5 && s <= 0.45);
      assert.ok(r.take(/^They are ahead of what \w+ holds, but behind what stays in after a bet\. A bet mostly folds out what they beat\.$/));
      // "mostly folds out what they beat": against the hands that fold they are ahead.
      const gone = foe.map(([c, w]) => { const q = second.v.at(c); return [c, q ? (w * q.freq[0]) / add(q.freq) : 0]; }).filter(([, w]) => w > 0);
      assert.ok(await eqOf(mine, gone, t.board) > 0.5);
      const g = n.figures.match(/\d+(?=%)/g);
      whole(e, +g[0], n.figures), whole(s, +g[1], n.figures);
    } else if (n.id === "answer") {
      const bets = (t.b ? x.reply : x.root);
      const i = n.steps.at(-1);
      assert.ok(isAggro(bets.acts[i]) && bets.mix[i] === Math.max(...bets.mix.filter((_, j) => isAggro(bets.acts[j]))) && bets.mix[i] >= 0.05, "not the usual bet");
      const g = /^Against (?:all-in|a bet of (\d+)% of the pot) (\w+) (.+)$/.exec(n.head);
      if (g[1]) whole(bets.acts[i].to / x.pot, +g[1], n.head);
      assert.equal(g[2], D);
      inside(FOLD, g[3], second.stop);
      const need = second.v.toCall / (second.v.pot + second.v.toCall);
      const m = r.take(/^A call has to win (.+?), before any later bets\./);
      assert.equal(m[1], times(need));
      const low = second.by.low;
      if (r.take(/That is cheap enough for low pairs to go on\./)) assert.ok(need <= 0.22 && low.stop / low.w <= 0.35 + 1e-9);
      if (r.take(/That is too much for low pairs\./)) assert.ok(need >= 0.28 && low.stop / low.w >= 0.65 - 1e-9);
      const up = r.take(/^\w+ also raises now and then, (.+?) of the time\.$/);
      if (up) within(second.bet, up[1], n.text), assert.ok(second.bet >= 0.1);
      const h = /^Folds (.+?)\. A call needs (\d+)%\.$/.exec(n.figures);
      within(second.stop, h[1], n.figures), whole(need, +h[2], n.figures);
      rows(n.rows, second.by, (o) => o.w - o.stop, ["Mostly stay in", "Mostly fold", "Some of each"]);
    } else if (n.id === "slip") {
      assert.ok(sureEntry(x), "a mistake is named in a pot the solver is not sure of");
      const m = /^As (\w+), (?:do not fold (.+) to this bet|let (.+) go|do not slow-play (.+)|do not bet (.+))$/.exec(n.head);
      const [k, play] = [[2, "fold"], [3, "stay"], [4, "check"], [5, "bet"]].filter(([i]) => m[i]).map(([i, p]) => [MANY[m[i]], p])[0];
      const s = play === "fold" || play === "stay" ? second : first;
      assert.equal(m[1], s === second ? D : A);
      const o = s.by[k];
      const [w, loss] = play === "fold" || play === "check" ? [o.stopWrong, o.lossStop] : [o.goWrong, o.lossGo];
      const g = r.take(/^(?:Folding|Going on with|Checking|Betting) them is a mistake with (nearly all|most) of them\. It is easy to miss, because one of these costs little, but it adds up\.$/);
      assert.ok(w / o.w >= (g[1] === "most" ? 0.5 : 0.85) - 1e-9, `${w / o.w} is not ${g[1]}`);
      assert.ok(loss / w <= 0.25 * x.pot + 1e-9 && loss / w >= 0.02 * x.pot - 1e-9);
      const h = /^Gives up about ([\d.]+) bb each time\. (.+?) of \w+'s hands here are of this kind\.$/.exec(n.figures);
      assert.ok(Math.abs(loss / w - h[1]) <= 0.0501, n.figures);
      within(o.w, h[2], n.figures);
    } else assert.fail(`no rule for ${n.id}`);
    r.done(`${x.id} ${n.id}`);
  }
  return l;
}

const words = (x, job) => (job === "bet" ? (x >= 0.65 ? "mostly bet" : x <= 0.35 ? "mostly check" : "do some of each") : x >= 0.65 ? "mostly stay in" : x <= 0.35 ? "mostly fold" : "do some of each");
async function checkPair(x, y, job) {
  const p = await N.pairOf(x, y, job);
  const l = N.pairSays(p);
  if (p.sides.some((s) => !s)) return assert.equal(l.length, 0), null;
  const b = N.bettor(x);
  const T = [];
  const who = [await truth(x), await truth(y)];
  const opens = [x, y].map((z) => z.line.find((s) => s[0] === "r")?.slice(1));
  const differ = [who[0].A !== who[1].A, who[0].D !== who[1].D, opens[0] !== opens[1]];
  if (!p.same) assert.equal(differ.filter(Boolean).length, 1, "more than one thing is different before these flops");
  const before = (t, i) => (differ[0] ? `${t.A}'s raise` : differ[1] ? `${t.D}'s call` : `a ${opens[i]} bb open`);
  for (const [i, z] of [x, y].entries()) {
    const t = await truth(z);
    const d = await look(z, p.sides[i].steps);
    const behind = part(weights(d.v.reach, b, d.v.board), (c) => STRONG.includes(kindOn(COMBOS[c], d.v.board)));
    T.push({ ...t, d, behind, go: job === "bet" ? d.bet : 1 - d.stop, on: p.same ? `on ${prettyAll(parse(z.board))}` : `after ${before(t, i)}`, share: d.v.toCall && Math.round(((d.v.bets[b]) / z.pot) * 100), need: d.v.toCall / (d.v.pot + d.v.toCall) });
  }
  assert.notEqual(T[0].on, T[1].on);
  const at = (s) => T.find((t) => s.toLowerCase().includes(t.on.toLowerCase())) || assert.fail(`neither side is named: ${s}`);
  const other = (t) => T.find((u) => u !== t);
  for (const s of l) {
    const r = reader(s.text);
    if (s.id === "gap") {
      const m = r.take(/^(.+? (?:\d+%|5%|95%)) (.+?), (.+?%) (.+?)\.(?=$| A gap this)/);
      within(T[0].go, m[1], s.text), within(T[1].go, m[3], s.text);
      assert.ok(m[2] === T[0].on && m[4] === T[1].on);
      const d = Math.abs(T[0].go - T[1].go);
      if (/^No clear difference/.test(s.head)) assert.ok(d < 0.1001 && r.take(/^A gap this small can come from the solving itself\.$/));
      else { const t = at(s.head); assert.ok(t.go > other(t).go && d >= 0.0999 && /far more/.test(s.head) === d >= 0.25 - 1e-9, s.head); }
      assert.equal(/bets/.test(s.head), job === "bet");
    } else if (s.id === "why" && job === "bet") {
      const edge = (t) => t.sA - t.sD;
      const t = T.find((u) => s.text.toLowerCase().startsWith(u.on.toLowerCase()));
      let m;
      if ((m = r.take(/^.+? (?:is further ahead overall)( and has a bigger edge over .+? in strong hands)?\.$/))) assert.ok(t.eq - other(t).eq >= 0.0195 && (!m[1] || edge(t) - edge(other(t)) >= 0.0395) && t.go > other(t).go);
      else if (r.take(/^.+? has a bigger edge over .+? in strong hands\.$/)) assert.ok(edge(t) - edge(other(t)) >= 0.0395 && t.go > other(t).go);
      else if (r.take(/^.+? is, if anything, less strong against .+?\. More betting does not have to mean more strength\.$/)) assert.ok(t.go > other(t).go && t.eq - other(t).eq < 0.0205 && edge(t) - edge(other(t)) < 0.0405 && (other(t).eq - t.eq >= 0.0195 || edge(other(t)) - edge(t) >= 0.0395));
      else if (r.take(/^That is about the same on both\. Look at the hands one by one\.$/)) assert.ok(Math.abs(T[0].eq - T[1].eq) < 0.0205 && Math.abs(edge(T[0]) - edge(T[1])) < 0.0405);
      else if (r.take(/^.+? is further ahead overall, and still does not bet clearly more\.$/)) assert.ok(t.eq - other(t).eq >= 0.0195 && t.go - other(t).go < 0.1001);
    } else if (s.id === "why") {
      assert.equal(T[0].share, T[1].share, "the price is not the same");
      if (r.take(/^The bet means less .+: fewer of the hands behind it are strong\. The price is the same on both\.$/)) { const t = at(s.text); assert.ok(t.go > other(t).go && other(t).behind - t.behind >= 0.0395); }
      else if (r.take(/^The price is the same and the hands behind the bet are not clearly weaker .+\. So look at what the caller holds\.$/)) { const t = at(s.text); assert.ok(t.go > other(t).go && other(t).behind - t.behind < 0.0405); }
    } else if (s.id === "open") {
      const m = r.take(/^Both come to the flop with other hands, and there is more in the pot after a ([\d.]+) bb open \(([\d.]+) against ([\d.]+) bb\)\. So this is about the whole hand and not about the flop alone\.$/);
      const [small, big] = [x, y].sort((a, b) => a.pot - b.pot);
      assert.ok(+m[2] === small.pot && +m[3] === big.pot && m[1] === big.line.find((s) => s[0] === "r").slice(1));
    } else if (s.id === "price") {
      const m = r.take(/^The solver mostly uses (\S+?)(?: of the pot)? (?:on|after) .+? and (\S+) (?:on|after) .+, so the price differs as well\.$/);
      assert.notEqual(T[0].share, T[1].share);
      [m[1], m[2]].forEach((q, i) => q !== "All-in" && assert.equal(parseInt(q), T[i].share));
    } else if (s.id === "mix") {
      const m = r.take(/^.+? holds more (.+?) (?:on|after) .+?: (\d+)% of the range, against (\d+)%\.$/);
      const t = at(s.text);
      const [a, z] = [t, other(t)].map((u) => u.d.by[MANY[m[1]]]?.w || 0);
      assert.ok(a - z >= 0.0795), whole(a, +m[2], s.text), whole(z, +m[3], s.text);
      const top = Math.max(...KINDS.map(([k]) => Math.abs((T[0].d.by[k]?.w || 0) - (T[1].d.by[k]?.w || 0))));
      assert.ok(Math.abs(a - z - top) < 1e-6, "not the biggest difference");
    } else if (s.id === "kind") {
      const m = r.take(/^They (mostly \w+(?: in)?|do some of each) (.+?) and (mostly \w+(?: in)?|do some of each) (.+?)\.(?=$| A bet| Going)/);
      const o = T.map((t) => t.d.by[MANY[s.head.replace("Watch the ", "")]]);
      const go = o.map((q) => (job === "bet" ? q.bet : q.w - q.stop) / q.w);
      assert.ok(m[2] === T[0].on && m[4] === T[1].on && m[1] === words(go[0], job) && m[3] === words(go[1], job) && Math.abs(go[0] - go[1]) >= 0.1999, s.text);
      const free = r.take(/^(?:A bet and a check|Going on and folding) are mostly both right with them, so this is a habit of the solver and no rule to learn\.$/);
      assert.equal(!!free, sureEntry(x) && sureEntry(y) && o.every((q) => q.both / q.w >= 0.5));
    } else if (s.id === "none") {
      assert.ok(r.take(/^The common kinds of hands that both have are mostly played the same way\.$/));
      for (const [k] of KINDS) { const o = T.map((t) => t.d.by[k]); if (o.every((q) => q?.w >= 0.0201)) { const go = o.map((q) => (job === "bet" ? q.bet : q.w - q.stop) / q.w); assert.ok(Math.abs(go[0] - go[1]) < 0.2001 || words(go[0], job) === words(go[1], job), k); } }
    } else assert.fail(`no rule for ${s.id}`);
    r.done(`${x.id} and ${y.id}, ${job}, ${s.id}`);
  }
  if (process.env.EVERY || turn++ % 2 === 0) await checkReasons(p, T, x, y, job); // every second comparison: each reason asks the engine twice
  return l;
}
/** The reasons by kind of hand: equity of the kind alone, asked of the engine by itself, and never a reason that points the other way. */
const reasons = {};
let turn = 0;
async function checkReasons(p, T, x, y, job) {
  const why = await N.kindsWhy(p);
  const bets = (o) => (job === "bet" ? o.bet : o.w - o.stop) / o.w;
  assert.ok(Object.keys(why).length <= 4);
  for (const [id, text] of Object.entries(why)) {
    const [a, b] = T.map((t) => bets(t.d.by[id]));
    assert.ok(Math.abs(a - b) >= 0.1999, `${id}: played alike`);
    const [t, u] = a > b ? T : [T[1], T[0]];
    if (/^Both plays are mostly right/.test(text)) { assert.ok(sureEntry(x) && sureEntry(y) && T.every((z) => z.d.by[id].both / z.d.by[id].w >= 0.5)); reasons.either = (reasons.either || 0) + 1; continue; }
    const [e, f] = await Promise.all([t, u].map(async ({ d: { v } }) => {
      const list = (r, ok) => [...r].map((w, c) => [c, w]).filter(([c, w]) => w > 0 && !COMBOS[c].some((z) => v.board.includes(z)) && ok(c));
      return (await equity({ a: list(v.reach[v.player], (c) => kindOn(COMBOS[c], v.board) === id), b: list(v.reach[1 - v.player], () => true), board: names(v.board) })).equity;
    }));
    const others = (z) => add(Object.entries(z.d.by).filter(([i, o]) => i !== id && (o.w - o.stop) / o.w >= 0.65).map(([, o]) => o.w));
    const say = `${x.id} ${y.id} ${job} ${id}: ${text} (${e}, ${f})`;
    const rule = [[/^They win more often against the bet /, job === "answer" && e - f >= 0.039], [/^They win more often .+, so more of them can bet for value\.$/, job === "bet" && e - f >= 0.039 && e >= 0.499], [/^They win more often .+, and that fits\.$/, job === "bet" && e - f >= 0.039 && e < 0.501],
      [/^They win less often .+\. Checking is worth less, so more of them bet as a bluff\.$/, job === "bet" && f - e >= 0.039 && e < 0.401], [/^The bet is smaller .+, so going on costs less\.$/, job === "answer" && u.need - t.need >= 0.0199],
      [/^(?:On|After) .+ there are more other hands that go on, so fewer of these have to\.$/, job === "answer" && others(u) - others(t) >= 0.0795],
      [/^The whole range (bets|goes on) more .+, and they go along\.$/, t.go - u.go >= 0.0999], [/^Neither how often they win nor the rest of the range explains it, so there is no reason to learn here\.$/, t.go - u.go < 0.1001 && e - f < 0.041]].findIndex(([re, fits]) => re.test(text) && (assert.ok(fits, say), true));
    assert.ok(rule >= 0, `no rule: ${say}`);
    if (rule < 7) assert.ok(text.toLowerCase().includes((rule === 5 ? u : t).on.toLowerCase()), say);
    reasons[rule] = (reasons[rule] || 0) + 1;
  }
}

const pots = Object.values(all.reduce((o, x) => ((o[x.match] ??= []).push(x), o), {}));
const step = +process.env.EVERY || 0;
/** By default two flops of every pot, and more of the four that count most, spread over the list. */
const sample = pots.flatMap((l) => { const n = step ? Math.ceil(l.length / step) : l.length > 40 ? 10 : 2; return Array.from({ length: n }, (_, i) => l[Math.floor((i * l.length) / n)]); });
const seen = {};
const note = (l) => l?.forEach((n) => (seen[n.id] = (seen[n.id] || 0) + 1));

test("every sentence to remember is what the solution says", async () => {
  const bad = [];
  for (const x of sample) try { note(await checkNotes(x)); } catch (e) { bad.push(`${x.id}: ${e.message}`); }
  assert.deepEqual(bad, []);
  console.log(`${sample.length} flops`, seen);
});
test("so is every sentence about two flops, or two seats", async () => {
  const bad = [];
  const n = {};
  let pairs = 0;
  for (const x of sample) {
    const seats = N.others(x, all);
    for (const y of [N.contrast(x, all) || N.alike(x, all).at(-1), ...["raiser", "caller", "size"].map((w) => seats.find((s) => s.what === w)?.x)].filter(Boolean)) for (const job of ["bet", "answer"]) try {
      const l = await checkPair(x, y, job);
      if (l) pairs++;
      l?.forEach((s) => (n[s.id] = (n[s.id] || 0) + 1));
    } catch (e) { bad.push(`${x.id} ${y.id} ${job}: ${e.message}`); }
  }
  assert.deepEqual(bad, []);
  console.log(`${pairs} comparisons`, n, "reasons", reasons);
  assert.ok(["either", 0, 1, 2, 3, 4, 5, 6, 7].filter((k) => reasons[k]).length >= 6, "hardly any kind of reason was tried");
  assert.ok(["gap", "why", "price", "mix", "kind", "none", "open"].every((k) => n[k]), "a kind of sentence was never tried");
});
test("a flop that looks alike is of the same pot, close in rank and bet differently", () => {
  let n = 0;
  for (const x of all) {
    const y = N.contrast(x, all);
    if (!y) continue;
    n++;
    const b = N.bettor(x);
    assert.ok(y.match === x.match && y.id !== x.id && Math.abs(flopBet(x, b) - flopBet(y, b)) >= 0.148); // shares in the list are rounded
    const [p, q] = [x, y].map((z) => parse(z.board).map((c) => c >> 2).sort((a, c) => c - a));
    assert.ok(add(p.map((r, i) => Math.abs(r - q[i]))) <= 6);
  }
  assert.ok(n > all.length / 4, `only ${n} of ${all.length}`);
});
test("the same flop with one thing changed before it: the raiser, the caller or the size of the open", () => {
  const l = N.others(all.find((x) => x.id === "co-bb-Jh7s4s"), all);
  assert.deepEqual(l.filter((y) => y.what === "raiser").map((y) => y.by).sort(), ["BTN's raise", "HJ's raise", "UTG's raise"]);
  const k = ["raiser", "caller", "size"].map((w) => all.reduce((n, x) => n + N.others(x, all).filter((y) => y.what === w).length, 0));
  assert.ok(k.every((n) => n > 200), `${k}`);
  for (const x of all) for (const y of N.others(x, all)) assert.ok(y.x.board === x.board && y.x.pot_type === x.pot_type && y.x.match !== x.match, `${x.id} ${y.x.id}`);
});
test("one hand on both flops is read from its own suits", async () => {
  const [x, y] = ["btn-bb-Kh8s7s", "btn-bb-Ks8c3d"].map((id) => all.find((z) => z.id === id));
  const p = await N.pairOf(x, y, "bet");
  for (const k of [0, 14, 100, 168]) N.handOn(p, k).forEach((o, i) => {
    const v = p.sides[i].v;
    const m = [...v.hands].filter(([c]) => CLASS[c] === k && v.reach[v.player][c] > 0);
    const w = add(m.map(([c]) => v.reach[v.player][c]));
    if (!o) return assert.ok(w < 0.02);
    assert.ok(Math.abs(o.n - w) < 1e-6);
    assert.ok(Math.abs(o.go - add(m.map(([c, q]) => (v.reach[v.player][c] * add(q.freq.filter((_, j) => isAggro(v.acts[j])))) / add(q.freq))) / w) < 1e-6);
  });
});

// What a script can tell about the app's own reasons: does the idea "to reuse" fit the decision above it?
// Everything is worked out again here, not taken from why.js. Used by reasons.mjs and why.test.mjs.
import { cards as C, model } from "./app.mjs";

const sum = (l) => l.reduce((a, b) => a + b, 0);
const near = (a, b) => Math.abs(a - b) <= 1;

export function reasonFaults(d, w) {
  const out = [];
  const { tip, lines } = w;
  const all = [...lines, tip].join(" ");
  // The kind of action played most, then the most common size of it.
  const share = (t) => sum(d.freq.filter((_, i) => (model.isAggro(d.acts[i]) ? "r" : d.acts[i].t) === t));
  const most = d.street ? ["f", "x", "c", "r"].reduce((a, b) => (share(b) > share(a) ? b : a)) : null;
  const ok = d.freq.map((x, i) => (!most || (model.isAggro(d.acts[i]) ? "r" : d.acts[i].t) === most ? x : -1));
  const top = ok.indexOf(Math.max(...ok));
  const best = d.acts[top];
  const need = d.toCall > 0 ? model.price(d).need : null;
  const bad = (re, why, text = tip) => re.test(text) && out.push(`${why}: ${re.exec(text)[0]}`);
  if (/NaN|undefined|null|\u2014|Infinity|\s\s|\.\./.test(all)) out.push("broken text");
  if (!d.street && lines.some((l) => /contradicts itself/.test(l))) return out;
  if (tip.length > 230) out.push(`tip of ${tip.length} characters`);
  if (tip.split(/[.?!]\s/).length > 4) out.push("tip of more than four sentences");
  bad(/folds with|\+ (gut|open|flush|nut)|no flush/, "clumsy words", all);

  // Two choices are only "both fine" when the solution cannot tell them apart.
  if (/both (choices )?(are )?fine|worth the same/.test(tip)) {
    const kind = (a) => (model.isAggro(a) ? "r" : a.t);
    const pot = Math.max(d.toCall > 0 ? model.price(d).win : d.pot, 1);
    const other = d.ev ? Math.max(...d.ev.filter((_, i) => kind(d.acts[i]) !== kind(best))) : NaN;
    if (!d.ev || Math.max(...d.ev) - Math.min(other, d.ev[top]) > 0.011 * pot + (d.view.exploit || 0) * pot) out.push("calls two choices equal that are not");
  }
  if (!d.street) {
    // The line drawn on the chart: every hand it names plays, and the player's own hand is on the right side.
    const v = d.view;
    const blinds = [d.seats[d.hero.seat].name, ...v.log.filter((l) => l.a.t !== "f").map((l) => d.seats[l.seat].name)].every((x) => /^[SB]B$/.test(x));
    if (blinds) bad(/raiser's seat|against the first seat/i, "speaks of seats, blind against blind");
    if (v.raises === 0) bad(/early seats and widen/i, "says nothing about this seat");
    if (v.raises === 0 && best.t === "c") bad(/raise (limpers )?with hands/i, "tells to raise a hand that calls");
    if (best.t === "x") bad(/do not get involved/i, "tells to stay out of a pot that is free");
    const f = d.acts.findIndex((a) => a.t === "f");
    const plays = (k) => (f >= 0 ? 1 - v.grid[k][f] : sum(v.grid[k].filter((_, i) => model.isAggro(d.acts[i]))));
    const reach = v.seats[v.seat].reach;
    const mine = C.classOf(...d.hero.cards);
    const m = /(?:is the only |every )?(?:pocket pair|(?:suited|offsuit) \w+-high hand)s?[^.]*/.exec(tip);
    if (m) {
      const [hi, lo] = [Math.max(Math.floor(mine / 13), mine % 13), Math.min(Math.floor(mine / 13), mine % 13)];
      const at = (x) => (hi === lo ? x * 14 : Math.floor(mine / 13) > mine % 13 ? hi * 13 + x : x * 13 + hi);
      const list = Array.from({ length: hi === lo ? 13 : hi }, (_, x) => at(x)).filter((k) => v.grid[k] && reach[k] >= 0.1);
      const up = list.reverse(); // best first
      const idx = (t) => up.indexOf(C.classFrom(t));
      const [, only] = /(\w+) is the only/.exec(tip) || [];
      const [, end] = /down to ([2-9TJQKA]{2}[so]?)/.exec(m[0]) || [];
      const [, from, to] = /and again (?:from|with) (\w+)(?: to (\w+))?/.exec(m[0]) || [];
      const all = /^every .*(plays|continues|raises)$/.test(m[0]);
      const inside = new Set(all ? up : only ? [C.classFrom(only)] : end ? up.slice(0, idx(end) + 1) : []);
      if (from) for (let i = idx(from); i <= idx(to || from); i++) inside.add(up[i]);
      for (const k of inside) if (plays(k) < 0.5) out.push(`${C.className(k)} does not play`);
      const missed = up.filter((k) => !inside.has(k) && plays(k) >= 0.5);
      if (missed.length > 1) out.push(`leaves out ${missed.map(C.className).join(" ")}`);
      if (inside.has(mine) !== plays(mine) >= 0.5) out.push("puts this hand on the wrong side of the line");
    }
    if (v.log.some((l) => l.a.t === "c" && l.seat > 1) && lines.some((l) => /gets here with 6\d%/.test(l))) out.push("presents an assumed limper as the solver's");
    return out;
  }

  const r = C.read(d.hero.cards, d.board);
  const draw = r.draws.some((x) => x.k !== "backdoor");
  const river = d.street === 3;
  const paired = r.group >= 2 && r.group < 5;
  if (!draw) bad(/\b(a|with a) draw\b/i, "talks about a draw this hand does not have");
  if (!paired) bad(/\b(middling|modest|single) pair\b|\ba pair has\b/i, "talks about a pair this hand does not have");
  if (r.group >= 2) bad(/\b(no|without a) pair\b|\bwith nothing\b|hand without/i, "calls a made hand nothing");
  if (r.cat !== "top pair" && r.cat !== "overpair") bad(/top pair and overpairs/i, "wrong hand");
  if (r.cat === "top pair" || r.cat === "overpair") bad(/middling pair/i, "wrong hand");
  if (paired && !draw) bad(/free card|something to gain from seeing/i, "talks about improving a made hand");
  if (r.group < 2 && r.cat !== "two overcards" && !r.draws.length) bad(/check for overcards and backdoor/i, "talks about draws this hand does not have");
  if (river) bad(/next card|later (cards|bets|streets)|one more card|see every card|can still improve|to improve/i, "cards to come on the river", all);
  if (!d.acts.some(model.isAggro)) bad(/does not have to raise|a raise (tends|would)/i, "talks about a raise that is not possible");
  if (d.eq?.hand > 0.55) bad(/good bluffs|with nothing/i, "calls a hand that is ahead a bluff");
  const behind = Math.min(...d.seats.map((s, i) => (s.folded ? Infinity : s.stack - (i === d.hero.seat ? d.toCall : 0))));
  if (behind > 0.01) bad(/facing an all-in|only two things count/i, "speaks of an all-in with money behind");
  if (paired) bad(/missed hand/i, "calls a pair a missed hand");
  if (paired && model.isAggro(best) && d.toCall > 0 && d.eq?.hand < 0.5) bad(/worse hands and draws will still go on/i, "calls a raise from behind a value raise");
  if (river && model.isAggro(best) && d.eq?.hand < 0.35) bad(/thin river bet|bet for value/i, "calls a bluff a value bet");
  if (best.t === "c" && d.ev && !d.proxy && d.ev[d.acts.findIndex((a) => a.t === "f")] > d.ev[top]) bad(/mostly call|calls to beat|add up the price/i, "sells a call the solution puts behind folding");
  const back = /gets back about (\d+)% of the pot and needs (\d+)%/.exec(all);
  if (back && +back[1] >= +back[2]) out.push(`says a call falls short: ${back[0]}`);
  if (best.t !== "f") bad(/^[^.]*let it go|too big for both|\bfold early\b|, fold\b|is a loss/i, "tells to fold");
  if (best.t === "f") bad(/mostly call|calls to beat|good raise|Raise a/i, "tells to go on");
  if (best.t === "x") bad(/^When you bet for value|^A bet of|^Good bluffs|^Bet a/i, "tells to bet");
  if (model.isAggro(best)) bad(/^Checking|like to check|check nearly everything|^With nothing, checking/i, "tells to check");
  const p = /win (?:.*? )?(\d+)%/.exec(tip);
  if (p && !near(+p[1], need * 100)) out.push(`price ${p[1]}% instead of ${Math.round(need * 100)}%`);
  const b = /A bet of (\d+)% .* folds? (\d+)%/.exec(tip);
  if (b && !near(+b[2], (100 * +b[1]) / (100 + +b[1]))) out.push(`folds ${b[2]}% for a bet of ${b[1]}%`);
  // More equity than the price asks for, and still a fold: that needs a word of explanation.
  const free = d.seats.some((s) => !s.folded && s.stack < 0.01);
  if (!river && !free && !d.proxy && best.t === "f" && d.eq?.hand > need + 0.04 && !lines.some((l) => /more bets are coming|more bets can follow: with those counted|bets still to come|worth about the same|close here|in the same solution/i.test(l))) out.push("a fold with enough equity left unexplained");
  // The words about the hand are about the player's hand.
  const say = lines.find((l) => /^You have /.test(l) && !/^You have more/.test(l));
  if (say && !say.startsWith(`You have ${r.text}`)) out.push(`wrong hand: ${say.slice(0, 50)}`);
  return out;
}

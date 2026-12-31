// The pictures of the multiway lessons (multiway-lessons.js). Every number is read from the stored pots when it is
// drawn, and the sentences are put together from those numbers, so a new library cannot make a lesson wrong.
import { h, fill, pct, sum } from "./util.js";
import { COMBOS, parse, prettyAll, read, combo } from "./cards.js";
import { actLabel, isAggro } from "./model.js";
import { cardRow } from "./table.js";
import { mixLine } from "./study-kit.js";
import { mdf } from "./theory.js";
import { and, betShare, byKind, checkedTo, exactness, foldShare, follow, judge, kindNames, multiIndex, openPot } from "./multiway-lib.js";

const MISSING = "The solved pots for this example are not on this device. The rest of the lesson does not depend on them.";

/** Both versions of a story, flop by flop: [{x, multi, solo}] for the flops stored with and without the extra players. */
export async function versions(match) {
  const ix = await multiIndex();
  const l = ix.filter((x) => x.match === match && ix.some((y) => y.id === x.solo));
  if (!l.length) throw new Error("nothing stored");
  return Promise.all(l.map(async (x) => ({ x, multi: await openPot(x.id), solo: await openPot(x.solo) })));
}

/** A picture with a choice of flops; `draw(version, all)` returns what goes under it. */
function onFlops(match, draw) {
  const out = h("div.stackv.mw-live", { "aria-busy": "true" }, h("p.soft", "Opening the solved pots"));
  versions(match).then((all) => {
    const body = h("div.stackv");
    const bar = h("div.mw-flops", { role: "group", "aria-label": "Flop" }, all.map((v, i) => h("button.mw-pot", { type: "button", "aria-pressed": String(!i), "aria-label": `Flop ${prettyAll(v.multi.cards)}`, onclick: (e) => {
      [...bar.children].forEach((b) => b.setAttribute("aria-pressed", String(b === e.currentTarget)));
      fill(body, draw(v, all));
    } }, cardRow(v.multi.cards, { small: true }))));
    fill(out, bar, body);
    fill(body, draw(all[0], all));
  }).catch((e) => (console.warn("lesson example:", e.message), fill(out, h("p.soft", MISSING)))).finally(() => out.removeAttribute("aria-busy"));
  return out;
}

const WORD = ["none", "one", "two", "three", "four", "five", "six", "seven"];
const mean = (l) => sum(l) / (l.length || 1);
const who = (pot, name) => and(pot.names.filter((n) => n !== name));
const line = (title, v, mix = v.mix, note) => h("div.mw-row", h("b", title), mixLine(mix, v.acts, v.pot), note && h("small.num", note));
const exact = (a, b) => h("details.mw-exact", h("summary", "How exact is this?"), h("p.soft", `With more players: ${exactness(a)}`), h("p.soft", `With one opponent: ${exactness(b)}`));
/** "more", "less" or "about as much", for two shares. */
const than = (a, b, gap = 0.03) => (a > b + gap ? "more" : a < b - gap ? "less" : "about as much");

/** How often the raiser bets the flop once it is checked round, against one opponent and against more. */
export function mwBet({ match, seat }) {
  return onFlops(match, ({ multi, solo }, all) => {
    const [a, b] = [checkedTo(multi, seat), checkedTo(solo, seat)];
    const both = all.map((v) => [checkedTo(v.multi, seat), checkedTo(v.solo, seat)]);
    const [ma, mb] = [0, 1].map((i) => mean(both.map((x) => betShare(x[i]))));
    const [ka, kb] = [byKind(a), byKind(b)];
    const air = (k, v) => (k.air ? betShare(v, k.air.mix) : 0);
    return [h("div.mw-rows", line(`Against ${who(solo, seat)}`, b, b.mix, `bets ${pct(betShare(b))}`), line(`Against ${who(multi, seat)}`, a, a.mix, `bets ${pct(betShare(a))}`)),
      h("p", `With nothing at all, no pair and no draw, ${seat} bets ${pct(air(kb, b))} of the time against one opponent and ${pct(air(ka, a))} against ${WORD[multi.names.length - 1]}.`),
      all.length > 1 && h("p.soft", `Over the ${all.length} flops shown here, ${seat} bets ${pct(mb)} of the time against one opponent and ${pct(ma)} against ${WORD[multi.names.length - 1]}: ${than(ma, mb)} with more players in.`), exact(a, b)];
  });
}

/** What each kind of hand does, and how often it would win at showdown, against one opponent and against more. */
export function mwKinds({ match, seat, only }) {
  return onFlops(match, ({ multi, solo }) => {
    const [a, b] = [checkedTo(multi, seat), checkedTo(solo, seat)];
    const [ka, kb] = [byKind(a), byKind(b)];
    const cell = (k, v) => (k ? [h("td.num", k.eq === null ? "" : pct(k.eq)), h("td.num", pct(betShare(v, k.mix)))] : [h("td"), h("td")]);
    return [h("div.scroll", h("table.mw-table", h("thead", h("tr", h("td"), h("th", { colspan: "2", scope: "colgroup" }, `Against ${who(solo, seat)}`), h("th", { colspan: "2", scope: "colgroup" }, `Against ${who(multi, seat)}`)), h("tr", h("td"), ["Wins", "Bets", "Wins", "Bets"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", kindNames(1).filter(([k]) => !only || only.includes(k)).map(([k, t]) => h("tr", h("th", { scope: "row" }, t), cell(kb[k], b), cell(ka[k], a)))))),
      h("p.soft", `${seat}'s hands on ${prettyAll(multi.cards)} once it is checked round. "Wins" is how often the hand would win if the rest were dealt out with everybody still in.`), exact(a, b)];
  });
}

const betLine = (pot, seat) => {
  const v = checkedTo(pot, seat);
  if (!v) return null;
  const list = v.acts.map((a, i) => [a, i]).filter(([a]) => isAggro(a)).sort((x, y) => v.mix[y[1]] - v.mix[x[1]]);
  return list.length ? { v, i: list[0][1], a: list[0][0], next: follow(v, ["b"]) } : null;
};
/** Everybody who faces the raiser's usual bet, with who is still behind them. */
export function mwOrder({ match, seat }) {
  return onFlops(match, ({ multi, solo }) => {
    const [m, s] = [betLine(multi, seat), betLine(solo, seat)];
    if (!m?.next || !s?.next) return h("p.soft", `${seat} hardly ever bets this flop, so there is nothing to compare. Try another one.`);
    const rows = [];
    for (let v = m.next; v && v.toCall > 0; v = follow(v, ["f"])) rows.push([v, v.behind]);
    const pair = (v) => byKind(v).pair;
    const say = (v, t) => {
      const p = pair(v);
      return h("div.mw-face", h("b", v.name), h("span.soft", t), mixLine(v.mix, v.acts, v.pot), h("small.num", p ? `Folds ${pct(foldShare(v))} in all, ${pct(foldShare(v, p.mix))} of its smaller pairs and weaker top pairs` : `Folds ${pct(foldShare(v))} in all`));
    };
    const size = (x) => `${Math.round((x.a.to / x.v.pot) * 100)}% of the pot`;
    return [h("p", `${seat} bets ${size(m)}${size(m) === size(s) ? "" : ` (against one opponent, ${size(s)})`}.`),
      h("div.mw-faces", rows.map(([v, back]) => say(v, back.length ? `with ${and(back.map((q) => multi.names[q]))} still to act` : rows.length > 1 ? "last to act, after the others folded" : "last to act")), say(s.next, `alone against ${seat}`)),
      h("p.soft", "The seats do not hold the same hands, which is part of the difference. The smaller pairs and weaker top pairs are the fairest thing to compare."), exact(m.next, s.next)];
  });
}

/** Who stops the bluff: each player's folds, and how often the bet wins at once. */
export function mwShare({ match, seat }) {
  return onFlops(match, ({ multi, solo }) => {
    const [m, s] = [betLine(multi, seat), betLine(solo, seat)];
    if (!m?.next || !s?.next) return h("p.soft", `${seat} hardly ever bets this flop, so there is nothing to compare. Try another one.`);
    const chain = (x) => {
      const out = [];
      for (let v = x.next; v && v.toCall > 0; v = follow(v, ["f"])) out.push(v);
      return out;
    };
    const block = (x, title) => {
      const l = chain(x);
      const all = l.reduce((t, v) => t * foldShare(v), 1);
      const need = 1 - mdf(x.v.pot, x.a.to);
      return h("div.mw-share", h("h3", title), l.map((v) => h("div", h("span", `${v.name} folds`), h("span.mw-track", h("i", { style: { width: pct(foldShare(v)) } })), h("b.num", pct(foldShare(v))))),
        h("p.num", l.length > 1 ? `All fold: ${l.map((v) => pct(foldShare(v))).join(" x ")} = ` : "The bet wins at once ", h("b", pct(all)), l.length > 1 ? " of the time." : " of the time.", ` A bluff of ${Math.round((x.a.to / x.v.pot) * 100)}% of the pot with no equity needs ${pct(need)}.`));
    };
    return [h("div.mw-two", block(s, `${who(solo, seat)} alone`), block(m, `${who(multi, seat)} together`)), h("p.soft", "A little less than the product is exact, because the players cannot hold the same cards. Before the river the two figures need not match: a bluff has some equity of its own, and a caller still has the later streets to get through."), exact(m.next, s.next)];
  });
}

export const MULTI_LIVE = { mwBet, mwKinds, mwOrder, mwShare };

/** A lesson question answered by a stored pot: spec {match, flop, seat, facing, street: which stored street, the flop if left out}, hand "7h6h". See liveQuestion in lesson-live.js. */
export async function multiQuestion({ multi: q, hand }) {
  const x = (await multiIndex()).find((y) => y.match === q.match && y.board === q.flop);
  if (!x) throw new Error("not stored");
  const pot = await openPot(x.id);
  let v = checkedTo(pot, q.facing || q.seat, q.street || 0);
  if (q.facing) for (v = follow(v, ["b"]); v && v.name !== q.seat; ) v = follow(v, ["f"]);
  const c = combo(...parse(hand));
  const y = v?.at(c);
  if (!y || v.reach[v.p][c] < 0.05) throw new Error("rare hand");
  if (v.doubt === null || v.veiled) throw Object.assign(new Error("not graded"), { shut: true }); // every answer would count as right: the lesson says that this question does not count
  const limits = y.ev.map((_, i) => v.margin(y, i));
  const good = y.ev.map((_, i) => !judge(y.ev, limits, i).sure);
  const best = y.ev.indexOf(Math.max(...y.ev));
  return { acts: v.acts, freq: y.freq, options: v.acts.map((a) => actLabel(a, { pot: v.pot })), good,
    why: `You have ${read(COMBOS[c], v.board).label}. What each choice is worth: ${v.acts.map((a, i) => `${actLabel(a, { pot: v.pot }).toLowerCase()} ${y.ev[i].toFixed(2)} bb`).join(", ")}. ${good.filter(Boolean).length > 1 ? "More than one answer counts, because this solution cannot tell them apart." : `${actLabel(v.acts[best], { pot: v.pot })} is clearly best.`}` };
}


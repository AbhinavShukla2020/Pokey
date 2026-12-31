// "What if they play differently?" on a river in Study: the other player does one thing differently from the solver, always, and we play our best against exactly that.
//
// The engine makes the fixed play and works out the best answer to it (engine/src/locked.rs, where the rules stand): two players, the river only, every hand against every hand.
// It is an answer to that player alone. It never grades, and no other screen, no leak and no word of the tutor knows of it: all of it lives in the dialog below.
//
//   canAsk(tree, v)                          is this a decision on a river solved here?
//   answer(tree, v, how, share, onProgress)  what the engine says, see `locked` in engine/src/lib.rs
//   changes(r), reasons(r, x), depends(r, x) the hands that change, why, and how much of the gain depends on being right about them, out of that. No page.
//   askOther({tree, v, steps, names})        the dialog
import { h, fill, pct } from "./util.js";
import { CLASS, className } from "./cards.js";
import { HINT_SAY, RARE_SAYS, actColor, isAggro, offLine } from "./model.js";
import { live, solveSpot, solvedLocked } from "./engine.js";
import { ENOUGH } from "./tree.js";
import { actLabel, evs, mixLine, plain, progressPanel, seg, share } from "./study-kit.js";

/** What they can do differently: {name, steps: [[share, label, what it means]], first: the step shown first}. `{foe}` is their name. */
export const WAYS = {
  folds: { name: "Folds more", steps: [[0.25, "A little", "a quarter"], [0.5, "Clearly", "half"], [0.75, "A lot", "three quarters"]], first: 0.5, says: (foe, part) => `${foe} folds ${part} of the hands the solver calls with, the weakest first. Raises stay.` },
  calls: { name: "Calls more", steps: [[0.25, "A little", "a quarter"], [0.5, "Clearly", "half"], [0.75, "A lot", "three quarters"]], first: 0.5, says: (foe, part) => `${foe} calls with ${part} of the hands the solver folds, the strongest first. Raises stay.` },
  bluffs: { name: "Never bluffs", steps: [[0.5, "Half as often", "half"], [0.8, "Hardly ever", "four in five"], [1, "Never", "all"]], first: 1, says: (foe, part) => `${foe} leaves out ${part} of the solver's bluffs: bets and raises with hands that beat less than half of what goes on against them.` },
  strong: { name: "Bets only strong hands", steps: [[0.25, "A little", "quarter"], [0.5, "Clearly", "half"], [0.75, "Very strong", "three quarters"]], first: 0.5, says: (foe, part) => `${foe} leaves out the weakest ${part} of all hands the solver bets or raises with.` },
};

export const canAsk = (tree, v) => v.street === 3 && v.source === "live" && !!v.frame && !tree.lean && !tree.lock && !v.unpriced;

export async function answer(tree, v, steps, how, part, onProgress) {
  const req = tree.request(v.frame);
  const id = JSON.stringify(req);
  const info = await solveSpot(id, req, onProgress);
  if (live.key !== id) throw new Error("stopped");
  if (!(info.exploit <= ENOUGH)) throw new Error("This device did not get this river solved well enough in the time it has, so there is nothing sure to compare with.");
  const r = await solvedLocked(id, { foe: 1 - v.player, how, share: part, steps: steps.slice(v.frameSteps.length) });
  if (!r) throw new Error("stopped");
  return r;
}

const top = (l) => l.reduce((k, x, i) => (x > l[k] ? i : k), 0);
const total = (l) => l.reduce((a, b) => a + b, 0);

/** Our range at the decision: {mix: [solver, now], worth: [solver, now] in bb, moved: how much of the range changes, groups: [{from, to: action numbers, w, classes: [{k, w}]}] biggest first}. */
export function changes({ here }) {
  const na = here.acts.length;
  const mix = [new Array(na).fill(0), new Array(na).fill(0)];
  const by = new Map();
  let all = 0, moved = 0;
  for (const [c, w, a, b] of here.hands) {
    all += w;
    for (let i = 0; i < na; i++) (mix[0][i] += w * a[i]), (mix[1][i] += w * b[i]);
    const d = b.map((x, i) => x - a[i]);
    const [from, to, by1] = [top(d.map((x) => -x)), top(d), total(d.filter((x) => x > 0))];
    moved += w * by1;
    if (by1 < 0.05) continue;
    const key = `${from} ${to}`;
    const g = by.get(key) || by.set(key, { from, to, w: 0, by: new Map() }).get(key);
    g.w += w * by1;
    g.by.set(CLASS[c], (g.by.get(CLASS[c]) || 0) + w * by1);
  }
  const groups = [...by.values()].map(({ by: m, ...g }) => ({ ...g, w: g.w / all, classes: [...m].map(([k, w]) => ({ k, w: w / all })).sort((x, y) => y.w - x.w) })).filter((g) => g.w >= 0.003).sort((x, y) => y.w - x.w);
  return { mix: mix.map((l) => l.map((x) => x / (all || 1))), worth: here.worth, moved: moved / (all || 1), groups };
}

/** Do steps `a` begin with `b`? */
const begins = (a, b) => b.every((x, i) => a[i] === x);
const CHANGED = 0.005;
/** The decisions of the other player on the way to ours or behind it where their play is not the solver's any more, the one we answer first, then those next to ours: [{steps, before, acts, mix, came, by}]. */
export function theirs(r, at) {
  return r.foe.map((x) => ({ ...x, before: x.steps.length < at.length && begins(at, x.steps), by: total(x.mix[0].map((q, i) => Math.abs(q - x.mix[1][i]))) / 2 }))
    .filter((x) => (x.before || begins(x.steps, at)) && x.by >= CHANGED && Math.max(...x.came) >= 0.02)
    .sort((x, y) => (y.steps.length === at.length - 1 && y.before) - (x.steps.length === at.length - 1 && x.before) || Math.abs(x.steps.length - at.length) - Math.abs(y.steps.length - at.length) || y.by - x.by);
}

const points = (x) => Math.round(x * 100);
/** Why the best play is another one, in one to three sentences. `x` is changes(r), `l` theirs(r). `names`: {me, foe}; `label(i)`: the name of our action i. Everything said is read off the figures. */
export function reasons(r, x, l, how, { foe }, pot, label) {
  const out = [];
  const { acts, hands } = r.here;
  const faced = acts[0].t === "f";
  const agg = (acts, m) => total(m.filter((_, i) => isAggro(acts[i])));
  const after = l.filter((y) => !y.before && y.steps.length === r.at.length + 1);
  const cause = after.find((y) => y.acts[0].t === "f");
  const bet = l.find((y) => y.before && y.steps.length === r.at.length - 1);
  /** What of ours they answer, as a short phrase. */
  const mine = (y) => `your ${label(y.steps.at(-1)).toLowerCase()}`;
  if (how === "folds" || how === "calls") {
    if (cause) {
      const [a, b] = cause.mix.map((m) => points(m[0]));
      if (how === "folds" && b > a) out.push(`${foe} folds ${b}% to ${mine(cause)} instead of ${a}%, so it wins the pot at once more often.`);
      if (how === "calls" && b < a) out.push(`${foe} folds only ${b}% to ${mine(cause)} instead of ${a}%, so a bluff wins less often and a good hand is paid more often.`);
    }
  } else if (bet && faced) {
    const [a, b] = bet.mix.map((m) => points(agg(bet.acts, m)));
    if (b < a) out.push(`${foe} ${bet.acts[0].t === "f" ? "raises" : "bets"} ${b}% of the time instead of ${a}%, and the ${how === "bluffs" ? "bluffs" : "weaker hands"} are what is gone. A hand that mostly beats those wins less often when it calls.`);
  } else if (bet) {
    const [a, b] = bet.mix.map((m) => points(agg(bet.acts, m)));
    if (b < a) out.push(`${foe} checks ${100 - b}% of the time instead of ${100 - a}%, and the hands that check now are ${how === "bluffs" ? "the bluffs" : "the weaker ones it used to bet"}. Behind that check are more weak hands.`);
  } else {
    const free = after.find((y) => y.acts[0].t !== "f");
    if (free) {
      const [a, b] = free.mix.map((m) => points(agg(free.acts, m)));
      if (b < a) out.push(`After your check ${foe} bets ${b}% of the time instead of ${a}%, so a check gets to showdown more often, and a bet that still comes is stronger.`);
    }
  }
  // What our own hands do about it, the weaker and the stronger half apart.
  const parts = [["weaker", (b) => b < 0.5], ["stronger", (b) => b >= 0.5]].map(([name, fits]) => {
    const l = hands.filter((y) => fits(y[6]));
    const w = total(l.map((y) => y[1]));
    const of = (k, i) => total(l.map((y) => y[1] * y[k][i])) / (w || 1);
    return { name, w, acts: acts.map((a, i) => ({ a, was: of(2, i), now: of(3, i) })) };
  });
  const all = total(parts.map((y) => y.w)) || 1;
  const does = [];
  for (const y of parts) {
    if (y.w < 0.03 * all) continue;
    const kinds = [["bet", "b"], ["raise", "r"], ["call", "c"], ["fold", "f"], ["check", "x"]].map(([verb, t]) => {
      const m = y.acts.filter((z) => z.a.t === t);
      return { verb, was: total(m.map((z) => z.was)), now: total(m.map((z) => z.now)) };
    }).filter((z) => Math.abs(z.now - z.was) >= 0.03).sort((a, b) => Math.abs(b.now - b.was) - Math.abs(a.now - a.was) || 0);
    if (kinds[0]) does.push({ name: y.name, ...kinds[0], size: y.w * Math.abs(kinds[0].now - kinds[0].was) });
  }
  does.sort((a, b) => b.size - a.size);
  const say = (d) => `your ${d.name} hands ${d.verb} ${d.now > d.was ? "more" : "less"} often (${points(d.now)}% instead of ${points(d.was)}%)`;
  const what = does.map(say).join(", and ");
  if (what) out.push(out.length ? `So ${what}.` : `${what[0].toUpperCase()}${what.slice(1)}.`);
  else if (x.moved >= 0.02) out.push("Your hands do much the same as before, only with other bet sizes or in small ways.");
  const gain = x.worth[1] - x.worth[0];
  if (gain < 0.005 * pot) out.push("This hardly matters here: the solver's own play earns nearly as much against them.");
  return out;
}
/** From how much of our range on, and from what gain on (part of the pot), it is said how much depends on being right about them. */
const MUCH = 0.1, WORTH = 0.005;
/** One or two sentences for a best play far from the solver's: what is left of the gain if they do it only half as much, and what it costs against the solver's own play. Null where little changes.
 *  Both are worked out by the engine: the same play of ours, held against those players. */
export function depends(r, x, foe, pot) {
  const [gain, half, none] = [r.here.worth, r.here.half, r.here.none].map(([a, b]) => b - a);
  if (x.moved < MUCH || gain < WORTH * pot) return null;
  const left = Math.round((half / gain) * 100);
  const out = [half <= -WORTH / 2 * pot ? `If ${foe} does this only half as much, the gain is gone and this play earns ${evs(-half)} less than the solver's.`
    : left < 3 ? `If ${foe} does this only half as much, nothing of the gain is left.`
    : `If ${foe} does this only half as much, ${left >= 97 ? "nearly all" : `${left}%`} of the gain is left (${evs(half)}).`];
  if (none <= -WORTH / 2 * pot) out.push(`Against somebody who plays like the solver it earns ${evs(-none)} less than the solver's play.`);
  return out.join(" ");
}

/** The dialog. `steps`: the whole line to `v` in `tree`. */
export function askOther({ tree, v, steps, names }) {
  const [me, foe] = [names[v.player], names[1 - v.player]];
  // Who holds what here is in doubt: said on top, and once more in short beside the figures, where the top is out of sight on a phone.
  const doubt = v.hint ? HINT_SAY : offLine({ street: v.street, view: v }) ? RARE_SAYS : null;
  const at = steps.slice(v.frameSteps.length);
  let how = null, part = 0, run = 0;
  const kept = new Map(); // answers by way and step
  const body = h("div.stackv.other-body", { "aria-live": "polite" });
  const choice = h("div.other-how", Object.entries(WAYS).map(([k, w]) => h("button.btn", { type: "button", "aria-pressed": "false", onclick: () => pick(k, w.first) }, w.name)));
  const stepsBox = h("div");
  const pick = (k, s) => {
    [how, part] = [k, s];
    [...choice.children].forEach((b, i) => b.setAttribute("aria-pressed", String(Object.keys(WAYS)[i] === k)));
    const w = WAYS[k];
    fill(stepsBox, seg(w.steps.map(([x, t]) => [x, t]), s, (x) => pick(k, x), "How much"), h("p.soft.small", w.says(foe, w.steps.find(([x]) => x === s)[2])));
    show();
  };
  async function show() {
    const id = ++run;
    const key = `${how} ${part}`;
    let r = kept.get(key);
    if (!r) {
      let panel;
      const wait = setTimeout(() => id === run && !panel && body.classList.add("busy"), 250);
      try {
        r = await answer(tree, v, steps, how, part, (p) => {
          if (id !== run) return;
          if (!panel) fill(body, (panel = progressPanel("Solving the river")));
          panel.update(p);
        });
        r.at = at;
        kept.set(key, r);
      } catch (e) {
        if (id === run) fill(body, h("p.notice", String(e?.message) === "stopped" ? "Another part of the app started a different spot. Tap once more." : plain(e)));
        return;
      } finally {
        clearTimeout(wait);
        body.classList.remove("busy");
      }
      if (id !== run) return;
    }
    const x = changes(r);
    const l = theirs(r, at);
    const views = new Map(await Promise.all([...l.map((y) => y.steps), at].map(async (s) => [s.join("."), await tree.node([...v.frameSteps, ...s])])));
    if (id === run) fill(body, draw(r, x, l, views));
  }
  const label = (view, i) => actLabel(view.acts[i], { pot: view.pot });
  /** Where they decide: "Facing your bet 75%". */
  const place = (y) => {
    if (!y.steps.length) return "First decision";
    const up = tree.cache.get([...v.frameSteps, ...y.steps.slice(0, -1)].join("."));
    const i = y.steps.at(-1);
    return up.acts[i].t === "x" ? "After your check" : `Facing your ${label(up, i).toLowerCase()}`;
  };
  function draw(r, x, l, views) {
    if (r.here.came[1] < 0.001) return [h("p.notice", `${foe} never gets here when playing like that, so there is nothing to answer.`)];
    if (!l.length) return [h("p", `Nothing changes for ${me} at this decision: ${foe} has nothing on this line to do differently${how === "folds" || how === "calls" ? ", because no bet is left for them to answer" : ""}. Look at an earlier decision of this river.`)];
    const bar = (name, m, view) => h("div.other-bar", h("span.soft.small", name), mixLine(m, view.acts, view.pot));
    const more = l.slice(3);
    const row = (y) => { const w = views.get(y.steps.join(".")); return h("div.other-row", h("b.small", place(y)), bar("Solver", y.mix[0], w), bar(foe, y.mix[1], w)); };
    const gain = Math.max(0, x.worth[1] - x.worth[0]);
    const risk = depends(r, x, foe, v.pot);
    const why = reasons(r, x, l, how, { me, foe }, v.pot, (i) => label(v, i));
    return [
      h("section.stackv", h("h3", `What ${foe} does now`), l.slice(0, 3).map(row), more.length > 0 && h("details", h("summary.small", `${more.length} more`), more.map(row))),
      h("section.stackv.other-ours", h("h3", `What ${me} does`),
        [["Solver's play", 0], [`Best against this player`, 1]].map(([t, i]) => h("div.other-play", { class: i ? "now" : "" }, h("div.other-top", h("b", t), h("span.num", evs(x.worth[i]))), mixLine(x.mix[i], v.acts, v.pot))),
        h("p.num", gain >= 0.005 ? [h("b", `+${evs(gain)}`), ` a hand from here on, ${pct(gain / v.pot, 1)} of the pot. Both figures are against this player.`] : "Both earn the same against this player."),
        doubt && h("p.soft.other-doubt", v.hint ? "All of this rests on estimated hands, so take the figures as rough." : "The solver seldom gets here, so take the figures as rough."),
        risk && h("p.other-risk", risk),
        h("p.soft.small.other-key", v.acts.map((a) => h("span", h("i.key-dot", { style: { background: actColor(a, v.acts) } }), actLabel(a, { pot: v.pot }))))),
      why.length > 0 && h("section.stackv", h("h3", "Why"), h("p", why.join(" "))),
      h("section.stackv", h("h3", "Hands that change most"),
        x.groups.length ? x.groups.slice(0, 4).map((g) => h("div.other-hands", h("b.small", `${label(v, g.to)} instead of ${label(v, g.from).toLowerCase()}`, h("span.soft.num", ` ${share(g.w)} of the range`)),
          h("div.changes", g.classes.slice(0, 10).map((c) => h("span.tag", className(c.k))), g.classes.length > 10 && h("span.soft.small", `and ${g.classes.length - 10} more`))))
          : h("p.soft", "No hand changes enough to name.")),
    ];
  }
  const dlg = h("dialog.sheet.other", { "aria-label": `What if ${foe} plays differently?` },
    h("div.spot-head", h("h2", `What if ${foe} plays differently?`), h("button.btn.small", { type: "button", onclick: () => dlg.close() }, "Close")),
    h("p.soft.small", `Only against a player who really does this. It is not the solver's play, and nothing here is graded.`),
    doubt && h("p.notice", doubt),
    choice, stepsBox, body);
  dlg.addEventListener("close", () => (run++, dlg.remove()));
  dlg.addEventListener("click", (e) => e.target === dlg && dlg.close());
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

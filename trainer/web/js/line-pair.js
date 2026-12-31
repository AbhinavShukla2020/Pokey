// Study, two lines side by side: the same board and the same decision on the turn or river, reached in two ways, after a stored flop. Figures and sentences: line-notes.js.
//   go("study", {mode: "flops", id, lines: [steps, steps or undefined], k, look: "both" | "gap"})   steps: as in study-walk.js, up to the decision
// Without a second line it takes the usual other way. Both streets are solved here, one after the other, like any other in Study. Nothing is graded.
import { fill, h, pct } from "./util.js";
import { parse, prettyAll } from "./cards.js";
import { isAggro } from "./model.js";
import { stopSolve } from "./engine.js";
import { cardRow } from "./table.js";
import { plain, progressPanel, stack, tutorLink } from "./study-kit.js";
import { isCard } from "./study-parts.js";
import { sheet } from "./study-saved.js";
import { styles } from "./range-style.js";
import { asked } from "./hands-report.js";
import { about, carefulOf, changes, some } from "./flop-notes.js";
import { cut, decisionsOn, follow, handSays, linePair, lineSays, nodeAt, pathOf, street, streetsOf, waysOn } from "./line-notes.js";
import { chart, kinds } from "./flop-pair.js";

const cap = (t) => t[0].toUpperCase() + t.slice(1);
const ACTS = { bet: [{ t: "x" }, { t: "b" }], answer: [{ t: "f" }, { t: "c" }] };
const nothing = (text, back) => h("div.load", h("h2", "There is nothing to compare here"), h("p", text), h("button.btn", { type: "button", onclick: back }, "Back to the hand"));

export async function show(el, opt, ctx, x, tree, names) {
  await styles();
  const [first] = opt.lines;
  const back = () => ctx.open("flops", { id: x.id, steps: first, k: opt.k ?? null });
  ctx.head({ title: "Two lines, one board", back: prettyAll(parse(x.board)), onBack: back, tools: null });
  let gone = false;
  let run = 0;
  let solving = false;
  opt.look = opt.look === "gap" ? "gap" : "both";
  const box = h("div.fr.hr.fp.lp");
  fill(el, box);
  const parts = streetsOf(first);
  if (parts.length < 2) return fill(box, nothing("Two lines can be compared from the turn on.", back)), null;
  const open = (lines) => ctx.open("flops", { id: x.id, lines, k: opt.k, look: opt.look });
  const wrong = (e) => { const t = String(e?.message || e); return t === "stopped" ? "The solver was needed elsewhere." : plain(e); };

  /** The other ways to the same cards from one line: [{street, list: [{way, on}]}]. */
  const waysFrom = async (steps) => {
    const l = streetsOf(steps);
    const out = [];
    for (let j = 0; j < l.length - 1; j++) {
      const mine = l[j].filter((s) => !isCard(s)).join();
      out.push({ j, street: j + 1, list: (await waysOn(tree, cut(steps, j).pre, names)).map((way) => ({ way, on: way.steps.join() === mine })) });
    }
    return out;
  };
  /** The line to begin with: the latest street the other way about, checked where there was a bet and the usual bet where it was checked. */
  const usualOther = async (steps) => {
    for (const { j, list } of (await waysFrom(steps)).reverse()) {
      const { pre, end } = cut(steps, j);
      const bet = (await pathOf(tree, pre, end)).some(({ v, i }) => isAggro(v.acts[i]));
      const l = list.filter((y) => !y.on);
      const y = l.find((z) => (z.way.bets > 0) !== bet) || l[0];
      if (y) return { j, way: y.way };
    }
    return null;
  };

  /** Another way for side i; the other line stays. */
  async function choose(i, p) {
    const l = await waysFrom(p.sides[i].steps);
    if (gone) return;
    const other = p.sides[1 - i].steps.join();
    const says = h("p.soft", { role: "status" });
    let busy = 0;
    const take = async (j, way) => {
      const me = ++busy;
      const live = () => !gone && dlg.open && me === busy;
      fill(says, "Working out that line");
      try {
        solving = true;
        const steps = await follow(tree, p.sides[i].steps, j, way.steps, undefined, live);
        if (!live()) return;
        solving = false;
        if (steps.join() === other) return fill(says, "That is the line on the other side.");
        dlg.close();
        open(i ? [p.sides[0].steps, steps] : [steps, p.sides[1].steps]);
      } catch (e) {
        if (!live()) return;
        solving = false;
        fill(says, wrong(e));
      }
    };
    const dlg = sheet(`Next to ${p.sides[1 - i].title}`, h("div.stackv.lp-pick", l.map(({ j, street: n, list }) => [h("h3", `Another ${street(n)}`), h("div.stackv", list.map(({ way, on }) =>
      h("button.btn.lp-way", { type: "button", "aria-pressed": String(on), disabled: on, onclick: () => take(j, way) }, h("span", cap(way.name)), h("small.soft", `${some(way.often)} of the time`))))]), says, h("p.soft.small", "Lines the solver hardly ever takes are left out: what follows them is not worked out.")));
    dlg.addEventListener("close", () => { if (solving) (solving = false), stopSolve(); });
  }

  const top = (p, on) => {
    const verb = p.job === "bet" ? "Bets" : "Stays in";
    return [h("div.lp-board", h("span.baize", cardRow(p.sides[0].v.board)), h("p", h("b", `${p.who} ${p.job === "bet" ? "to bet or check" : "facing a bet"}`), h("span.soft.small", ` on the ${street(p.sides[0].v.street)}, reached in two ways`))),
      on.length > 1 && h("div.wrap.lp-on", { role: "group", "aria-label": "Which decision" }, on.map((d) => h("button.btn.small", { type: "button", "aria-pressed": String(d.now), onclick: () => !d.now && open(d.lines) }, d.label))),
      h("div.fp-two", p.sides.map((s, i) => h("section", { "data-side": i }, h("div.fp-name", h("i", { class: `s${i}` }), h("b", `After ${s.title}`)),
        !p.rare[i] && [stack([1 - s.go, s.go], ACTS[p.job], `${verb} ${some(s.go)}`), h("p.num", `${verb} `, h("b", about(s.go)), s.size && h("small.soft", ` against ${s.size.name}`))],
        h("div.wrap", h("button.btn.small", { type: "button", "aria-label": `Change the line with ${s.title}`, onclick: () => choose(i, p) }, "Change"), h("button.btn.quiet.small", { type: "button", "aria-label": `Open the line with ${s.title}`, onclick: () => ctx.open("flops", { id: x.id, steps: s.steps, k: opt.k ?? null }) }, "Open")))))];
  };

  /** Stop leaves this page as it is: going back to a hand that is not solved yet would begin the same solve again. */
  const stopped = () => {
    run++;
    solving = false;
    stopSolve();
    fill(box, h("div.load", h("h3", "Stopped"), h("p", "Nothing goes on in the background."), h("div.wrap", h("button.btn.main", { type: "button", onclick: draw }, "Compare again"), h("button.btn", { type: "button", onclick: back }, "Back to the hand"))));
  };

  async function draw() {
    const id = ++run;
    const live = () => !gone && id === run;
    const panel = progressPanel(`Solving the ${street(parts.length)} for both lines`, null, stopped);
    fill(box, panel);
    const tell = (p) => live() && panel.update(p);
    try {
      solving = true;
      await nodeAt(tree, first, tell, live);
      if (!live()) return;
      if (!opt.lines[1]) {
        const y = await usualOther(first);
        if (!live()) return;
        if (!y) return (solving = false), fill(box, nothing("The solver has only one usual way to these cards, so there is no second line to set beside it.", back));
        opt.lines = [first, await follow(tree, first, y.j, y.way.steps, tell, live)];
        if (!live()) return;
      }
      const p = await linePair(tree, ...opt.lines, names, tell, live);
      if (!live()) return;
      const pre = opt.lines.map((st) => st.slice(0, st.findLastIndex(isCard) + 1));
      const on = (await decisionsOn(tree, ...pre, names)).map((d) => ({ ...d, lines: d.ends.map((e, i) => [...pre[i], ...e]) })).map((d) => ({ ...d, now: d.lines.join("|") === opt.lines.join("|") }));
      if (!on.some((d) => d.now)) on.push({ label: "The decision you came from", now: true, lines: opt.lines });
      const { sureEntry } = await import("./drills.js");
      solving = false;
      if (!live()) return;
      p.sure &&= !!sureEntry(x);
      paint(p, on);
    } catch (e) {
      solving = false;
      if (!live()) return;
      if (!/stopped|rare|over or all|does not play|not the same/.test(String(e?.message || e)) && !e?.unsolved) console.error(e);
      fill(box, h("div.load", h("h3", "This could not be compared"), h("p", wrong(e)), h("div.wrap", h("button.btn", { type: "button", onclick: draw }, "Try again"), h("button.btn.quiet", { type: "button", onclick: back }, "Back to the hand"))));
    }
  }

  function paint(p, on) {
    const says = lineSays(p);
    const off = Math.max(...p.sides.map((s) => s.v.exploit || 0));
    if (p.rare.some(Boolean)) return fill(box, top(p, on), h("p.notice.fp-none", says[0].text));
    const rough = [carefulOf(x), p.led && "On one of these lines the turn was bet by the player out of position, or raised. What is right on the river after that is known less well, so take the main idea and not the exact figure."].filter(Boolean);
    const facts = () => asked({ kind: "topic", title: `${prettyAll(p.sides[0].v.board)}: after ${p.sides.map((s) => s.title).join(" and after ")}`, opener: "Why is this decision different after these two lines?", facts: [
      `No-limit hold'em, 100 bb, two players. ${x.who}, ${x.pot_type}. Board ${prettyAll(p.sides[0].v.board)}. ${p.who} ${p.job === "bet" ? "can bet or check" : "faces a bet"}, compared after two different lines. Strong is a good top pair or better.`,
      ...changes(p).filter((c) => c.gap >= 0).map((c) => `${c.name}: ${p.job === "bet" ? "bets" : "stays in"} ${c.go.map(about).join(" and ")}.`), ...says.map((s) => `${s.head}: ${s.text}`)] }, says);
    fill(box, top(p, on), h("div.fp-main.wide", h("div.fp-says.hr-says", h("ul", says.map((s) => h("li", { "data-id": s.id }, h("h4", s.head), h("p", s.text)))), tutorLink(facts)),
      chart(p, opt, (k) => { const s = handSays(p, k); return s && h("p.lp-hand", s.text); }), kinds(p)),
    h("p.soft.small", `Strong means a good top pair or better. Both lines come out of one stored flop, and the ${street(p.sides[0].v.street)} was solved here for each, to within ${off < 0.0005 ? "less than 0.1%" : pct(off, 1)} of the pot of perfect play. How often a player bets is known only roughly, so shares are shown to the nearest 5%, and a gap under about 10 points for the whole range or 20 for one hand is not called a difference. All bet sizes count as one play.`), rough.map((t) => h("p.soft.small", t)));
  }
  draw();
  return () => {
    gone = true;
    if (solving) stopSolve();
    document.querySelector("dialog.sheet .lp-pick")?.closest("dialog").close();
  };
}

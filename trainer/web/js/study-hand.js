// A hand that was played, opened in Study at the decision that mattered most.
import { h, fill, day } from "./util.js";
import { classOf, prettyAll } from "./cards.js";
import { SEATS, STREETS, counts } from "./model.js";
import { cardRow } from "./table.js";
import * as store from "./store.js";
import { actions, fromHistory, inChipsOf, money, says, titleOf } from "./hand.js";
import { HandSolve, howSure, unsure, verdict } from "./hand-solve.js";
import { adopt } from "./hand-results.js";
import { sheet, sizesFor } from "./study-kit.js";
import { deviceFlops } from "./menu.js";

/** Imported hands (Review my hands), newest first, at most `most` that the solver can follow. */
export function importedHands(most = 30) {
  const seen = new Set();
  const all = store.all("meta").filter((d) => d.kind === "hands" && Array.isArray(d.hands)).flatMap((d) => d.hands).sort((a, b) => (b.when || 0) - (a.when || 0));
  const out = [];
  for (const x of all) {
    if (out.length >= most) break;
    if (seen.has(x.site + x.id)) continue;
    seen.add(x.site + x.id);
    const { hand } = fromHistory(x);
    if (hand && hand.acts.length && actions(hand).some((a) => a.mine)) out.push({ hand, when: x.when, net: x.net });
  }
  return out;
}

/**
 * Which decision to look at first: the one that cost the most. Where nothing was lost, the one with the biggest pot.
 * Only answers exact enough to judge by count. Returns an item of spots, or null.
 */
export function keySpot(spots) {
  const known = spots.filter((x) => x.state === "done" && !unsure(x));
  const lost = (x) => (x.g && x.g.score < 100 && x.g.loss > 0.005 ? x.g.loss : 0);
  const worst = [...known].sort((a, b) => lost(b) - lost(a))[0];
  if (worst && lost(worst) > 0) return worst;
  const off = known.filter((x) => x.g && x.g.score < 100);
  return [...(off.length ? off : known)].sort((a, b) => b.d.pot - a.d.pot)[0] || null;
}

/** What Study needs to open one solved decision, or null where it has no picture of it (three or more players). */
export function studyOpts(x, hand) {
  if (x.state !== "done") return null;
  const { d } = x;
  const k = classOf(...hand.cards);
  if (!x.street) return d.line ? { mode: "preflop", line: [...d.line], players: hand.n, stack: hand.stacks[hand.hero], k } : null;
  // A stored flop is named in the answer's own key; there the suits may be swapped for others.
  const lib = x.from === "library" && /^play-(.+)\|([\d.]*)$/.exec(x.n?.d?.key || "");
  if (lib) return { mode: "flops", id: lib[1], steps: lib[2] ? lib[2].split(".").map(Number) : [], k };
  if (!d.tree || !d.steps) return null;
  const [t, from] = laterOf(d);
  if (!t) return null;
  const names = seatsOf(x);
  const title = `${names[0]} vs ${names[1]}, your hand`;
  const { riverBet, riverRaise } = t.late?.[3] || {};
  const sizes = { ...sizesFor(t.board.length - 2, t.start.pot, t.start.stacks), ...(t.late && { ...t.late[2], riverBet, riverRaise }), ...t.sizes };
  const s = { board: t.board, names, title, pot: t.start.pot, stacks: t.start.stacks, ranges: t.start.reach, rake: true, own: true, ...(t.hint && { hint: true }), rare: t.began, flop: sizes.flopBet || [], flopRaise: sizes.flopRaise || [], turn: sizes.turnBet || [], turnRaise: sizes.turnRaise || [], river: sizes.riverBet || [], riverRaise: sizes.riverRaise || [] };
  return { mode: "solver", spot: s, ...(!from && { tree: t }), solve: true, steps: d.steps.slice(from), at: d.steps.length - from, k };
}
/** The tree of a decision and where in its steps Study begins. Behind a flop solved on the device that is the turn, since Study has no such flops (menu.js): what both hold there rests on that flop, so it is an estimate. */
function laterOf(d) {
  const t = d.tree;
  if (t.board.length > 3 || deviceFlops()) return [t, 0];
  const j = d.steps.findIndex((s) => typeof s === "string");
  const v = j < 0 ? null : t.cache.get(d.steps.slice(0, j + 1).join("."));
  return v ? [{ board: v.board, start: { pot: v.pot, stacks: v.stacks, reach: v.reach }, sizes: { ...t.late?.[2], ...t.late?.[3] }, hint: true, began: v.rare }, j + 1] : [null, 0];
}
const seatsOf = (x) => x.d.seats.map((s, i) => ({ ...s, i })).filter((s) => !s.folded).sort((a, b) => a.i - b.i).map((s) => s.name);

/** The dialog: choose or paste a hand, then its decisions with the one that matters most on top. open(opts) goes there. */
export function openHand(open) {
  const body = h("div.stackv");
  let solve = null;
  const dlg = sheet("Open a hand you played", body);
  dlg.addEventListener("close", () => solve?.stop());
  const go = (o) => (dlg.close(), open(o));

  function choose() {
    solve?.stop();
    const mine = importedHands();
    fill(body, h("p.soft", "Study opens it at the decision that cost you the most. If nothing went wrong, at the biggest pot."),
      h("button.btn.main", { type: "button", onclick: paste }, "Paste or describe a hand"),
      mine.length > 0 && [h("h3", "Hands you imported"), h("div.sp-list", mine.map(({ hand, when }) => h("button.hand-row", { type: "button", onclick: () => judge(hand) }, cardRow(hand.cards, { small: true }),
        h("span", h("b", `${SEATS[hand.n][hand.hero]}${hand.board.length ? `, ${prettyAll(hand.board)}` : ", before the flop"}`), h("span.soft", [`${hand.n} players`, when && day(when)].filter(Boolean).join(", "))))))]);
  }
  async function paste() {
    dlg.close();
    const { openText } = await import("./hand-builder.js");
    openText((hand) => openHandAt(hand, open));
  }
  function judge(hand) {
    decisions(hand, body, go, (x) => (solve = x), choose);
  }
  choose();
  return { judge };
}
/** Straight to the decisions of a hand that is known already. */
export function openHandAt(hand, open) {
  const body = h("div.stackv");
  let solve = null;
  const dlg = sheet("Open a hand you played", body);
  dlg.addEventListener("close", () => solve?.stop());
  decisions(hand, body, (o) => (dlg.close(), open(o)), (x) => (solve = x));
}

function decisions(hand, body, go, tell, back) {
  const draw = () => {
    const key = solve.over ? keySpot(solve.spots) : null;
    const judged = solve.spots.filter((x) => x.state === "done" && !unsure(x) && counts(x.g)).length; // the others are not called right
    const row = (x) => {
      const to = studyOpts(x, hand);
      const v = verdict(x);
      const cost = v && (v.tone === "warn" || v.tone === "bad") && !unsure(x) && x.g.loss > 0.005 ? `, ${money(hand, x.g.loss)}` : "";
      return h("div.dec", { class: x === key ? "key" : "" }, h("div", h("b", STREETS[x.street]), h("span", `${SEATS[hand.n][hand.hero]} ${says(hand, x.step.act)}, pot ${inChipsOf(hand, x.step.pot)}`),
        h("small.soft", x.state === "wait" ? "Waiting for the solver" : howSure(x, hand))),
      v && h("span.dec-says", { class: v.tone }, v.text + cost),
      to ? h(x === key ? "button.btn.main" : "button.btn.small", { type: "button", onclick: () => go(to) }, "Open") : x.state === "done" && h("span.soft.small", x.players > 2 ? `${x.players} players` : "No chart"));
    };
    fill(body, h("div.dec-top", cardRow(hand.cards, { small: true }), h("div", h("b", titleOf({ ...hand, board: [] })), h("span.soft", hand.board.length ? prettyAll(hand.board) : "Before the flop"))),
      !solve.over && h("p.soft.num", { role: "status" }, solve.busy || "Starting"),
      solve.over && h("p", !key ? "None of these decisions has an exact answer." : key.g && key.g.score < 100 ? `The ${STREETS[key.street].toLowerCase()} decision mattered most${key.g.loss > 0.005 ? `: it cost ${money(hand, key.g.loss)}` : ""}.` : `${!judged ? "None of these decisions has a grade." : judged < solve.spots.length ? `No mistake in the ${judged === 1 ? "one decision" : `${judged} decisions`} with a grade. The others have none.` : "Nothing here was a mistake."} The biggest pot is marked.`),
      h("div.decs", solve.spots.map(row)),
      back && h("div.wrap", h("button.btn", { type: "button", onclick: back }, "Another hand")));
  };
  const solve = adopt(new HandSolve(hand, () => body.isConnected && draw()));
  tell(solve);
  solve.run();
  draw();
}

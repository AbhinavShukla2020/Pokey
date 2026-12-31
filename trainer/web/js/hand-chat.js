// A chat about a hand the player brought: the hand stays pinned, the solver works on it in the background, and
// Claude is told exactly which decisions were solved, how well, and which were not.
import { uid } from "./util.js";
import { parse } from "./cards.js";
import * as store from "./store.js";
import { SEATS } from "./model.js";
import { actions, problem, readCards, seatOf, titleOf, vary } from "./hand.js";
import { HandSolve, brief, handFacts, unsure, verdict } from "./hand-solve.js";
import { adopt } from "./hand-results.js";
import { ownLesson, reasoned } from "./hand-story.js";
import { lessonFacts } from "./hand-line.js";
import { handStrip, overview } from "./hand-strip.js";
import { openBuilder } from "./hand-builder.js";
import { Chat, remember } from "./tutor.js";
import { PLAYED } from "./tutor-played.js";
import { toolsFor } from "./tutor-facts.js";

const MOST = 4; // versions of one hand
const WAIT = 25000; // how long an answer waits for the solver
const nap = (ms) => new Promise((r) => setTimeout(r, ms));

export class HandChat extends Chat {
  constructor(hand, saved) {
    super({ kind: "topic", title: titleOf(hand), facts: [] }, saved);
    this.title = titleOf(hand);
    this.versions = [];
    this.view = 0;
    this.placeholder = "Ask about this hand";
    this.table = hand.n; // lines and charts in this talk are about the table of the hand
    this.push(hand, "");
    for (const v of Array.isArray(saved?.variants) ? saved.variants.slice(0, MOST - 1) : []) if (v?.hand && !problem(v.hand)) this.push(v.hand, String(v.label || "").slice(0, 200));
  }
  get version() {
    return this.versions[this.view] || this.versions[0];
  }
  push(hand, label) {
    const v = { id: uid(), hand, label, at: 0, solve: null };
    v.solve = adopt(new HandSolve(hand, () => this.redraw(v)));
    // Open on the player's last decision: that is mostly the one to talk about.
    v.at = v.solve.spots.at(-1)?.at ?? v.solve.steps.length - 1;
    this.versions.push(v);
    return v;
  }
  redraw(v) {
    if (v === this.version) this.bar?.draw();
    this.all?.draw();
    if (this.live && !this.live.text) this.tell();
  }
  /** One version after another, the one in view first. */
  work() {
    if (!this.working && this.versions.every((v) => v.solve.over && v.tale !== undefined)) return null;
    return (this.working ??= (async () => {
      for (;;) {
        const v = [this.version, ...this.versions].find((x) => !x.solve.over || x.tale === undefined);
        if (!v) break;
        await v.solve.run();
        // The same words about the whole hand as on its own page.
        await reasoned(v.solve.spots);
        v.tale = ownLesson(v.hand, v.solve.spots);
        if (v === this.versions[0]) this.found();
      }
      this.working = null;
      this.save();
      this.tell();
    })());
  }
  /** Once solved, step to the decision that cost most, unless the player is already looking around. */
  found() {
    const v = this.versions[0];
    if (this.turns.length || this.moved) return;
    const bad = v.solve.spots.filter((x) => x.state === "done" && x.g && !unsure(x) && x.g.score < 100).sort((a, b) => a.g.score - b.g.score)[0];
    if (bad) v.at = bad.at;
    this.bar?.draw();
  }
  /** What the solver makes of the whole hand, at the head of the talk. */
  before() {
    return (this.all ??= overview(this)).el;
  }
  look(k) {
    this.view = k;
    this.all?.draw();
    this.bar?.draw();
    this.work();
    this.tell();
  }
  drop(k) {
    this.versions[k]?.solve.stop();
    this.versions.splice(k, 1);
    this.look(0);
    this.save();
  }

  /* ---------- what tutor.js asks for ---------- */

  strip() {
    if (!this.bar) {
      this.bar = handStrip(this, {
        onEdit: () => openBuilder(this.versions[0].hand, (hand) => this.replace(hand), { title: "Correct the hand", use: "Save" }),
        onWhatIf: () => openBuilder(this.version.hand, (hand) => this.whatIf(hand, "Your version"), { title: "Change the hand", use: "Compare" }),
      });
      this.bar.el.addEventListener("click", () => (this.moved = true));
    }
    else if (this.seen !== this.turns.length) this.bar.draw(); // it may fold itself once the talk begins
    this.seen = this.turns.length;
    this.work();
    return this.bar.el;
  }
  blank() {
    return null;
  }
  /** Go to an action of the version in view. */
  step(at) {
    this.moved = true;
    this.version.at = at;
    this.bar?.draw();
    this.bar?.el.scrollIntoView({ block: "nearest" });
  }
  replace(hand) {
    this.versions.forEach((v) => v.solve.stop());
    this.versions = [];
    this.view = 0;
    this.since = this.turns.length; // a walk through the old story ends here
    this.working = null;
    this.moved = false;
    this.push(hand, "");
    this.title = titleOf(hand);
    this.bar?.draw();
    this.all?.draw();
    this.work();
    this.save();
    this.tell();
  }
  whatIf(hand, label) {
    if (this.versions.length >= MOST) this.versions.splice(1, 1)[0].solve.stop();
    this.push(hand, label);
    this.look(this.versions.length - 1);
    return this.version;
  }
  focus() {
    const { solve, at } = this.version;
    return solve.spots.find((x) => x.at === at) || solve.spots.filter((x) => x.at <= at).at(-1) || solve.spots[0] || null;
  }
  more() {
    const x = this.focus();
    const v = this.version;
    return [
      ...handFacts(this.versions[0].hand, this.versions[0].solve, { focus: v === this.versions[0] ? x?.at : null }),
      ...lessonFacts(this.versions[0].tale),
      ...this.versions.slice(1).flatMap((y, k) => [`WHAT IF ${k + 1} (${y.label}), a changed version of the same hand to compare:`, ...handFacts(y.hand, y.solve, { focus: y === v ? x?.at : null, short: true })]),
      ...(x?.d?.view ? [`Tools that speak of "this spot" look at decision ${x.at + 1}${this.view ? ` of what if ${this.view}` : ""}.`] : []),
      "To answer what would change with another card, size, seat or stack, call what_if. Compare only what was solved, and say how sure each part is.",
    ];
  }
  chips() {
    const x = this.focus();
    const out = [];
    const mark = x && verdict(x);
    if (x) out.push(x.state !== "done" ? "How should I think about this decision?" : mark && mark.tone && mark.tone !== "ok" ? "What did I miss here?" : "Why is this right?");
    if (this.versions.length > 1) out.push("What changed between the versions?");
    if (x?.street) out.push(x.step.toCall > 0 ? "What if the bet was half the size?" : "What if I bet bigger?");
    out.unshift(PLAYED);
    out.push( x?.street && x.street < 3 ? "Which cards change my plan?" : "What does my opponent have here?", "What should I take from this hand?", "Make me a drill for spots like this");
    return out;
  }
  tools() {
    const x = this.focus();
    const spot = x?.state === "done" && x.d.view ? toolsFor({ kind: "decision", decision: x.d, chosen: x.chosen }).filter((t) => /spot|opponent_range|after_action/.test(t.name)) : [];
    return [...spot, this.whatIfTool()];
  }
  whatIfTool() {
    const hand = this.versions[0].hand;
    const nm = SEATS[hand.n];
    const list = actions(hand).map((a) => `${a.at + 1} ${a.name} ${a.act.t}`).join(", ").slice(0, 500);
    let used = 0;
    return {
      name: "what_if",
      description: `Change one or more things in the player's hand, solve the changed version and show it to them beside the original. Actions by number: ${list}. Changing an action keeps the rest of the story as far as the rules allow. Costs up to 20 seconds, so change only what the question is about.`,
      inputSchema: { type: "object", properties: {
        cards: { type: "string", description: "Other hole cards, like AhQh" }, flop: { type: "string", description: "Three cards" }, turn: { type: "string" }, river: { type: "string" },
        seat: { type: "string", enum: nm, description: "Another seat for the player" }, stack_bb: { type: "number", description: "Everyone starts with this many big blinds" },
        action_number: { type: "integer" }, action: { type: "string", enum: ["fold", "check", "call", "bet", "raise", "all-in"] }, amount: { type: "number", description: `Total of the bet or raise on that street, in ${hand.cur ? "the money of the hand" : "bb"}` },
      } },
      execute: async (o) => {
        if (++used > 2) throw new Error("Two changes per answer are enough. Answer with what you have.");
        const c = {};
        const cards = (t, n, k) => {
          const x = parse(String(t));
          if (x?.length !== n) throw new Error(`Give ${k} as ${n} card${n > 1 ? "s" : ""}, like ${n > 1 ? "AhQh" : "5s"}.`);
          return x;
        };
        if (o.cards) c.cards = (readCards(o.cards, parse, hand.board) || {}).cards || cards(o.cards, 2, "cards");
        if (o.flop) c.flop = cards(o.flop, 3, "flop");
        if (o.turn) c.turn = cards(o.turn, 1, "turn")[0];
        if (o.river) c.river = cards(o.river, 1, "river")[0];
        if (o.stack_bb) c.stack = +o.stack_bb;
        if (o.seat) {
          c.seat = seatOf(hand.n, o.seat);
          if (c.seat < 0) throw new Error(`Seats are ${nm.join(", ")}.`);
        }
        if (o.action) {
          const at = Math.round(+o.action_number) - 1;
          const w = { fold: "f", check: "x", call: "c", "all-in": "a" }[o.action];
          if (!w && !(+o.amount > 0)) throw new Error("A bet or raise needs `amount`.");
          c.act = { at, word: w || "b" + Math.round((+o.amount / (hand.cur ? hand.bb : 1)) * 1000) / 1000 };
        }
        const r = vary(hand, c);
        const v = this.whatIf(r.hand, r.label);
        await Promise.race([v.solve.run(), nap(20000)]);
        this.save();
        return { shown: true, changed: r.label, ...(r.dropped && { note: `${r.dropped} later actions no longer fit and were dropped.` }), facts: handFacts(r.hand, v.solve, { short: true }) };
      },
    };
  }
  async prepare() {
    await super.prepare();
    if (!this.live) return;
    const open = () => !this.version.solve.over || this.version.tale === undefined;
    if (!open()) return;
    this.work();
    const until = Date.now() + WAIT;
    while (open() && this.live && Date.now() < until && !this.control?.signal.aborted) {
      this.live.status = `Solving the hand first. ${this.version.solve.busy || ""}`.trim();
      this.tell();
      await nap(300);
    }
    if (this.live) this.live.status = "";
  }
  extra() {
    const keep = (hand) => ({ ...hand });
    return {
      hand: keep(this.versions[0].hand), variants: this.versions.slice(1).map((v) => ({ label: v.label, hand: keep(v.hand) })),
      solved: this.versions[0].solve.spots.map(brief),
    };
  }
  /** A hand is worth keeping even before the first question. */
  save() {
    if (this.gone) return;
    if (this.turns.some((t) => t.role === "assistant")) return super.save();
    if (this.versions[0].solve.over) store.put("chats", this.id, { title: this.title, facts: [], turns: this.turns, ...this.extra() });
  }
}

/** A chat about this hand; `from` carries on a chat that had no hand yet. */
export function handChat(hand, from) {
  const c = new HandChat(hand, from && !from.live && !from.hand ? { id: from.turns.length ? from.id : uid(), turns: from.turns, facts: from.facts } : undefined);
  remember(c);
  return c;
}
/** From storage. A hand that no longer makes sense leaves the words of the chat readable. */
export function fromDoc(id, doc) {
  const { hand } = doc;
  const ok = hand && Array.isArray(hand.stacks) && Array.isArray(hand.board) && Array.isArray(hand.acts) && !problem({ shown: {}, notes: [], ...hand });
  if (!ok) return new Chat({ kind: "topic", title: String(doc.title || "A hand"), facts: Array.isArray(doc.facts) ? doc.facts : [] }, { id, ...doc });
  return new HandChat({ shown: {}, notes: [], cur: "", ...hand }, { id, ...doc });
}

// A whole hand walked through in the chat: the player decides on every street, the solver answers and gives the reason, and
// the hand goes on. The app does all of it, so it also works without Claude; with Claude, any step can be talked about.
//
//   walkAsk(text, chat)    "walk me through a hand", "go on", "end this hand" -> the answer the app gives, or null
//   walkChips(chat)        the buttons while a hand is being walked through, or null
//   walkCard(args, ctx, env)   draws one step, [[walk hand="x1" n="2"]]
//   walkSpot(chat)         the step that was answered last: {decision, chosen, name}, for questions about it
//   startWalk()            a new chat that begins with a hand
//
// What a step shows is kept with the chat. The hand itself is not: after a reload the steps so far stay, and a new hand starts.
import { firstLines } from "./realise.js";
import { h, bb, fill, pct, uid } from "./util.js";
import { GRADES, STREETS, counts, grade, mainOf, readAct } from "./model.js";
import { prettyAll, read } from "./cards.js";
import { cardRow } from "./table.js";
import { answered, exactWords, gradeOf, labels, pack, restWords, roughLine, sound, spotCard, spotSay } from "./tutor-spotcard.js";
import { keep } from "./tutor-quiz.js";

export const WALK = "Walk me through a whole hand";
export const AGAIN = "Walk me through another hand";
export const HINT = "Give me a hint";
const HEAD = "(?:ok(?:ay)?,? |please |now |can you |could you |will you |let'?s |i want to )*";
const ASK = new RegExp(`^${HEAD}(?:(?:walk|guide|take|lead) me through|(?:play|go through|do)) (?:a|an|another|one|one more|some)(?: (?:new|whole|full|complete|entire|random|example|practice))* hand(?: (?:with me|together))?(?:,? (?:street by street|step by step|from start to finish|from the start))?[\\s.!?]*$`, "i");
const ON = /^(?:ok(?:ay)?,? )?(?:go on|continue|carry on|next(?: street| step| decision)?)[\s.!?]*$/i;
const STOP = /^(?:stop|end|finish|leave)(?: (?:the|this))? (?:hand|walk)[\s.!?]*$/i;

const low = (t) => t[0].toLowerCase() + t.slice(1);
const mark = (w) => `[[walk hand="${w.id}" n="${w.n}"]]`;
/** Steps of the hand that is going on. */
const open = (w) => w && !w.over && !w.answered;
/** A hand begun before the page was loaded anew. */
const lost = (chat) => !chat.walk && [...chat.turns].reverse().find((t) => t.role === "assistant" && /\[\[walk /.test(t.text) && !Object.entries(t.shown || {}).some(([k, x]) => /^walk\b/.test(k) && x?.end));

export function walkAsk(text, chat) {
  const t = String(text).trim();
  const w = chat.walk;
  if (ASK.test(t)) {
    w?.hand?.stop();
    chat.walk = { id: uid().slice(0, 6), n: 1, steps: [], seen: [...(w?.seen || [])] };
    return { text: `One hand from start to finish, against the solver. You decide on every street, then you see what the solver does and why.\n\n${mark(chat.walk)}` };
  }
  if (!w || w.over) {
    if (ON.test(t) && lost(chat)) return { text: "The rest of that hand is gone, because the page was loaded anew since. Your answers so far are kept above. You can start another hand below." };
    return null;
  }
  if (STOP.test(t)) {
    w.hand?.stop();
    w.over = true;
    return { text: w.steps.length ? `Hand ended after ${w.steps.length} ${w.steps.length === 1 ? "decision" : "decisions"}. Your answers count towards your progress like any other.` : "Hand ended before a decision, so nothing was counted." };
  }
  if (t === HINT && open(w) && w.hint) return { text: w.hint };
  if (ON.test(t)) {
    if (open(w)) return { text: "It is your decision first. Pick one of the actions on the card above." };
    w.n++;
    w.answered = false;
    return { text: mark(w) };
  }
  return null;
}

export function walkChips(chat, off) {
  const w = chat.walk;
  if (!w) return lost(chat) && /\[\[walk /.test(chat.turns.at(-1)?.text || "") ? [AGAIN] : null;
  if (w.over) return /\[\[walk |^Hand ended/.test(chat.turns.at(-1)?.text || "") ? [AGAIN, !off && w.steps.length > 0 && "What should I take from this hand?"].filter(Boolean) : null;
  if (!w.answered) return [w.hint && !chat.turns.some((t, i) => i > w.at && t.text === HINT) && HINT, "End this hand"].filter(Boolean);
  return ["Go on", ...(chat.turns.at(-1)?.next || []).slice(0, 1), !chat.turns.slice(w.at).some((t) => /\[\[choices/.test(t.text)) && "Show both choices side by side", "End this hand"].filter(Boolean);
}
export function walkSpot(chat) {
  const w = chat.walk;
  const s = w?.steps.at(-1);
  if (!s || (!w.over && !w.answered)) return null;
  return { decision: s.d, chosen: s.a, name: "this step of the hand", record: answered(s.q, s.a, s.q.t), all: w.over ? w.steps.map((x) => spotSay(x.q, x.a) + ".") : null };
}

/* ---------- the hand ---------- */

/** The player's own decisions before the flop, rebuilt from the line that led to it: [{d, go}], `go` the action of the line. */
export async function early(m, entry, hero, cards) {
  const { preKey } = await import("./seats.js");
  const line = entry.line.map(String);
  const out = [];
  for (let i = 0; i < line.length; i++) {
    if (line[i] === "f") continue;
    const d = await m.replay({ k: preKey(line.slice(0, i)), c: cards, d: "full-hand" }).catch(() => null);
    if (!d || d.hero.seat !== entry.seats[hero]) continue;
    const want = readAct(line[i]);
    const fit = d.acts.map((a, k) => [a, k]).filter(([a]) => (want.t === "a" ? a.allin : a.t === want.t && !a.allin)).sort(([a], [b]) => Math.abs((a.to || 0) - (want.to || 0)) - Math.abs((b.to || 0) - (want.to || 0)))[0];
    if (fit) out.push({ d, go: fit[1] });
  }
  return out;
}
/** What the hand goes on with after answer `i`: the player's own action, unless the solver has no good play after it. */
export function goesOnWith(d, i) {
  const g = grade(d, i);
  return d.freq[i] < 0.05 || g.score < 60 ? mainOf(d) : i;
}

async function step(w) {
  const m = await import("./drills.js");
  if (!w.hand) {
    w.hand = await m.fullHand({ flops: w.seen });
    w.seen.push(w.hand.entry.id);
    w.pre = await early(m, w.hand.entry, w.hand.hero, w.hand.state.decision.hero.cards).catch(() => []);
  }
  if (w.pre.length) return { d: w.pre[0].d, pre: true };
  if (w.next) {
    const go = w.next;
    w.next = null;
    await go.catch(() => w.hand.act(w.went));
  }
  return w.hand.state.decision ? { d: w.hand.state.decision } : { end: w.hand.state };
}

/* ---------- the cards ---------- */

const equityLine = (w, s) => {
  if (!s.d.street || s.d.eq?.hand == null) return "";
  const opp = s.d.seats.find((x, i) => !x.folded && i !== s.d.hero.seat)?.name || "the opponent";
  const was = [...w.steps].reverse().find((x) => x !== s && x.d.street && x.d.street < s.d.street && x.d.eq?.hand != null);
  return `Your equity against ${opp}'s range: ${pct(s.d.eq.hand)} now${was ? `, ${pct(was.d.eq.hand)} on the ${STREETS[was.d.street].toLowerCase()}` : ""}.`;
};
/** The end of a hand as plain data, for the card and for storage. */
export function ending(w, s) {
  const left = s.trail.at(-1)?.p === w.hand.hero;
  const rows = w.steps.map((x) => {
    const g = gradeOf(x.q, x.a);
    const l = labels(x.q);
    return { street: STREETS[x.q.s], did: l[x.a], best: l[x.q.fr.indexOf(Math.max(...x.q.fr))], grade: g.grade, loss: g.loss };
  });
  const sum = rows.reduce((n, r) => n + (r.loss || 0), 0);
  // The one to keep in mind: the costliest slip, or the last street played well.
  const slip = w.steps.map((x, i) => [x, rows[i]]).filter(([, r]) => counts(r.grade) && GRADES[r.grade].score < 100).sort(([, a], [, b]) => (b.loss ?? 0.01) - (a.loss ?? 0.01))[0]?.[0];
  return {
    over: s.over, left, won: s.won, pot: s.pot, villain: s.over === "showdown" ? s.villain : null, seat: w.name || "The opponent", board: s.board,
    mine: w.steps[0]?.q.c || [], rows, lost: sum, tip: (slip || w.steps.at(-1))?.tip || "", slip: slip ? STREETS[slip.q.s].toLowerCase() : "",
  };
}
const outcome = (e) => {
  if (e.over === "fold") return e.left ? "You folded, so the hand ends here." : `${e.seat} folded. You win the pot of ${bb(e.pot)} bb.`;
  const has = e.board.length === 5 ? ` (${read(e.villain, e.board).label})` : "";
  return `Showdown for ${bb(e.pot)} bb: ${e.seat} has ${prettyAll(e.villain)}${has}. ${e.won > 0.99 ? "You win." : e.won < 0.01 ? "You lose." : "The pot is split."}`;
};
const soundEnd = (e) => !!e && Array.isArray(e.rows) && Array.isArray(e.board) && e.rows.every((r) => r && typeof r.did === "string" && typeof r.best === "string" && GRADES[r.grade]) && (e.over === "fold" || (Array.isArray(e.villain) && e.villain.length === 2));

function endCard(e) {
  return h("figure.tv.tm-card.is-walk",
    h("div.tv-head", h("div.tv-names", h("b.tv-title", "The whole hand"), h("span.tv-sub", outcome(e)))),
    h("div.tm-hand", h("div", h("small", "You"), cardRow(e.mine, { small: true })), e.villain && h("div", h("small", e.seat), cardRow(e.villain, { small: true })), e.board.length > 0 && h("div", h("small", "Board"), cardRow(e.board, { small: true }))),
    h("table.tm-diff.tm-steps-table", h("thead", h("tr", h("td"), ["You", "Solver, mostly", "Result"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", e.rows.map((r) => h("tr", h("th", { scope: "row" }, r.street), h("td", r.did), h("td", r.best), h("td", { class: "num" }, !counts(r.grade) ? "in doubt" : r.loss === null || r.loss === undefined ? low(GRADES[r.grade].label) : r.loss < 0.005 ? "0" : `${Number(r.loss).toFixed(2)} bb`))))),
    e.tip && h("div.tm-why", h("p", h("b", e.slip ? `Keep from the ${e.slip}: ` : "Remember: "), String(e.tip))),
    h("p.tm-exact", "Who won says nothing about how well you played: each decision is judged by what you could know then."));
}

export async function walkCard(a, ctx, env) {
  const { chat } = env;
  if (!chat) return { el: h("div"), say: "One hand from start to finish: the player decides on every street and the solver answers." };
  const box = h("div");
  const at = () => env.memo() || {};
  const mine = () => (chat.walk?.id === a.hand ? chat.walk : null);
  const isNow = () => !!mine() && String(mine().n) === String(a.n);
  const title = (q) => `Step ${a.n}: ${STREETS[q.s].toLowerCase()}`;

  const told = () => {
    const { q, a: i, went, lines, tip, eq } = at();
    const l = labels(q);
    const forced = Number.isInteger(went) && went !== i && l[went];
    fill(box, spotCard(q, {
      kind: "walk", title: title(q), chosen: i,
      rough: roughLine(q), more: [Array.isArray(lines) && lines.length > 0 && h("div.tm-why", eq && h("p", String(eq)), lines.map((t) => h("p", String(t))), tip && h("p", h("b", "Remember: "), String(tip))), restWords(q)],
      foot: h("div.tm-foot", forced && h("span", `The hand goes on with the solver's play: ${low(l[went])}.`), isNow() && !mine().over && h("button.btn.small.main", { type: "button", onclick: () => chat.live || !isNow() || chat.send("Go on") }, "Go on")),
    }));
  };
  const pick = async (i) => {
    const { q, a: was } = at();
    const w = mine();
    if (was !== undefined || !q.acts[i] || !isNow() || w.answered) return;
    const d = w.now.d;
    const s = { d, q, a: i, tip: "" };
    w.steps.push(s);
    w.answered = true;
    w.redraw = told; // without its button, once the next step is there
    let went;
    if (w.now.pre) went = w.pre.shift().go;
    else {
      went = w.went = goesOnWith(d, i);
      w.next = w.hand.act(went);
      w.next.catch(() => {});
    }
    env.note({ a: i, went, say: `Step ${a.n} of a hand walked through with the player, answered. ${spotSay(q, i)}.${went !== i ? ` The hand went on with ${low(labels(q)[went])} instead.` : ""}` });
    told();
    if (!d.rough) keep(w, answered(q, i), "walk").catch((e) => console.warn("walk", e));
    chat.upTo = box;
    chat.tell();
    const [{ why }, dr] = await Promise.all([import("./why.js"), import("./drills.js")]);
    await dr.rangeEquity(d);
    const { lines, tip } = why(d, i);
    s.tip = tip;
    env.note({ lines: firstLines(lines), tip, eq: equityLine(w, s) });
    told();
  };
  const ask = (q) => fill(box, spotCard(q, { kind: "walk", title: title(q), onPick: pick, foot: h("p.tm-exact", isNow() ? exactWords(q) : "The page was loaded anew, so this hand cannot go on.") }));

  const begin = async () => {
    const w = mine();
    chat.upTo = null;
    w.redraw?.();
    fill(box, h("figure.tv.tm-card.is-walk", h("div.tv-head", { role: "status" }, h("div.tv-names", h("b.tv-title", +a.n === 1 ? "Dealing a hand" : "The hand goes on"), h("span.tv-sub", "A turn or river is solved first, which can take some seconds"))), h("div.tv-hole", { style: { height: "150px" } })));
    try {
      // The card is drawn again when the player comes back to the chat. The step under way is the same one then.
      if (w.under?.n !== w.n) w.under = { n: w.n, run: step(w) };
      const s = await w.under.run;
      if (soundEnd(at().end)) return fill(box, endCard(at().end));
      if (w.over) return fill(box, h("p.tv-gone", "The hand was ended here."));
      if (!isNow()) return;
      if (w.answered) return told();
      w.at = env.index;
      if (s.end) {
        w.over = true;
        const e = ending(w, s.end);
        env.note({ end: e, say: `The hand is over. ${outcome(e)} The player's decisions: ${e.rows.map((r) => `${r.street.toLowerCase()} ${low(r.did)} (solver mostly ${low(r.best)}, ${GRADES[r.grade].label.toLowerCase()}${r.loss >= 0.005 ? `, ${r.loss.toFixed(2)} bb lost` : ""})`).join("; ")}.` });
        fill(box, endCard(e));
        return chat.tell();
      }
      w.now = s;
      w.answered = false;
      w.name = s.d.street ? s.d.seats.find((x, i) => !x.folded && i !== s.d.hero.seat)?.name : w.name;
      w.hint = "";
      const q = pack(s.d);
      env.note({ q, say: `An open decision, step ${a.n} of a hand walked through with the player: ${spotSay(q)}. The player has not answered. Do not give the answer or a hint unless asked for a hint.` });
      ask(q);
      chat.tell();
      const { hint } = await import("./why.js");
      w.hint = String(hint(s.d) || "");
      if (isNow() && !w.answered) chat.tell();
    } catch (e) {
      const t = String(e?.message || "");
      w.under = null;
      env.note({ say: "The hand could not go on." });
      fill(box, h("figure.tv.tm-card.is-walk", h("p", /^[A-Z].*\.$/.test(t) && !/Error/.test(t) ? t : "The solver could not go on with this hand."), h("div", h("button.btn.small", { type: "button", onclick: begin }, "Try again"))));
    }
  };

  const m = at();
  if (soundEnd(m.end)) fill(box, endCard(m.end));
  else if (sound(m.q)) Number.isInteger(m.a) && m.q.acts[m.a] ? told() : ask(m.q);
  else if (isNow()) begin();
  else fill(box, h("p.tv-gone", "This hand was not kept."));
  return { el: box, say: at().say || "A hand is being dealt." };
}

/** A new chat that opens with a hand. */
export async function startWalk() {
  const { Chat, open: show, remember } = await import("./tutor.js");
  const c = new Chat({ kind: "topic", title: "A whole hand", facts: [] });
  remember(c);
  show(c);
  c.send(WALK);
  return c;
}

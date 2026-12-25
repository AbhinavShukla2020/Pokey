// A whole hand walked through in the chat: the player decides on every street, the solver answers and gives the reason, and
// the hand goes on. The app does all of it, so it also works without Claude; with Claude, any step can be talked about.
//
//   walkAsk(text, chat)    "walk me through a hand", "go on", "end this hand" -> the answer the app gives, or null
//   walkChips(chat)        the buttons while a hand is being walked through, or null
//   walkCard(args, ctx, env)   draws one step, [[walk hand="x1" n="2"]]
//   walkSpot(chat)         the step that was answered last: {decision, chosen, name}, for questions about it
//   startWalk()            a new chat that begins with a hand
//   cutWalk()              the hand that was left before its end, for the tutor's front page: {id, n, when} or null
//
// What a step shows is kept with the chat. The hand itself is not: after a reload it is solved again from the last step kept there
// and goes on. The opponent then gets new cards that fit the betting, which nobody can notice: they were never shown.
import { tooClose } from "./close-opens.js";
import { ruling } from "./honest.js";
import { h, bb, fill, pct, uid } from "./util.js";
import { GRADES, STREETS, counts, grade, mainOf, readAct } from "./model.js";
import { prettyAll, read } from "./cards.js";
import { cardRow } from "./table.js";
import { answered, exactWords, gradeOf, labels, pack, reasonBlock, reasonOf, restWords, roughLine, sound, spotCard, spotSay } from "./tutor-spotcard.js";
import { keep } from "./tutor-quiz.js";
import * as store from "./store.js";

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
/** The walk a stored chat ends on, rebuilt from what its cards kept, or null: over, or kept by a version that did not keep enough. */
function rebuilt(turns) {
  const at = turns.findLastIndex((t) => t.role === "assistant" && MARK.test(t.text));
  if (at < 0 || turns.slice(at + 1).some((t) => t.role === "assistant" && /^Hand ended /.test(t.text))) return null;
  const [, id, n] = MARK.exec(turns[at].text);
  const memo = (k) => turns.map((t) => t.shown?.[`walk hand="${id}" n="${k}"`]).findLast(Boolean);
  const now = memo(n) || {};
  if (now.end) return null;
  const steps = [];
  for (let k = 1; k <= +n; k++) {
    const m = memo(k);
    const told = sound(m?.q) && m.q.acts[m.a];
    if (!told && k < +n) return null;
    if (told) steps.push({ q: m.q, a: m.a, went: Number.isInteger(m.went) && m.q.acts[m.went] ? m.went : m.a, tip: String(m.tip || ""), d: { street: m.q.s, eq: num(m.has) ? { hand: m.has } : null } });
  }
  const answered = steps.length === +n;
  const last = answered ? steps.at(-1).q : sound(now.q) ? now.q : steps.at(-1)?.q;
  if (!last) return null; // left before the first decision was there: nothing to go on with
  const flop = memo(1)?.flop;
  const kept = flop && typeof flop.k === "string" && Array.isArray(flop.c) ? flop : null;
  if (last.s === 0 && !kept) return null; // which hand it was is only in the later streets
  return { id, n: +n, steps, seen: [], answered, at, cut: { flop: kept, open: !answered && sound(now.q) ? now.q : null } };
}
const MARK = /\[\[walk hand="([\w-]+)" n="(\d+)"\]\]/;
const num = (x) => typeof x === "number" && Number.isFinite(x);
/** The walk of a chat; after a reload it is put together again from the stored one. */
const walkOf = (chat) => (chat.walk ??= rebuilt(chat.turns) || undefined);
export function cutWalk() {
  const c = store.all("chats").filter((x) => Array.isArray(x?.turns) && x.turns.some((t) => typeof t?.text === "string" && MARK.test(t.text))).sort((a, b) => (b.updated || b.at || 0) - (a.updated || a.at || 0))[0];
  const w = c && rebuilt(c.turns.filter((t) => typeof t?.text === "string"));
  return w ? { id: c.id, n: w.n, when: c.updated || c.at || 0 } : null;
}
/** A hand from before that cannot go on. */
function lost(chat) {
  const at = chat.walk ? -1 : chat.turns.findLastIndex((t) => t.role === "assistant" && /\[\[walk /.test(t.text));
  return at >= 0 && !Object.entries(chat.turns[at].shown || {}).some(([k, x]) => /^walk\b/.test(k) && x?.end) && !chat.turns.slice(at + 1).some((t) => /^Hand ended /.test(t.text));
}

export function walkAsk(text, chat) {
  const t = String(text).trim();
  const w = walkOf(chat);
  if (ASK.test(t)) {
    w?.hand?.stop();
    chat.walk = { id: uid().slice(0, 6), n: 1, steps: [], seen: [...(w?.seen || [])] };
    return { text: `One hand from start to finish, against the solver. You decide on every street, then you see what the solver does and why.\n\n${mark(chat.walk)}` };
  }
  if (!w || w.over) {
    if (ON.test(t) && lost(chat)) return { text: "That hand cannot go on, because the page was loaded anew since and too little of it was kept. Your answers so far are above. You can start another hand below." };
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
  const w = walkOf(chat);
  if (!w) return lost(chat) && /\[\[walk /.test(chat.turns.at(-1)?.text || "") ? [AGAIN] : null;
  if (w.over) return /\[\[walk |^Hand ended/.test(chat.turns.at(-1)?.text || "") ? [AGAIN, !off && w.steps.length > 0 && "What should I take from this hand?"].filter(Boolean) : null;
  if (!w.answered) return [w.hint && !chat.turns.some((t, i) => i > w.at && t.text === HINT) && HINT, "End this hand"].filter(Boolean);
  const s = w.steps.at(-1);
  return ["Go on", ...(chat.turns.at(-1)?.next || []).slice(0, 1), !chat.turns.slice(w.at).some((t) => /\[\[choices/.test(t.text)) && "Show both choices side by side", s?.d.street > 0 && s.d.street < 3 && !chat.turns.slice(w.at).some((t) => /\[\[plan/.test(t.text)) && "Plan the rest of this hand", "End this hand"].filter(Boolean);
}
export function walkSpot(chat) {
  const w = walkOf(chat);
  const s = w?.steps.at(-1);
  if (!s?.d.acts || (!w.over && !w.answered)) return null;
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
    const d = await m.replay({ k: preKey(line.slice(0, i), 100, entry.players), c: cards, d: "full-hand" }).catch(() => null);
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

/** After a reload: the hand again, solved from the last decision that was kept. */
async function revive(w, m) {
  const { cut } = w;
  const last = w.steps.at(-1);
  const q = cut.open || last.q;
  if (q.s === 0) {
    const d = await m.replay({ ...cut.flop, d: "full-hand" });
    w.hand = m.playOn(d);
    if (!w.hand) throw new Error("The solver could not go on with this hand.");
    w.pre = (await early(m, w.hand.entry, w.hand.hero, d.hero.cards)).slice(w.steps.length - (w.answered ? 1 : 0));
    if (w.answered) last.d = w.pre.shift()?.d || last.d;
    else if (cut.open && !w.pre.length) throw new Error("The solver could not go on with this hand.");
  } else {
    const d = await m.replay(q);
    const hand = m.playOn(d);
    if (!hand) throw new Error("The solver could not go on with this hand.");
    w.pre = [];
    if (!cut.open) {
      last.d = d;
      w.went = last.went;
      w.next = hand.act(w.went);
      w.next.catch(() => {});
    }
    w.hand = hand;
  }
  w.seen.push(w.hand.entry.id);
  w.cut = null;
  if (w.over) w.hand.stop(); // ended meanwhile
}
const ready = (w, m) => (w.back ??= revive(w, m).catch((e) => ((w.back = null), Promise.reject(e))));

async function step(w) {
  const m = await import("./drills.js");
  if (w.cut) await ready(w, m);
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
  const bad = rows.filter((r) => counts(r.grade) && GRADES[r.grade].score < 100).length;
  const near = w.steps.filter((x, i) => counts(rows[i].grade) && GRADES[rows[i].grade].score < 100 && tooClose(x.q, x.a)).length;
  const judged = rows.filter((r) => counts(r.grade)).length;
  const won = left ? false : s.over === "fold" || s.won > 0.99;
  return {
    verdict: ruling({ bad, near, judged, lost: sum, won, gone: left || (s.over !== "fold" && s.won < 0.01) }),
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
    e.verdict && h("p.tm-line", h("b", String(e.verdict))),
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
    if (isNow()) mine().redraw = told; // without its button, once the next step is there
    const { q, a: i, went, lines, tip, nums, eq } = at();
    const l = labels(q);
    const forced = Number.isInteger(went) && went !== i && l[went];
    fill(box, spotCard(q, {
      kind: "walk", title: title(q), chosen: i,
      rough: roughLine(q), more: [Array.isArray(lines) && lines.length > 0 && reasonBlock({ lines: eq ? [eq, ...lines] : lines, tip, nums }), restWords(q)],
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
    let went;
    if (w.now.pre) went = w.pre.shift().go;
    else {
      went = w.went = goesOnWith(d, i);
      w.next = w.hand.act(went);
      w.next.catch(() => {});
    }
    env.note({ a: i, went, say: `Step ${a.n} of a hand walked through with the player, answered. ${spotSay(q, i)}.${went !== i ? ` The hand went on with ${low(labels(q)[went])} instead.` : ""}` });
    told();
    chat.save?.(); // at once: after a reload this step must not be asked, and counted, again
    if (!d.rough) keep(w, answered(q, i), "walk").catch((e) => console.warn("walk", e));
    chat.upTo = box;
    chat.tell();
    const [{ why }, dr] = await Promise.all([import("./why.js"), import("./drills.js")]);
    await dr.rangeEquity(d);
    const words = reasonOf(why(d, i), equityLine(w, s));
    s.tip = words.tip;
    env.note({ ...words, ...(num(d.eq?.hand) && { has: d.eq.hand }) });
    told();
  };
  const ask = (q) => fill(box, spotCard(q, { kind: "walk", title: title(q), onPick: pick, foot: h("p.tm-exact", isNow() ? exactWords(q) : "This hand was left here.") }));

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
      const first = w.n === 1 && w.hand.state.decision; // what the hand can be found again by before the flop is there
      env.note({ q, ...(first && { flop: { k: first.key, c: first.hero.cards, p: first.seats[first.hero.seat].name } }), say: `An open decision, step ${a.n} of a hand walked through with the player: ${spotSay(q)}. The player has not answered. Do not give the answer or a hint unless asked for a hint.` });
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
  walkOf(chat);
  if (soundEnd(m.end)) fill(box, endCard(m.end));
  else if (sound(m.q) && Number.isInteger(m.a) && m.q.acts[m.a]) {
    told();
    // Its solution is worked out again at once: for questions about this step, and so that the next one is there sooner.
    const w = isNow() && mine();
    if (w?.cut) import("./drills.js").then((x) => ready(w, x)).then(() => chat.tell(), (e) => console.warn("walk", e));
  } else if (sound(m.q) && !(isNow() && mine().cut)) ask(m.q);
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

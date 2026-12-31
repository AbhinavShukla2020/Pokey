// "Ask me": the tutor puts the questions. One hand, three to five questions, and after each the verdict on the play and on the reason.
// What is asked and what is right comes from the solver; typed reasons are sorted by Claude and judged by the app
// (think.js). Without Claude the same runs with buttons and the app's own words.
//
//   coachAsk(text, chat)   starts it, takes an answer in the player's words, goes on or ends -> the app's answer, or null
//   coachChips(chat)       the buttons under the chat meanwhile, or null
//   coachCard(args, ctx, env)   draws [[coach hand="x1" n="2"]] the question, [[coach hand="x1" n="2" told="1"]] the verdict, n="end" the end
//   coachSpot(chat)        the question answered last, for what the player asks about it
//   startCoach()           a new chat that begins with a question
//
// Which questions are asked (the last part, no page elements and no Claude): decisions out of a solution, and only where each play asked about has a sure answer (sureStep).
//
//   sources({plan, analysis, thinking})   -> [{id, why, drill | hand}]   what the player gets wrong most, the surest first
//   firstHand({nth, avoid, signal})       -> {d, why}
//   nextStep(steps, {signal})             -> {d, ask, kind, trunk} or null when there is no sure question left
//        steps: [{d, kind, trunk}]   `trunk`: the hand itself goes on; the others change one thing and leave the hand where it was
//   sentence(steps), drillFor(step)       what to take along, and the drill for exactly this
//   readPlay(text, d)                     -> {i} | {kind, sizes} | null   the play in the player's own words
import { h, fill, toast, uid, bb } from "./util.js";
import { cardRow, toldActs } from "./table.js";
import { actColor, actLabel, betterThan, counts, grade, isAggro, kindOf, labelOf, markOf, readAct, toneOf, STREETS, attempt, isHint, mainOf, preKey, readPreKey } from "./model.js";
import { why, hint } from "./why.js";
import { textOf } from "./reasons.js";
import { answered, costWords, exactWords, gradeOf, labels, pack, reasonBlock, reasonOf, restWords, roughLine, sound, spotSay, story, thin, told } from "./tutor-spotcard.js";
import { settings } from "./settings.js";
import { simple, eased, narrow, within } from "./beginner.js";
import { keep } from "./tutor-quiz.js";
import { keepRule, rules, turnKinds } from "./playbook.js";
import { classOf, pretty, prettyAll, suit } from "./cards.js";
import { SURE } from "./trust.js";
import { analyse, flatten, handKind } from "./leaks.js";
import { reasoning, reminder } from "./reasoning.js";
import { soundPlan } from "./tutor-plan.js";
import { topic, topicOfDrill, topicOfSpot } from "./tutor-topics.js";
import { neighbour } from "./tutor-contrast.js";
import { change, offers } from "./tutor-whatif.js";
import { held, notes } from "./notes.js";
import * as store from "./store.js";

export const COACH = "Ask me about a hand";
const DEEPER = "One step deeper";
const HINT = "Give me a hint";
const END = "End this hand";
const ANOTHER = "Ask me about another hand";
const ASK = /^(?:ok(?:ay)?,? |please |now |can you |could you |will you |let'?s )*(?:ask me(?: (?:about )?(?:a|an|one|another|some)(?: \w+)? (?:hand|spot|question)s?| something| questions)?|coach me|question me|put (?:a|another) (?:hand|question) to me)[\s.!?]*$/i;
const ON = /^(?:ok(?:ay)?,? )?(?:one step deeper|go deeper|deeper|go on|continue|carry on|next(?: question| one)?)[\s.!?]*$/i;
const STOP = /^(?:stop|end|finish|leave)(?: (?:the|this|it|here))?(?: hand)?[\s.!?]*$/i;
const low = (t) => t[0].toLowerCase() + t.slice(1);
const mark = (w, n = w.n, more = "") => `[[coach hand="${w.id}" n="${n}"${more}]]`;
const MARK = /\[\[coach hand="([\w-]+)" n="(\w+)"( told="1")?\]\]/;
const num = (x) => typeof x === "number" && Number.isFinite(x);

/* ---------- the hand under way ---------- */

/** {id, n, steps: [{q, d?, i, why, kind, trunk, ask, tip, g}], now: the open question, over} */
function rebuilt(turns) {
  const at = turns.findLast((t) => t.role === "assistant" && MARK.test(t.text));
  if (!at) return null;
  const id = MARK.exec(at.text)[1];
  const memo = (src) => turns.map((t) => t.shown?.[src]).findLast(Boolean);
  const steps = [];
  let now = null;
  let n = 0;
  for (let k = 1; k <= MOST; k++) {
    const q = memo(`coach hand="${id}" n="${k}"`);
    if (!q) break;
    n = k;
    if (!sound(q.q)) return null;
    const a = memo(`coach hand="${id}" n="${k}" told="1"`);
    const x = { q: q.q, ask: String(q.ask || ""), kind: String(q.kind || ""), trunk: !!q.trunk };
    if (a && Number.isInteger(a.a) && q.q.acts[a.a]) steps.push({ ...x, i: a.a, why: a.why || null, tip: String(a.tip || ""), g: gradeOf(q.q, a.a) });
    else now = x;
  }
  if (!n) return null;
  return { id, n, steps, now, over: MARK.exec(at.text)[2] === "end" };
}
const handOf = (chat) => (chat.coach ??= rebuilt(chat.turns) || undefined);
/** The decision of a step; after a reload it is worked out again. */
const alive = async (x) => (x.d ??= await import("./drills.js").then((m) => m.replay(answered(x.q, 0), { exact: true })));

function ahead(w) {
  if (w.next || w.steps.length >= MOST) return;
  const stop = new AbortController();
  const steps = [...w.steps];
  w.next = { stop, job: Promise.all(steps.map(alive)).then(() => nextStep(steps, { signal: stop.signal })) };
  w.next.job.catch(() => {});
}

/** The words of an answer given by a tap, as the player would say them. */
const spoken = (d, i, ids) => `${sayPlay(d, i)}${ids.length ? ` ${ids.map(textOf).map((t) => t.replace(/[.\s]*$/, ".")).join(" ")}` : ""}`;
const sayPlay = (d, i) => { const a = d.acts[i]; return `I ${a.allin && isAggro(a) ? "go all-in" : low(actLabel(a, { pot: d.street ? d.pot : undefined }))}.`; };
/** What is not asked because the solver has no sure verdict on it, or "". */
const left = (d) => {
  const l = d.acts.filter((_, i) => !asked(d).includes(i)).map((a) => kindOf(a));
  return l.length ? `The solver has no sure verdict on a ${[...new Set(l)].join(" or a ")} here.` : "";
};
const plays = (d) => [...new Set(asked(d).map((i) => d.acts[i]).map((a) => (isAggro(a) ? (a.t === "b" ? "bet" : "raise") : kindOf(a))))].join(", ").replace(/, ([^,]*)$/, " or $1");

export function coachAsk(text, chat) {
  const t = String(text).trim();
  const w = handOf(chat);
  if (ASK.test(t) || t === COACH || t === ANOTHER) {
    w?.next?.stop.abort();
    chat.coach = { id: uid().slice(0, 6), n: 1, steps: [], now: null, over: false };
    return { text: mark(chat.coach) };
  }
  if (!w || w.over) return null;
  const end = (said = "") => {
    w.next?.stop.abort();
    w.over = true;
    return { text: w.steps.length ? `${said}${mark(w, "end")}` : "Ended before an answer, so nothing was counted." };
  };
  if (STOP.test(t)) return end();
  if (w.now) {
    const { d } = w.now;
    if (t === HINT) return { text: w.hint || "There is no hint for this one." };
    if (!d) return ON.test(t) ? { text: "The question is still being worked out." } : null;
    if (w.pending) {
      const { i, ids, said } = w.pending;
      w.pending = null;
      return take(w, i, ids, said);
    }
    const plain = /\?\s*$/.test(t); // a question of the player's own is for the talk, not an answer
    if (plain) return null;
    const p = readPlay(t, d);
    if (p && "i" in p && !asked(d).includes(p.i)) return { text: `${left(d)} So this question is only: ${plays(d)}?` };
    if (p && "i" in p) {
      const rest = reasonIn(t);
      if (rest) return take(w, p.i, [], rest);
      w.now.pick = p.i;
      w.redraw?.();
      return { text: "And why? The reason counts as much as the play. Write it here, or tap one on the card." };
    }
    if (p?.sizes) return { text: `How big? You can choose ${p.sizes.map((i) => low(labels(w.now.q)[i])).join(" or ").replace(/ or (?=.* or )/g, ", ")}.` };
    if (p?.none) return { text: `You cannot ${p.none} here. You can ${plays(d)}.` };
    if (Number.isInteger(w.now.pick)) return take(w, w.now.pick, [], t);
    return { text: `First the play: ${plays(d)}. Then tell me why.` };
  }
  if (ON.test(t)) {
    if (!w.steps.length) return null;
    if (w.steps.length >= MOST) return end();
    w.n = w.steps.length + 1;
    return { text: mark(w) };
  }
  return null;
}
/** What is left of the words when the play is taken off; "" when that is all there was. */
function reasonIn(t) {
  const rest = t.replace(/^\W*(?:i(?:'d| would|'ll| will)?|let me|just)?\s*(?:probably |just |go |would |want to )*(?:fold|check|call|raise|bet|all[- ]?in|shove|jam|open)\w*(?:\s+(?:it|here|again))?(?:\s+(?:to|for|with)?\s*(?:a |about |around )?(?:[\d.]+\s?(?:%|percent|bb|big blinds?|of)?|half|third|two[- ]thirds|three[- ]quarters|the|pot|small|big))*/i, "").replace(/^[\s.,;:!-]*(?:because|cause|since|as)?\s*/i, "").trim();
  return /\p{L}{2}/u.test(rest) ? rest : "";
}
function take(w, i, ids, said) {
  const x = w.now;
  w.now = null;
  w.hint = "";
  w.steps.push({ ...x, i, think: ids.length || said ? { ids, text: said } : null, g: grade(x.d, i), tip: "" });
  w.redraw?.();
  ahead(w);
  return { text: mark(w, w.n, ' told="1"') };
}

export function coachChips(chat) {
  const w = handOf(chat);
  if (!w) return null;
  if (w.over) return MARK.test(chat.turns.at(-1)?.text || "") || /^Ended before/.test(chat.turns.at(-1)?.text || "") ? [ANOTHER] : null;
  if (w.now || !w.steps.length || w.n > w.steps.length) return [w.now?.d && w.hint && !chat.turns.slice(w.at || 0).some((t) => t.text === HINT) && HINT, END].filter(Boolean);
  return [w.steps.length < MOST && DEEPER, ...(chat.turns.at(-1)?.next || []).slice(0, 1), END].filter(Boolean);
}
export function coachSpot(chat) {
  const w = handOf(chat);
  const s = w && !w.now && w.steps.at(-1);
  if (!s?.d) return null;
  return { decision: s.d, chosen: s.i, name: "this question of the tutor's", record: answered(s.q, s.i, s.q.t) };
}

/* ---------- the cards ---------- */

const frame = (title, sub, ...body) => h("figure.tv.tm-card.is-coach", h("div.tv-head", h("div.tv-names", h("b.tv-title", title), sub && h("span.tv-sub", sub))), body);
const wait = (title) => h("figure.tv.tm-card.is-coach", h("div.tv-head", { role: "status" }, h("div.tv-names", h("b.tv-title", title), h("span.tv-sub", "A turn or river is solved first, which can take some seconds"))), h("div.tv-hole", { style: { height: "150px" } }));

function table(q) {
  const b = q.b.length > 0;
  return [h("div.tm-hand", h("div", h("small", `You, ${q.p}`), cardRow(q.c, { small: true })), b && h("div", h("small", ["", "Flop", "Turn", "River"][q.s]), cardRow(q.b, { small: true })),
    h("dl.tm-figs", h("div", h("dt", "Pot"), h("dd", `${q.pot % 1 ? q.pot.toFixed(1) : q.pot} bb`)), q.call > 0 && h("div", h("dt", "To call"), h("dd", `${q.call % 1 ? q.call.toFixed(1) : q.call} bb`)))), story(q), roughLine(q)];
}

/** The kinds of play for somebody new, every size otherwise. Of the sizes the one the solver takes most stands for all, so that a size alone never costs a beginner. */
function choicesOf(d) {
  const all = asked(d).map((i) => ({ i, text: actLabel(d.acts[i], { pot: d.street ? d.pot : undefined }) }));
  if (!simple()) return all;
  const ups = d.acts.map((a, i) => i).filter((i) => isAggro(d.acts[i]));
  const one = ups.reduce((m, i) => (m < 0 || d.freq[i] > d.freq[m] ? i : m), -1);
  return all.filter(({ i }) => !ups.includes(i) || i === one).map((x) => (x.i === one ? { i: one, text: ups.every((i) => d.acts[i].allin) ? "All-in" : d.acts[one].t === "b" ? "Bet" : "Raise" } : x));
}

async function question(a, env) {
  const { chat } = env;
  const box = h("div");
  const at = () => env.memo() || {};
  const mine = () => (chat.coach?.id === a.hand ? chat.coach : null);
  const isNow = () => { const w = mine(); return !!w && !w.over && String(w.n) === String(a.n) && w.steps.length < +a.n; };
  let panel = null;
  const lead = () => [at().why && h("p.tm-line.soft", String(at().why)), at().lead && h("p.tm-line", String(at().lead)), at().ask && h("p.ck-ask", String(at().ask))];
  const draw = async () => {
    const { q } = at();
    const x = isNow() && mine().now;
    panel?.stop();
    panel = null;
    const title = `Question ${a.n}`;
    if (!x?.d) {
      const w = mine();
      const s = w?.steps[+a.n - 1];
      return fill(box, frame(title, q.n, lead(), table(q), !s && h("p.tm-exact", "This question was left here.")));
    }
    if (!Number.isInteger(x.pick)) {
      const acts = q.acts.map(readAct);
      return fill(box, frame(title, q.n, lead(), table(q), !at().ask && h("p.ck-ask", "What do you do, and why?"),
        h("div.acts", { role: "group", "aria-label": "Your answer" }, choicesOf(x.d).map(({ i, text }) => h("button.act", { type: "button", style: { "--c": actColor(acts[i], acts) }, onclick: () => ((x.pick = i), draw()) }, text))),
        left(x.d) && h("p.tm-exact", `${left(x.d)} So it is not among the answers.`), h("p.tm-exact", exactWords(q))));
    }
    const { whyPanel } = await import("./think.js");
    panel = whyPanel(x.d, x.pick, {
      word: actLabel(x.d.acts[x.pick], { pot: x.d.street ? x.d.pot : undefined }), onBack: () => (delete x.pick, draw()),
      onDone: (said) => {
        const w = mine();
        if (!w?.now || chat.live) return;
        w.pending = { i: x.pick, ids: said?.ids || [], said: said?.text || "" };
        chat.send([spoken(x.d, x.pick, said?.ids || []), said?.text].filter(Boolean).join(" "));
      },
    });
    fill(box, frame(title, q.n, lead(), table(q), panel.el));
    panel.focus();
  };
  const begin = async () => {
    const w = mine();
    w.tail?.();
    fill(box, wait(+a.n === 1 ? "Looking for a hand that is worth your time" : "Working out the next question"));
    try {
      if (w.under?.n !== +a.n) w.under = { n: +a.n, run: +a.n === 1 ? firstHand({ nth: runs() }) : (ahead(w), w.next.job) };
      const s = await w.under.run;
      if (!isNow()) return at().q ? draw() : fill(box, h("p.tv-gone", "The hand was ended here."));
      w.next = null;
      if (!s) {
        // No sure question is left: better none than one with a doubtful answer.
        w.over = true;
        env.note({ none: 1, say: "The solver has no sure answer for another question on this hand." });
        chat.turns.push({ role: "assistant", text: mark(w, "end"), shown: {} });
        fill(box, h("p.tm-line", NONE));
        chat.save?.();
        return chat.tell();
      }
      const q = w.now?.q || pack(s.d);
      w.now = { q, d: s.d, ask: s.ask || "", kind: s.kind || "", trunk: s.trunk ?? true };
      w.at = env.index;
      const was = w.steps.filter((x) => x.trunk).at(-1);
      const took = was && s.trunk && s.d.street && was.i !== topOf(was.q) ? `The hand goes on with the solver's play: ${low(labels(was.q)[topOf(was.q)])}.` : "";
      env.note({ q, ask: w.now.ask, kind: w.now.kind, trunk: w.now.trunk, lead: took, why: s.why || "", say: `An open question of the tutor's: ${spotSay(q)}. The player has not answered yet. Do not give the answer, and no hint unless asked for one.` });
      w.redraw = draw;
      w.hint = String(hint(s.d) || "");
      chat.placeholder = "Your play, and why";
      await draw();
      import("./drills.js").then((m) => m.rangeEquity(s.d)).catch(() => {});
      chat.tell();
    } catch (e) {
      const t = String(e?.message || "");
      if (w) w.under = w.next = null;
      fill(box, frame("No question yet", "", h("p", /^[A-Z].*\.$/.test(t) && !/Error/.test(t) ? t : "The solver could not make this question."), h("div", h("button.btn.small", { type: "button", onclick: begin }, "Try again"))));
    }
  };
  handOf(chat);
  if (at().none) fill(box, h("p.tm-line", NONE));
  else if (sound(at().q)) {
    const w = isNow() && mine();
    if (w?.now && !w.now.d) {
      fill(box, wait("Setting the hand up again"));
      alive(w.now).then((d) => { w.hint = String(hint(d) || ""); w.redraw = draw; draw(); chat.tell(); }, () => ((w.over = true), draw(), chat.tell()));
    } else {
      if (w) w.redraw = draw;
      await draw();
    }
  } else if (isNow()) begin();
  else fill(box, h("p.tv-gone", "This question was not kept."));
  return { el: box, say: at().say || "A question is being worked out." };
}
const NONE = "The solver has no sure answer for another question on this hand, so I ask none.";
const topOf = (q) => q.fr.indexOf(Math.max(...q.fr));
const runs = () => store.all("sessions").filter((x) => x.topic === "coach").length;

async function verdict(a, env) {
  const { chat } = env;
  const box = h("div");
  const at = () => env.memo() || {};
  const w = handOf(chat);
  const s = w?.id === a.hand ? w.steps[+a.n - 1] : null;
  const isLast = () => !!w && !w.over && w.steps.length === +a.n && w.n === +a.n;
  let said = null;
  const draw = () => {
    const { q, a: i, lines, tip, nums, said: kept } = at();
    if (!sound(q) || !q.acts[i]) return fill(box, h("p.tv-gone", "This answer was not kept."));
    const g = gradeOf(q, i);
    const best = topOf(q);
    const acts = q.acts.map(readAct);
    const l = labels(q);
    fill(box, frame(`Question ${a.n}`, "",
      h("div.tm-verdict", { role: "status", class: toneOf(g) }, icon(markOf(g)), h("b", labelOf(g)), h("span", costWords(q, i))),
      g.score < 100 && i !== best && h("p.tm-line", "Better: ", h("b", [...new Set([best, ...betterThan(thin(q), i)])].filter((j) => j === best || kindOf(acts[j]) !== kindOf(acts[best])).map((j) => low(l[j])).join(" or ")), "."),
      said?.el || (kept ? h("div.th-said", { class: kept.t }, h("div.th-words", h("h3", kept.h), kept.l.map((t) => h("p", String(t))))) : h("p.tm-line.soft", "You gave no reason, so only the play is judged. A right play for no reason does not help you in the next hand.")),
      reasonBlock({ lines, tip, nums }), toldActs(acts, told(q), { ev: settings().showEv && q.ev, pot: q.s ? q.pot : undefined, chosen: i }), restWords(q),
      isLast() && w.steps.length < MOST && h("div.tm-foot", h("button.btn.small.main", { type: "button", onclick: () => chat.live || !isLast() || chat.send(DEEPER) }, DEEPER)),
      isLast() && w.steps.length >= MOST && h("div.tm-foot", h("button.btn.small.main", { type: "button", onclick: () => chat.live || !isLast() || chat.send(END) }, "What to take along"))));
  };
  if (isLast()) w.tail = draw; // drawn again without its button, once the next question or the end is there
  if (s?.d && at().a === undefined) {
    const rec = { ...answered(s.q, s.i) };
    env.note({ q: s.q, a: s.i, say: `The tutor's question ${a.n}, answered. ${spotSay(s.q, s.i)}.` });
    keep(chat, rec, "coach").catch((e) => console.warn("coach", e));
    const [{ verdictOf }, dr] = await Promise.all([import("./think.js"), import("./drills.js")]);
    if (s.think) {
      const e = { d: s.d, i: s.i, a: rec, think: s.think };
      const grab = () => {
        const el = said?.el;
        const words = el && { t: [...el.classList].find((c) => /^is-/.test(c)) || "", h: el.querySelector("h3")?.textContent || "", l: [...el.querySelectorAll(".th-words>p")].map((p) => p.textContent) };
        if (words && !/^(?:Checking your|Claude is)/.test(words.h)) env.note({ said: words }), chat.save?.();
      };
      said = verdictOf(e, { save: (why) => {
        rec.why = s.why = why;
        env.note({ why });
        // The same answer in the player's results, now with what became of the reason.
        const doc = store.get("sessions", chat.quizRun);
        if (doc?.hands) store.put("sessions", chat.quizRun, { ...doc, hands: doc.hands.map((x) => (x.t === rec.t && x.k === rec.k ? { ...x, why } : x)) });
        setTimeout(grab, 0);
      } });
    }
    draw();
    chat.upTo = box;
    await dr.rangeEquity(s.d).catch(() => {});
    const words = reasonOf(why(s.d, s.i));
    s.tip = words.tip || "";
    env.note(words);
    draw();
    chat.save?.();
    chat.tell();
  } else {
    if (isLast()) ahead(w);
    draw();
  }
  return { el: box, say: at().say || "An answer of the player's to the tutor's question." };
}

let app = null;
function icon(name) {
  if (app) return app.icon(name);
  const el = h("i.ico", { "aria-hidden": "true" });
  import("./app.js").then((m) => ((app = m), el.replaceWith(m.icon(name))), () => {});
  return el;
}

/** What the end shows, as plain data. */
async function endOf(w) {
  const rows = w.steps.map((x, k) => {
    const v = x.why?.v;
    return { n: k + 1, did: labels(x.q)[x.i], best: labels(x.q)[topOf(x.q)], play: labelOf(x.g), ok: counts(x.g) && x.g.score === 100, reason: { main: "right", minor: "true, not what matters", mixed: "half right", wrong: "wrong", none: "no reason", unknown: "not judged" }[v] || "none given" };
  });
  await Promise.all(w.steps.map((x) => alive(x).catch(() => null)));
  const s = sentence(w.steps.filter((x) => x.d));
  const drill = s && (await drillFor(s.step).catch(() => null));
  return { rows, text: s?.text || "", from: s ? `${s.step.q.n}, ${["preflop", "flop", "turn", "river"][s.step.q.s]}` : "", drill };
}
/** One line over everything: how the plays and the reasons went, with nothing smoothed over. */
export function overall(rows) {
  const n = rows.length;
  const ok = rows.filter((r) => r.ok).length;
  const given = rows.filter((r) => ["right", "true, not what matters", "half right", "wrong"].includes(r.reason));
  const good = given.filter((r) => r.reason === "right").length;
  const plays = ok === n ? (n === 1 ? "The play was right." : "All plays were right.") : !ok ? (n === 1 ? "The play was wrong." : "None of the plays was right.") : `${ok} of ${n} plays were right.`;
  if (!given.length) return plays;
  return `${plays} ${good === given.length ? (good === 1 ? "The reason I could check was right." : "So were all the reasons I could check.").replace(/^So were all/, ok === n ? "So were all" : "All") : !good ? "None of the reasons I could check named what matters." : `${good} of ${given.length} reasons I could check named what matters.`}`;
}

async function theEnd(a, env) {
  const { chat } = env;
  const box = h("div");
  const w = handOf(chat);
  let e = env.memo()?.end;
  w?.tail?.();
  if (!e && w?.id === a.hand) {
    fill(box, wait("Putting it together"));
    e = await endOf(w);
    env.note({ end: e, say: `The tutor's questions on this hand are over. ${overall(e.rows)} To remember: ${e.text}` });
  }
  chat.placeholder = "";
  if (!e || !Array.isArray(e.rows)) return { el: h("p.tv-gone", "This was not kept."), say: "" };
  const kept = () => rules().some((r) => r.text === e.text);
  const save = h("button.btn.small", { type: "button", disabled: kept(), onclick: () => {
    keepRule({ text: e.text, from: e.from });
    save.disabled = true;
    save.textContent = "In your playbook";
    toast("Kept in your playbook");
  } }, kept() ? "In your playbook" : "Keep it in my playbook");
  const { drill } = e;
  const start = async () => (await import("./app.js")).go("practice", drill.spec ? { spec: drill.spec } : { drill: drill.drill });
  fill(box, frame("What to take along", overall(e.rows),
    e.text && h("div.ck-keep", h("p", String(e.text)), save),
    e.rows.length < LEAST && h("p.tm-exact", "This was a short one, so it says little about you."),
    h("table.tm-diff.tm-steps-table", h("thead", h("tr", h("td"), ["You", "Solver, mostly", "Your reason"].map((t) => h("th", { scope: "col" }, t)))),
      h("tbody", e.rows.map((r) => h("tr", h("th", { scope: "row" }, String(r.n)), h("td", { class: r.ok ? "ok" : "bad" }, r.did), h("td", r.best), h("td", r.reason))))),
    drill && h("div.ck-drill", h("div", h("b", drill.spec?.name || drill.name), h("p.soft", drill.spec?.blurb || "The drill closest to this question.")), h("button.btn.main", { type: "button", onclick: start }, "Drill exactly this"))));
  return { el: box, say: env.memo()?.say || "" };
}

export async function coachCard(a, ctx, env) {
  if (!env.chat) return { el: h("div"), say: "The tutor asks the player about one hand, step by step." };
  return a.n === "end" ? theEnd(a, env) : a.told ? verdict(a, env) : question(a, env);
}

/** A new chat in which the tutor asks. */
export async function startCoach() {
  const { Chat, open, remember } = await import("./tutor.js");
  const c = new Chat({ kind: "topic", title: "Your tutor asks", facts: [] });
  remember(c);
  open(c);
  c.send(COACH);
  return c;
}

/* ---------- which questions are asked ---------- */

export const MOST = 5; // questions about one hand
export const LEAST = 3;
const PATIENCE = 15000; // ms to look for a hand among the weak spots
const drillsMod = () => import("./drills.js");

/* ---------- is the answer sure? ---------- */

/** Has the solver a sure answer to this decision, whichever play is chosen? The limits are those of Practice; nothing is loosened here. */
export function sureStep(d, isSure) {
  if (!d?.freq?.length || d.acts.length < 2 || d.proxy || d.rough || d.doubt || d.marks || d.multi || d.limits || isHint(d) || d.hero?.cards?.length !== 2) return false;
  // Also with "Every kind of spot" on: there Practice deals rougher ones on request, but a verdict on somebody's thinking needs a sure answer.
  if (!isSure({ k: d.key, c: d.hero.cards, p: d.seats[d.hero.seat].name, s: d.street, acts: [] })) return false;
  const l = asked(d);
  const g = l.map((i) => grade(d, i));
  // Before the flop most calls of the big blind have a raise beside them that cannot be judged. Fold or call is a sure question all the same, so that is what is asked.
  return (l.length === d.acts.length || !d.street) && l.length > 1 && l.includes(mainOf(d)) && grade(d, mainOf(d)).score === 100 && g.some((x) => x.score < 100);
}
/** The plays the solver has a sure verdict on. */
export const asked = (d) => d.acts.map((_, i) => i).filter((i) => ((g) => counts(g) && !g.tied)(grade(d, i)));
/** So one-sided that nobody has to think: the next best kind of play gives up more than a third of the pot. */
export function dull(d) {
  if (d.look?.trivial && !narrow()) return true;
  if (!d.street || !d.ev) return false;
  const k = kindOf(d.acts[mainOf(d)]);
  const best = (f) => Math.max(...d.ev.filter((_, i) => f(kindOf(d.acts[i]))));
  return best((x) => x === k) - best((x) => x !== k) > 0.35 * d.pot;
}

/* ---------- where to begin ---------- */

/** Pure. The kept plan first, then proven weaknesses, a proven kind of wrong reason, and the latest costly mistakes. */
export function sources({ plan = null, analysis: a, thinking = null }) {
  const out = [];
  const ok = (id) => id && SURE.has(id);
  const add = (x) => out.some((y) => (x.drill && y.drill === x.drill) || (x.hand && y.hand === x.hand)) || out.push(x);
  const t = soundPlan(plan) && plan.leak && !plan.early && topic(plan.topic); // one made without anything proven says nothing about the player
  const own = t && t.drills.find(ok);
  if (own) add({ id: "plan", why: `This is what you work on this week: ${t.name}.`, drill: own });
  for (const l of a?.leaks || []) {
    const dr = [l.drill, ...(l.drills || [])].find(ok);
    if (dr) add({ id: "leak", why: `This is one of your proven weaknesses: ${low(l.title)}.`, drill: dr });
  }
  const lead = thinking?.lead;
  const said = lead?.proof.map((p) => p.a).find((x) => ok(x.d));
  if (said) add({ id: "reason", why: `Your reasons go wrong here most: ${low(lead.title)}.`, hand: said });
  for (const m of (a?.mistakes || []).filter((x) => ok(x.d)).slice(0, 3)) add({ id: "mistake", why: "This is close to a hand you got wrong lately.", hand: m });
  return out;
}
/** Pocket cards of hands noted in the session that runs now: nothing is said about those before it has ended (notes.js). */
const quiet = () => new Set(notes().filter(held).filter((x) => x.cards).map((x) => classOf(...x.cards)));

export async function firstHand({ nth = 0, avoid = new Set(), signal } = {}) {
  const m = await drillsMod();
  const all = store.all("sessions");
  const analysis = analyse(all);
  const list = sources({ plan: store.get("meta", "plan")?.plan, analysis, thinking: reasoning(flatten(all)) });
  const off = quiet();
  const opt = { now: true, fast: true, signal, avoid, level: 2 };
  const good = async (d) => d && !off.has(classOf(...d.hero.cards)) && sureStep(d, m.isSure) && !dull(d) && (d.street !== 3 || (await offers(d)).filter((x) => TWISTS.includes(x.id)).length > 1);
  let left = null; // sure, but plain
  const until = Date.now() + PATIENCE;
  const order = list.map((_, i) => list[(i + nth) % list.length]);
  for (const s of [...order, null]) {
    for (let k = 0; k < (s ? 4 : 16); k++) {
      if (signal?.aborted) throw new Error("cancelled");
      if (left && Date.now() > until) return left;
      if (s && Date.now() > until) break; // nobody waits for minutes: then one that needs no solving
      let d;
      try {
        if (s?.hand) d = await m.similar(s.hand, { ...opt, other: k < 3 });
        else {
          const dr = s ? m.drill(s.drill) : m.choose(m.profile(all, analysis), [], within(m.DRILLS.filter((x) => x.quick && SURE.has(x.id))));
          if (!dr || dr.available === false || (s && narrow() && !within([dr, ...m.DRILLS]).includes(dr))) break;
          d = await dr.make(eased(dr, opt));
        }
      } catch (e) {
        if (signal?.aborted) throw e;
        if (!s && k > 3) throw e;
        break;
      }
      const why = s ? s.why : list.length ? "There is no sure question from your weak spots right now, so this is another one." : "I don't know your weak spots yet, so here is a common one.";
      if (await good(d)) return { d, why, id: s?.id || "any" };
      if (!left && d && !off.has(classOf(...d.hero.cards)) && sureStep(d, m.isSure) && d.street < 3) left = { d, why, id: s?.id || "any" };
    }
  }
  if (left) return left;
  throw new Error("The solver found no hand it is sure enough about just now.");
}

/* ---------- one step deeper ---------- */

const TWISTS = ["size", "suit", "kicker"];
const seatOf = (d) => d.seats[d.hero.seat].name;
const foeOf = (d) => d.seats.find((s, i) => !s.folded && i !== d.hero.seat)?.name || "the other player";
const does = (who, a, pot) => (a.t === "x" ? `${who} checks` : a.t === "c" ? `${who} calls` : a.t === "f" ? `${who} folds` : a.allin ? `${who} goes all-in` : a.t === "b" ? `${who} bets ${bb(a.to)} bb` : `${who} raises to ${bb(a.to)} bb`);
const again = (d, over) => ({ k: d.key, c: d.hero.cards, p: seatOf(d), d: d.street ? "full-hand" : d.drill, ...over });
const top = (mix, ok) => mix.reduce((m, x, i) => (ok(i) && (m < 0 || x > mix[m]) ? i : m), -1);
const shuffled = (l, random) => l.map((x) => [random(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);

/** The other player answers the solver's play with a bet or a raise. */
async function* back(d) {
  const i = mainOf(d);
  if (d.view.next(i) !== "node" || !d.tree.has([...d.steps, i])) return;
  const n = await d.tree.node([...d.steps, i]);
  const j = top(n.mix, (k) => isAggro(n.acts[k]) && n.next(k) === "node");
  if (j < 0 || n.mix[j] < 0.05) return;
  yield { path: [...d.path, i, j], ask: `And if ${does(foeOf(d), n.acts[j])}?` };
}
/** The next card, after the solver's play and the answer that keeps the pot open. */
async function* card(d, random) {
  if (d.street > 2) return;
  const i = mainOf(d);
  let path = [...d.path, i];
  let said = "";
  if (d.view.next(i) === "node") {
    if (!d.tree.has([...d.steps, i])) return;
    const n = await d.tree.node([...d.steps, i]);
    const j = top(n.mix, (k) => n.next(k) === "card");
    if (j < 0 || n.mix[j] < 0.05) return;
    path = [...path, j];
    said = `${does(foeOf(d), n.acts[j])} and `;
  } else if (d.view.next(i) !== "card") return;
  const kinds = new Map();
  const deck = shuffled([...Array(52).keys()].filter((c) => !d.board.includes(c) && !d.hero.cards.includes(c)), random);
  for (const c of deck) for (const k of turnKinds(d.board, c)) kinds.has(k) || kinds.set(k, c);
  const cards = [...new Set([...shuffled(["flush", "straight", "over", "pair"], random), "blank"].map((k) => kinds.get(k)).filter((c) => c !== undefined))].slice(0, 3);
  for (const c of cards) yield { path: [...path, "23456789TJQKA"[c >> 2] + "cdhs"[suit(c)]], ask: `And if ${said}the ${STREETS[d.street + 1].toLowerCase()} is the ${pretty(c)}?`, card: true };
}
/** From the start of a new street to the player's own decision: the other player does what the solver does there most. */
async function toMe(m, d, x) {
  const seat = seatOf(d);
  const at = await m.replay(again(d, { k: `${d.key.split("|")[0]}|${x.path.join(".")}`, p: seat })).catch(() => null);
  if (at?.view.player === d.view.player) return { d: at, ask: x.ask };
  if (!at || !x.card) return null;
  const v = at.view; // the other player is first to act there
  const j = top(v.mix, (k) => v.next(k) === "node");
  if (j < 0) return null;
  const on = await m.replay(again(d, { k: `${d.key.split("|")[0]}|${[...x.path, j].join(".")}` })).catch(() => null);
  return on && { d: on, ask: `${x.ask} ${does(foeOf(d), v.acts[j])}.` };
}
/** One thing changed: the size of the bet faced, the suits, or the side card. */
async function twist(m, d, done) {
  const can = (await offers(d)).map((x) => x.id);
  const out = [];
  for (const id of TWISTS.filter((x) => can.includes(x) && !done.includes(x))) {
    const x = await change(d, id).catch(() => null);
    const b = x?.sides[1].d;
    if (!b) continue;
    let k = d.key;
    if (id === "size") k = `${d.key.split("|")[0]}|${[...d.path.slice(0, -1), b.steps.at(-1)].join(".")}`;
    const at = await m.replay(again(d, { k, c: b.hero.cards })).catch(() => null);
    const last = (y) => y.trail.filter((t) => t.a).at(-1)?.a;
    if (at) out.push({ d: at, kind: id, ask: id === "size" ? `Back to your hand. And if ${foeOf(d)} had ${last(at).allin ? "gone all-in" : `made it ${bb(last(at).to)} bb`} instead of ${last(d).allin ? "going all-in" : `${bb(last(d).to)} bb`}?` : `Same spot, but you hold ${prettyAll(at.hero.cards)} instead of ${prettyAll(d.hero.cards)}. What now?` });
  }
  return out;
}
/** Before the flop: the same hand in another seat, or the nearest hand that is played the other way. */
async function before(m, d, done) {
  const { line, stack, players: n = 6, stacks } = readPreKey(d.key);
  const out = [];
  const put = async (o, x) => {
    const at = await m.replay({ ...again(d), ...o }).catch(() => null);
    if (at) out.push({ d: at, ...x(at) });
  };
  if (!done.includes("near")) {
    const x = neighbour(d);
    if (x) await put({ c: x.cards }, () => ({ kind: "near", ask: `Same seat, but you hold ${x.name}. What now?` }));
  }
  if (!done.includes("seat") && !stacks && n >= 6) {
    const up = line.findIndex((t) => t !== "f");
    const extra = n - 6;
    const l = [0, 1, 2, 3].map((i) => (up < 0 ? Array(extra + i).fill("f") : line.length === n - 1 && line.slice(up + 1).every((t) => t === "f") ? Object.assign(Array(n - 1).fill("f"), { [extra + i]: line[up] }) : null)).filter((x) => x && x.join() !== line.join());
    const far = (x) => Math.abs((up < 0 ? x.length - line.length : x.findIndex((t) => t !== "f") - up));
    for (const x of l.sort((p, q) => far(q) - far(p))) {
      const was = out.length;
      await put({ k: preKey(x, stack, n), p: undefined }, (at) => ({ kind: "seat", ask: up < 0 ? `Same hand, but you sit in ${seatOf(at)}. Everybody before you folds. What now?` : `Same hand, but ${raiserOf(at)} raises instead of ${raiserOf(d)}. What now?` }));
      if (out.length > was && kindOf(out.at(-1).d.acts[mainOf(out.at(-1).d)]) !== kindOf(d.acts[mainOf(d)])) break; // the answer turns: that is the one to ask
    }
    // Of the seats the one that turns the answer, or else the first.
    const seats = out.filter((x) => x.kind === "seat");
    if (seats.length > 1) out.splice(0, out.length, ...out.filter((x) => x.kind !== "seat"), seats.at(-1), ...seats.slice(0, -1));
  }
  if (!done.includes("same")) {
    const x = neighbour(d, { same: true });
    if (x) await put({ c: x.cards }, () => ({ kind: "same", ask: `And with ${x.name} in the same seat?` }));
  }
  return out;
}
const raiserOf = (d) => /^(\S+) raises/.exec([...(d.history || [])].reverse().find((t) => / raises/.test(t)) || "")?.[1];

const best = (d) => kindOf(d.acts[mainOf(d)]);
/** What comes after these steps. The hand itself goes on after every second question at the latest; in between one thing is changed. */
export async function nextStep(steps, { signal, random = Math.random } = {}) {
  if (steps.length >= MOST) return null;
  const m = await drillsMod();
  const trunk = steps.filter((x) => x.trunk).at(-1).d;
  const at = steps.findLastIndex((x) => x.trunk);
  const here = steps.slice(at + 1).map((x) => x.kind);
  const seen = new Set(steps.map((x) => `${x.d.key} ${x.d.hero.cards}`));
  const fine = (x) => x?.d && !seen.has(`${x.d.key} ${x.d.hero.cards}`) && sureStep(x.d, m.isSure);
  let plain = null;
  const take = (x, trunk) => {
    if (!fine(x)) return null;
    const y = { d: x.d, ask: x.ask, kind: x.kind, trunk };
    // Other suits that change nothing are a poor question: only when there is no better one.
    const idle = x.kind === "suit" && best(x.d) === best(steps.filter((s) => s.trunk).at(-1).d);
    if (!dull(x.d) && !idle) return y;
    plain ??= y;
    return null;
  };
  const stop = () => {
    if (signal?.aborted) throw new Error("cancelled");
  };
  if (!trunk.street) {
    for (const x of await before(m, trunk, here)) { const y = take(x, false); if (y) return y; }
    return plain;
  }
  const goOn = async () => {
    for (const [kind, gen] of random() < 0.4 ? [["back", back(trunk)], ["card", card(trunk, random)]] : [["card", card(trunk, random)], ["back", back(trunk)]]) {
      for await (const x of gen) {
        stop();
        const y = take({ ...(await toMe(m, trunk, x)), kind }, true);
        if (y) return y;
      }
    }
    return null;
  };
  const turn = async () => {
    for (const x of await twist(m, trunk, here)) { stop(); const y = take(x, false); if (y) return y; }
    return null;
  };
  // The same hand has to get further, so a street is not circled for long.
  const first = trunk.street < 3 && (here.length > 0 || random() < 0.5) ? [goOn, turn] : [turn, goOn];
  for (const f of first) { const y = await f(); if (y) return y; }
  return plain;
}

/* ---------- the play in the player's words ---------- */

const PLAYS = [["fold", /\b(?:fold(?:ing)?|muck|give (?:it )?up|let it go|lay (?:it )?down)\b/], ["check", /\bcheck(?:ing)?\b(?! ?-?rais)/], ["call", /\bcall(?:ing)?\b/], ["raise", /\b(?:rais(?:e|ing)|re-?rais(?:e|ing)|bet(?:ting)?|shov(?:e|ing)|jam(?:ming)?|all[- ]?in|check-?rais(?:e|ing)|[34]-?bet(?:ting)?|open(?:ing)?)\b/]];
const NOT = /\b(?:not|never|no|don't|dont|won't|wouldn't|can't|cannot|isn't|instead of|rather than|than|if|he|she|they|villain|people|opponents?|nobody|everybody|hands|to)\s+(?:\w+\s+){0,2}$/;
const REASON = /[,.;:!\n]|\b(?:because|cause|cuz|since|as|so that|to (?:get|make|protect|see|win))\b/;
/** Where there is one play that can be meant and nothing else, it is taken; everything else is asked back. */
export function readPlay(text, d) {
  const t = String(text).toLowerCase().replace(/’/g, "'");
  const find = (s) => [...new Set(PLAYS.flatMap(([k, re]) => [...s.matchAll(new RegExp(re, "g"))].filter((x) => !NOT.test(s.slice(0, x.index))).map(() => k)))];
  const head = t.split(REASON)[0];
  const l = find(head);
  const kinds = l.length ? l : find(t);
  if (kinds.length !== 1) return null;
  const all = d.acts.map((a, i) => ({ a, i })).filter(({ a }) => kindOf(a) === kinds[0]);
  if (!all.length) return { none: kinds[0] };
  if (all.length === 1) return { i: all[0].i };
  if (/\b(?:shov|jam|all[- ]?in)/.test(t)) return all.find(({ a }) => a.allin) || { sizes: all.map((x) => x.i) };
  const pot = d.pot;
  const share = /(\d+(?:\.\d+)?)\s?(?:%|percent)/.exec(head)?.[1] / 100 || (/\b(?:third|1\/3)\b/.test(head) ? 0.33 : /\bhalf\b|\b1\/2\b/.test(head) ? 0.5 : /\b(?:two[- ]thirds|2\/3)\b/.test(head) ? 0.67 : /\b(?:three[- ]quarters|3\/4)\b/.test(head) ? 0.75 : /\bpot\b/.test(head) ? 1 : 0);
  const to = +(/(\d+(?:\.\d+)?)\s?(?:bb|big blinds?)\b/.exec(head)?.[1] || 0) || (share && all.every(({ a }) => a.t === "b") ? share * pot : 0);
  if (!to) return { sizes: all.map((x) => x.i) };
  const best = all.filter(({ a }) => a.to).sort((x, y) => Math.abs(Math.log(x.a.to / to)) - Math.abs(Math.log(y.a.to / to)))[0];
  return best && Math.abs(Math.log(best.a.to / to)) < 0.3 ? { i: best.i } : { sizes: all.map((x) => x.i) };
}

/* ---------- the end ---------- */

const wrongPlay = (x) => counts(x.g) && x.g.score < 100;
const wrongReason = (x) => (x.why?.r || []).find((r) => r.i && r.v === "wrong");
/** The one thing to remember: from the dearest wrong play, else from a wrong reason behind a right one, else from the last question. {text, step} or null. */
export function sentence(steps) {
  const bad = steps.filter(wrongPlay).filter((x) => x.tip).sort((a, b) => a.g.score - b.g.score || (b.g.loss || 0) - (a.g.loss || 0))[0];
  if (bad) return { text: bad.tip, step: bad };
  for (const x of steps) {
    const r = wrongReason(x);
    const t = r && reminder(kindOf(x.d.acts[x.i]), r.i);
    if (t) return { text: t, step: x };
  }
  const last = steps.filter((x) => x.tip).at(-1);
  return last ? { text: last.tip, step: last } : null;
}
/** A drill of just such spots: same seats, same street, same kind of hand. {spec} or {drill, name}; null where there is nothing sure to deal. */
export async function drillFor(step) {
  const m = await drillsMod();
  const { d } = step;
  const kind = handKind(attempt(d, 0));
  const [me, foe] = [seatOf(d), foeOf(d)];
  const cap = (t) => t[0].toUpperCase() + t.slice(1);
  const tries = [];
  const six = d.seats.length > 6 ? { seats: d.seats.length } : {};
  if (d.street) {
    const street = STREETS[d.street].toLowerCase();
    const ups = d.trail.filter((x) => x.a && x.street === d.street && isAggro(x.a)).length;
    const facing = !(d.toCall > 0) ? "check" : ups > 1 ? "raise" : "bet";
    const what = `${facing === "check" ? "nobody has bet yet" : `facing a ${facing}`} on the ${street}`;
    const base = { street, hero: [me], villain: [foe], pot: ["raised"], facing, ...six };
    tries.push({ ...base, name: `${cap(kind)}, ${what}`, blurb: `${me} against ${foe}, with the kind of hand you were just asked about.`, hands: [kind] }, { ...base, name: `${me} against ${foe}, ${what}`, blurb: "The spot you were just asked about, with all kinds of hands." });
  } else {
    const up = readPreKey(d.key).line.filter((t) => /^[ra]/.test(t)).length;
    const spot = ["rfi", "vs_open", "vs_3bet"][up];
    const base = { street: "preflop", hero: [me], spots: [spot], ...(up && raiserOf(d) && { villain: [raiserOf(d)] }), ...six };
    if (spot) tries.push({ ...base, name: up ? `${me} facing a raise from ${raiserOf(d)}` : `Opening from ${me}`, blurb: "The spot you were just asked about, with all kinds of hands." });
  }
  for (const spec of tries) {
    const v = m.validateSpec(spec);
    if (v?.ok && m.sureOf(v.spec) !== "none") return { spec: v.spec };
  }
  const id = (topicOfDrill(d.drill) || topicOfSpot(d))?.drills.find((x) => m.drill(x)?.available !== false && SURE.has(x));
  return id ? { drill: id, name: m.drill(id).name } : null;
}

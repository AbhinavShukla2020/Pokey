// Cards in an answer that lead somewhere: an example hand, the spot in Study, a live solve, a drill, a lesson, an
// old hand. Each checks that its target exists before it is shown. Also the way back to the chat afterwards.
import { h, fill, ago, pct, pick } from "./util.js";
import { prettyAll, name } from "./cards.js";
import { STREETS, actLabel, readAct } from "./model.js";
import { cardRow } from "./table.js";
import { dealsAgain } from "./guessed-answers.js";
import { libraryIndex } from "./tree.js";
import { stopSolve } from "./engine.js";
import { plain } from "./study-kit.js";
import { Gone, NotSolved, actorOf, actsOf, customSpot, dealable, dealCard, provenHands, findSpot, fromDecision, handAt, mixOf, pastMistake, rangeOf, spotSub, spotTitle, studyLink, toCard } from "./tutor-spot.js";
import { actTable, frame, rangeBody, studyGo } from "./tutor-pictures.js";
import { saidShare } from "./close-opens.js";

const no = (t) => { throw new Gone(t); };
const drills = () => import("./drills.js").catch(() => no("Practice could not be loaded."));
const within = (p, ms) => Promise.race([p, new Promise((_, bad) => setTimeout(() => bad(new Gone("That took too long.")), ms))]);
const low = (t) => t[0].toLowerCase() + t.slice(1);

/** One row: something small to look at, a name, a line under it, and where it leads. */
function link(kind, { look, title, sub, go, label }) {
  return h("div.tv.tv-link", { class: "is-" + kind },
    look && h("div.tv-look", look),
    h("div.tv-names", h("b.tv-title", { title }, title), h("span.tv-sub", sub)),
    h("button.btn.small.tv-go", { type: "button", onclick: go, "aria-label": `${label}: ${title}` }, label));
}
const small = (cs) => cs?.length > 0 && cardRow(cs, { small: true });

/* ---------- example hands ---------- */

/** What is stored of an example, so that a chat shows the same hands again: {title, sub, board, hidden, rows: [{cards, made, act, mine, at}]} */
async function choose(a, ctx) {
  const asked = String(a.kind || a.type || "").toLowerCase().trim();
  if (a.drill) {
    const m = await drills();
    const x = m.drill(a.drill);
    if (!x || x.available === false) no("That drill is not there any more.");
    if (!x.quick) no("That drill has no example ready."); // its hands have to be solved first
    const d = await within(x.make({ level: 2 }), 8000);
    return asDecision(d, x.name);
  }
  const kind = { "": "opposite", mirror: "opposite", like: "similar", same: "similar", new: "similar", quiz: "similar", test: "similar", bluffs: "bluff", mixed: "close", mix: "close", bluffcatch: "call", "bluff-catch": "call" }[asked] || asked;
  const s = await findSpot(ctx, a);
  const d = ctx.decision;
  const here = !!d && !a.line && !a.flop && !a.then;
  const mine = here && d.hero.cards?.length === 2 ? d.hero.cards : null;
  // Before and on the flop nothing has to be solved, so the idea can come back in other clothes.
  if (kind === "similar" && mine && d.street < 2) {
    const m = await drills();
    const at = fromDecision(d);
    const x = await within(m.similar(at, { avoid: new Set([d.sig]) }), 8000).catch(() => null);
    if (x && String(x.hero.cards) !== String(mine)) return asDecision(x, "A hand on the same idea");
  }
  const acts = actsOf(s) || no("Nobody has a decision there.");
  const pot = s.post ? s.view.pot : undefined;
  const rows = (await provenHands(s, kind, mine)).map((x) => ({ cards: x.cards, made: x.made, act: `${actLabel(acts[x.i], { pot })}, ${pct(x.freq)}`, mine: !!x.mine, at: dealable(s, x.cards, x.i, here ? d.drill : "") }));
  const title = { opposite: "Same kind of hand, opposite play", similar: "A hand on the same idea", bluff: rows.length > 1 ? "Hands that bluff here" : "A hand that bluffs here", value: "Betting for value here", call: "Clear calls here", fold: "Clear folds here", close: "Close decisions here" }[kind];
  return { title, sub: `${spotTitle(s)}${s.post ? "" : ", " + low(spotSub(s))}`, board: s.board || [], hidden: kind === "similar", rows };
}
function asDecision(d, title) {
  const i = d.freq.indexOf(Math.max(...d.freq));
  return { title, sub: d.title, board: d.board, hidden: true, rows: [{ cards: d.hero.cards, made: "", act: `${actLabel(d.acts[i], { pot: d.street ? d.pot : undefined })}, ${saidShare(d.freq, i)}`, mine: false, at: fromDecision(d) }] };
}
const cardsOk = (l, most) => Array.isArray(l) && l.length <= most && l.every((c) => Number.isInteger(c) && c >= 0 && c < 52);

async function example(a, ctx, env) {
  let x = env.memo()?.pick;
  if (x && !(cardsOk(x.board, 5) && Array.isArray(x.rows) && x.rows.length && x.rows.every((r) => cardsOk(r.cards, 2)))) x = null;
  if (!x) {
    x = JSON.parse(JSON.stringify(await choose(a, ctx)));
    env.note({ pick: x });
  }
  const ix = await libraryIndex().catch(() => []);
  const there = (at) => !!at && (/^(pf|mw)\|/.test(String(at.k)) || ix.some((f) => f.id === String(at.k).split("|")[0]));
  if (x.hidden && !there(x.rows[0].at)) no("This example is no longer stored.");
  const row = (r) => {
    const act = h("span.tv-act.num", x.hidden ? h("button.tv-peek", { type: "button", onclick: () => fill(act, r.act) }, "Show the answer") : r.act);
    return h("li", small(r.cards), h("div.tv-names", r.mine ? h("b", "Your hand") : r.made ? h("b", r.made[0].toUpperCase() + r.made.slice(1)) : null, act),
      !r.mine && there(r.at) && dealsAgain(r.at) && h("button.btn.small.tv-go", { type: "button", "aria-label": `Try ${prettyAll(r.cards)}`, onclick: () => env.go("practice", { spot: r.at }) }, "Try it"));
  };
  return {
    say: `Example, "${x.title}" (${x.sub}${x.board.length ? ", board " + prettyAll(x.board) : ""}): ${x.rows.map((r) => `${r.mine ? "the player's own " : ""}${prettyAll(r.cards)}${r.made ? ` (${r.made})` : ""}: ${r.act}`).join("; ")}.${x.hidden ? " The answer is hidden until the player asks for it, so do not give it away." : ""}`,
    el: frame("example", { title: x.title, sub: x.sub }, x.board.length > 0 && h("div.tv-cards", small(x.board)), h("ul.tv-hands", x.rows.map(row))),
  };
}

/* ---------- places to go ---------- */

async function study(a, ctx, env) {
  const s = await findSpot(ctx, a).catch((e) => {
    // Study can solve a card that is not stored, so that is still somewhere to go.
    if (e instanceof NotSolved && e.spot.link) return e.spot;
    throw e;
  });
  const o = await studyLink(s);
  if (!o) no("This spot cannot be opened in Study.");
  return { say: `A link to this spot in Study: ${spotTitle(s)}, ${spotSub(s)}.`, el: link("study", { look: small(s.board), title: spotTitle(s), sub: s.post && s.path.length ? spotSub(s) : s.pre ? spotSub(s) : "Every hand, every option", label: "Study", go: () => env.go("study", o) }) };
}

async function drill(a, ctx, env) {
  const m = await drills();
  if (a.id || a.drill) {
    const d = m.drill(a.id || a.drill);
    if (!d || d.available === false) no("That drill is not available.");
    return { say: `A link to the drill "${d.name}".`, el: link("drill", { title: d.name, sub: d.blurb, label: "Start", go: () => env.go("practice", { drill: d.id }) }) };
  }
  const spec = Object.fromEntries(Object.entries(a).map(([k, v]) => [k, /^(name|blurb|street|facing|difficulty)$/.test(k) ? v : v.split(/[,;]\s*/)]));
  spec.name ||= [a.hero, a.villain && `against ${a.villain}`, a.street].filter(Boolean).join(" ") || "Practice drill";
  const v = m.validateSpec(spec);
  if (!v.ok) no("That drill cannot be dealt from the solved spots.");
  return { say: `A link to a drill made for this: ${JSON.stringify(v.spec)}.${m.sureSays(m.sureOf(v.spec), v.spec) && ` Under it the player reads: ${m.sureSays(m.sureOf(v.spec), v.spec)}`}`, el: link("drill", { title: v.spec.name, sub: [v.spec.blurb || m.customDrill(v.spec).blurb, m.sureSays(m.sureOf(v.spec), v.spec)].filter(Boolean).join(" "), label: "Start", go: () => env.go("practice", { spec: v.spec, by: "tutor" }) }) };
}

async function lesson(a, ctx, env) {
  const { lesson } = await import("./lessons.js");
  const l = lesson(String(a.id || a.lesson || "").trim());
  if (!l) no("That lesson does not exist.");
  return { say: `A link to the lesson "${l.name}".`, el: link("lesson", { title: l.name, sub: `Lesson. ${l.sum}`, label: "Read", go: () => env.go("learn", { lesson: l.id }) }) };
}

async function past(a, ctx, env) {
  const want = { fold: "fold", call: "call", check: "check", raise: "raise", bet: "raise" }[String(a.mistake || "").toLowerCase()];
  let x = env.memo()?.past;
  if (!x) {
    const f = await pastMistake(ctx.attempt, want);
    x = Object.fromEntries(["t", "k", "d", "s", "c", "b", "p", "a", "acts", "f", "e", "g", "l", "pot", "n"].map((k) => [k, f[k]]));
    env.note({ past: x });
  }
  if (!cardsOk(x.c, 2) || !Array.isArray(x.acts) || !Array.isArray(x.f)) no("That hand is no longer there.");
  if (!String(x.k).startsWith("pf|") && !(await libraryIndex().catch(() => [])).some((f) => f.id === String(x.k).split("|")[0])) no("The flop of that hand is no longer stored.");
  const lab = (i) => low(actLabel(readAct(x.acts[i]), { pot: x.s ? x.pot : undefined }));
  const said = `You chose ${lab(x.a)}, the solver prefers ${lab(x.f.indexOf(Math.max(...x.f)))}`;
  return { say: `An earlier hand of the player's, ${ago(x.t)}: ${prettyAll(x.c)}${x.b?.length ? " on " + prettyAll(x.b) : ""}, ${x.n}. ${said}.`, el: link("past", { look: small(x.c), title: `${x.n || "Your hand"}, ${ago(x.t)}`, sub: said, label: "Look", go: () => env.go("practice", { attempt: x }) }) };
}

/* ---------- a solve ---------- */

/** The street that is waiting for its solution, with the hand and chart once it is there. */
async function solve(a, ctx, env) {
  const then = env.memo()?.then;
  const ask = then ? { ...a, then } : a;
  let s;
  let wait = null;
  if (a.board || a.oop || a.ip) s = wait = customSpot(a);
  else {
    try {
      s = await findSpot(ctx, ask);
      if (s.pre) no("Only a turn or a river can be solved here.");
      if (s.crowd) no("A pot with three or more players is solved in Study, not here.");
      if (s.board.length < 4) {
        s = await toCard(s);
        const tree = await s.tree();
        // One that is still open: a card with a stored answer would show a chart where a solve was offered.
        const free = tree.deck(s.board).filter((c) => !ctx.decision?.hero.cards?.includes(c));
        const open = free.filter((c) => !tree.has([...s.steps, s.wait.i, name(c)]));
        const card = pick(open.length ? open : free);
        // Kept, so the chat offers the same card next time.
        env.note({ then: `${ask.then ? ask.then + "; " : ""}${name(card)}` });
        s = await dealCard(s, card);
      }
    } catch (e) {
      if (!(e instanceof NotSolved)) throw e;
      wait = e.spot;
    }
  }
  const board = (wait || s).board;
  const street = STREETS[board.length - 2].toLowerCase();
  const box = h("div");
  const mine = ctx.decision?.hero.cards?.length === 2 ? ctx.decision.hero.cards : null;
  const title = `${wait?.estimate ? "The" : "This"} ${street}, solved here`;

  const show = async (x, fresh) => {
    const me = actorOf(x);
    const rows = [];
    const hero = mine && ctx.decision.seats[ctx.decision.hero.seat].name === x.names[me] && !mine.some((c) => x.board.includes(c)) ? handAt(x, mine.map(name).join("")) : null;
    if (hero) rows.push([prettyAll(mine), hero.freq, { say: "not in range here", cls: "tv-mine" }]);
    const mix = mixOf(x);
    const say = `Solved ${prettyAll(x.board)}: ${spotTitle(x)}, whole range ${x.view.acts.map((q, i) => `${actLabel(q, { pot: x.view.pot })} ${pct(mix[i])}`).join(", ")}${hero?.freq ? `; ${prettyAll(mine)} ${x.view.acts.map((q, i) => `${actLabel(q, { pot: x.view.pot })} ${pct(hero.freq[i])} (EV ${hero.ev[i].toFixed(2)})`).join(", ")}` : ""}.`;
    if (fresh) env.note({ say, done: { acts: x.view.acts.map(({ t, to, allin }) => ({ t, to, allin })), pot: x.view.pot, mix, hero: hero?.freq || null, who: x.names[me] } });
    fill(box, frame("solve", { title: spotTitle(x), sub: `${prettyAll(x.board)}. ${x.estimate ? "Ranges are the tutor's estimate" : `Within ${pct(x.view.exploit, 1)} of the pot of perfect play`}`, study: x.estimate ? null : await studyGo(x, env) }, rangeBody(x, rangeOf(x, me), { rows })));
    return say;
  };
  const offer = (words) => {
    const old = env.memo()?.done;
    const btn = h("button.btn.small.main.tv-go", { type: "button", onclick: run }, old ? "Solve again" : `Solve this ${street}`);
    const head = h("div.tv-head", h("div.tv-names", h("b.tv-title", old && old.who ? `${old.who} on this ${street}` : `See this ${street} solved`), h("span.tv-sub", words || (old ? "Solved earlier. Solve again for the chart" : street === "turn" ? "Takes up to 20 seconds" : "Takes a few seconds"))));
    const el = h("figure.tv.is-solve", head, h("div.tv-cards", small(board), btn));
    if (old && Array.isArray(old.acts) && Array.isArray(old.mix)) {
      const t = actTable(old.acts, old.pot);
      t.row("All hands", old.mix);
      if (old.hero && mine) t.row(prettyAll(mine), old.hero);
      el.append(t);
    }
    fill(box, el);
  };
  async function run() {
    let halted = false; // a tap before the solver has started has nothing to stop yet
    const bar = h("i", { style: { width: "3%" } });
    const text = h("span.tv-sub", "Starting the solver");
    fill(box, h("figure.tv.is-solve", h("div.tv-head", { role: "status" }, h("div.tv-names", h("b.tv-title", `Solving the ${street}`), text)),
      h("div.tv-cards", small(board), h("button.btn.small.tv-go", { type: "button", onclick: () => ((halted = true), stopSolve()) }, "Stop")), h("div.bar.tv-bar", bar)));
    try {
      const tree = await wait.tree();
      if (halted) throw new Error("stopped");
      const view = await tree.node(wait.steps, (p) => {
        if (halted) stopSolve();
        if (!p.exploit) return;
        // The error falls geometrically, so progress runs along its logarithm.
        bar.style.width = pct(Math.min(1, Math.max(0.03, 1 - Math.log(Math.max(p.exploit, p.target) / p.target) / Math.log(1 / p.target))));
        text.textContent = `${pct(p.exploit, 1)} of the pot from perfect play`;
      });
      if (halted) throw new Error("stopped"); // done in the same moment
      let x = { ...wait, view, pot: view.pot, reach: view.reach };
      // Steps after the card are on the street that has just been solved.
      if (a.then && !wait.estimate) x = await findSpot(ctx, ask).catch(() => x);
      await show(x.view ? x : { ...wait, view, pot: view.pot, reach: view.reach }, true);
    } catch (e) {
      const t = String(e?.message || e);
      if (!/stopped|would need|empty|rare/.test(t)) console.error(e);
      offer(t === "stopped" ? (halted ? "Stopped" : "Stopped. Another solve may have taken over") : plain(e));
    }
  }
  if (!wait) return { el: box, say: await show(s, false) };
  offer();
  return { el: box, say: env.memo()?.done ? env.memo().say : `An offer to solve the ${street} ${prettyAll(board)}, ${spotSub(wait)}; the player has not run it yet.` };
}

export const CARDS = { example, study, solve, drill, lesson, past };

/* ---------- away and back ---------- */

let trip = null;
const state = () => {
  try {
    return history.state || {};
  } catch {
    return {};
  }
};
/**
 * Open a screen from the chat and remember the way back: the browser's back button, or the bar this puts on top of the
 * page while the chat is closed. `reopen` brings the chat back as it was.
 */
export async function leaveFor(screen, opts, reopen) {
  trip?.end();
  const { go } = await import("./app.js");
  const id = Date.now();
  const back = () => {
    if (trip !== me) return;
    me.end();
    reopen?.();
  };
  // The page left behind is marked in the browser's history, so coming back to it is noticed whatever was opened since.
  const pop = () => state().trip === id && setTimeout(back, 60);
  const bar = h("div.tv-back", h("button", { type: "button", onclick: back }, "Back to the tutor"), h("button.tv-x", { type: "button", "aria-label": "Do not go back", onclick: () => me.end() }, "\u00d7"));
  const me = {
    end() {
      removeEventListener("popstate", pop);
      bar.remove();
      if (trip === me) trip = null;
    },
  };
  trip = me;
  try {
    history.replaceState({ ...state(), trip: id }, "");
    // The address alone would not change, and then there would be no step to go back.
    if (location.hash === "#" + screen) history.pushState({ page: null }, "", "#" + screen);
  } catch { /* a sandboxed page may not touch history; the bar still leads back */ }
  addEventListener("popstate", pop);
  document.body.prepend(bar);
  go(screen, opts);
}
/** The chat is open again some other way. */
export const cameBack = () => trip?.end();

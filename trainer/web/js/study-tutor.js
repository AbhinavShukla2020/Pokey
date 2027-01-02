// Claude's fuller explanation of a spot in Study, asked for by itself. When it is asked, what is kept and what it has to pass: no page elements.
//
//   const t = teller(deps); t.look(job, tell); t.look(null)
//     job  {key, make() -> {turns, check(text) -> reasons to throw it away}}; the same key is never paid for twice
//     tell ({state: "asking" | "done" | "none", text}): "none" leaves the app's own words where they are
//
// It costs the player's allowance, so: only after DWELL ms on one spot, one request at a time, given up when the player moves on, none
// while the page is hidden or offline, none while Claude rests after a limit, at most DAILY a day on one device.
import { CLASS, RANKS, className, prettyAll } from "./cards.js";
import { actLabel, isAggro, kindOf, mainOf, SIZES_SAY } from "./model.js";
import { bb, pct } from "./util.js";
import { parseRange } from "./rangepicker.js";
import { isBeginner } from "./beginner.js";
import { taught } from "./beginner-words.js";

export const DWELL = 1500;
export const DAILY = 60;
export const KEEP = 80;
/** Raised whenever the words asked for change: what was written to an older request is dropped. */
export const VERSION = 1;
const BOX = "pokey-study-says";

/* ---------- what is kept on the device ---------- */

/** {get(key), put(key, text), count(), spend()}; a device that keeps nothing still remembers for as long as the page is open. */
export function memory(box = globalThis.localStorage, now = () => Date.now()) {
  let own = { v: VERSION, list: [], day: "", n: 0 };
  const today = () => new Date(now()).toDateString();
  const load = () => {
    try {
      const x = JSON.parse(box.getItem(BOX));
      if (x?.v === VERSION && Array.isArray(x.list)) own = { ...x, list: x.list.filter((y) => Array.isArray(y) && typeof y[0] === "string" && typeof y[1] === "string") };
    } catch { /* what this page knows is all there is */ }
    if (own.day !== today()) (own.day = today()), (own.n = 0);
    return own;
  };
  const save = () => { try { box.setItem(BOX, JSON.stringify(own)); } catch { /* full or blocked */ } };
  return {
    get: (k) => load().list.find((x) => x[0] === k)?.[1],
    put(k, text) { const o = load(); o.list = [[k, text], ...o.list.filter((x) => x[0] !== k)].slice(0, KEEP); save(); },
    count: () => load().n,
    spend() { load().n++; save(); },
  };
}

/* ---------- when it is asked ---------- */

/**
 * deps: {ask(turns, {signal}) -> {text, truncated}, ready() -> bool, full() -> bool (the setting), resting() -> bool, noted(error|undefined),
 * awake() -> bool (seen and online), memory, wait(f, ms), clear(id)}
 */
export function teller(deps) {
  const { ask, ready, full, resting, noted, awake, memory: kept, wait = (f, ms) => setTimeout(f, ms), clear = (id) => clearTimeout(id) } = deps;
  let now = null; // {job, tell, timer, stop, done}
  let running = Promise.resolve(); // the request before this one, until it has let go
  const drop = () => {
    if (!now) return;
    clear(now.timer);
    now.stop?.abort();
    now = null;
  };
  const start = (me) => {
    clear(me.timer);
    me.timer = null;
    if (!me.done && !me.stop && full()) me.timer = wait(() => go(me), DWELL);
  };
  async function go(me) {
    const mine = () => now === me;
    const say = (x) => ((me.last = x.kept || x.state !== "done" ? x : { ...x, kept: true }), me.tell(x));
    const none = () => ((me.done = true), say({ state: "none" }));
    me.timer = null;
    if (!mine() || me.stop) return;
    if (!full() || !awake()) return; // wake() starts again
    if (resting() || kept.count() >= DAILY) return none();
    const stop = (me.stop = new AbortController());
    const before = running;
    let free;
    running = new Promise((r) => (free = r));
    try {
      await before;
      if (!mine() || !(await ready())) return mine() && none();
      const { turns, check } = await me.job.make();
      if (!mine()) return;
      if (!awake()) return void (me.stop = null);
      kept.spend();
      say({ state: "asking" });
      const r = await ask(turns, { signal: stop.signal });
      noted();
      const text = tidy(r.text);
      const bad = r.truncated || !text || check(text).length > 0;
      kept.put(me.job.key, bad ? "" : text); // one that did not pass is not paid for again either
      if (!mine()) return;
      me.done = true;
      say(bad ? { state: "none" } : { state: "done", text });
    } catch (e) {
      if (e?.code !== "cancelled" && !stop.signal.aborted) noted(e);
      if (mine()) none();
    } finally {
      free();
    }
  }
  return {
    look(job, tell) {
      if (job && now?.job.key === job.key) {
        now.tell = tell; // drawn anew
        if (now.last) tell(now.last);
        return void (now.timer || start(now));
      }
      drop();
      if (!job) return;
      const old = full() ? kept.get(job.key) : undefined;
      const me = (now = { job, tell, done: old !== undefined, last: old ? { state: "done", text: old, kept: true } : null });
      if (old) return tell(me.last);
      if (old === undefined) start(me);
    },
    /** Whether a new spot may be asked about at all just now: only then is room held for the answer. */
    may: () => full() && !resting() && kept.count() < DAILY,
    /** The page is seen again, the connection is back or the setting changed. */
    wake() { if (now && !now.timer) start(now); },
    stop: drop,
  };
}

/* ---------- which spot ---------- */

const hash = (s) => {
  let x = 5381;
  for (let i = 0; i < s.length; i++) x = ((x * 33) ^ s.charCodeAt(i)) >>> 0;
  return x.toString(36);
};
/** Tells one solution's answer at a place from another's: a new solve or new charts give new figures, and with them a new key. */
export function keyOf(at, k, c, x, stakes = "") {
  const v = at.v || at.multi;
  const r = (l, n = 2) => Array.from(l, (y) => (typeof y === "number" ? y.toFixed(n) : "")).join();
  const what = v
    ? [v.board.join("."), at.names?.join() || v.from?.id || "", at.title || "", r(v.stacks), r(v.bets), v.pot.toFixed(2), v.acts.map((a) => a.t + (a.to ?? "")).join(), r(v.mix, v.source === "live" ? 1 : 2), at.steps?.join(".") || v.key || "", at.tree?.lock ? "set" : at.tree?.lean ? "lean" : ""]
    : [at.line.join(" "), at.stack, at.players, at.pf.acts.map((a) => a.t + (a.to ?? "")).join(), hash(at.pf.grid.map((q) => (q ? r(q) : "")).join("|"))];
  return `${VERSION}|${hash(what.join("/"))}|${k ?? "all"}|${c ?? ""}|${x.d ? hash(r(x.d.freq, v?.source === "live" ? 1 : 2)) : ""}|${stakes}${isBeginner() ? "|new" : ""}`;
}

/* ---------- what is asked ---------- */

const RULES = `You explain poker spots inside Pokey, a no-limit hold'em trainer built on a solver. The player is looking at a solved spot in Study. They have made no play, so judge nobody.

Write one paragraph of 45 to 65 words that says WHY the solver plays it this way.
- The main reason in the first sentence. Then make it make sense, as a good coach would at the table: what the other player's hands look like after what they did, what these hands want (to be paid by worse ones, to see a cheap showdown, to make better hands fold, to be let go), and what comes later.
- Intuition, not figures: at most one number, and only if it carries the point. Turn the rest into words the figures bear out (most, about half, few, hardly ever). Amounts in big blinds, as "5 bb".
- Every claim needs a line in the facts behind it, words like "most" or "stronger" too. Never invent a frequency, a hand or a read, and name only hands and cards that the facts name. Trust the facts over general poker wisdom. If they show no reason, say that the numbers do not show why.
- Where the facts say that there is no grade for this kind of decision: say early that it is not settled, say "our solution" and never that a play is right, and build the paragraph on what holds with other starting hands too (the price, who can have the strongest hands, what the cards held block).
- When the solver mixes or it is close, say so first. An honest "it hardly matters" beats a made-up reason.
- Do not tell the player what the solver does in shares: the app shows that beside your words. Say nothing about low stakes or typical opponents: the app has a part of its own for that.
- "You" is the player to act. Plain words, brutally honest, no padding. No heading, no list, no bold, no em dash, no emoji, no question at the end.`;

const tidy = (t) => String(t || "").replace(/\s*\u2014\s*/g, ", ").replace(/\*\*|^#+ .*$/gm, "").replace(/\n+\s*follow[\s-]?ups?:[^]*$/i, "").replace(/\s+/g, " ").trim();

/** The facts about a pot with several players, for a whole range. */
export async function crowdSays(v) {
  const { byKind, kindNames, exactness, history } = await import("./multiway-lib.js");
  const { MARK_SAY, MARKED_PLAYS } = await import("./how-exact.js");
  const say = (mix) => v.acts.map((a, i) => `${actLabel(a, { pot: v.pot })} ${pct(mix[i])}`).join(", ");
  const by = byKind(v);
  const names = v.from.names;
  return [
    `No-limit hold'em cash, ${v.from.title}. Still in: ${v.live.map((q) => `${names[q]} (equity ${pct(v.eq[q])}, ${bb(v.stacks[q])} bb behind)`).join(", ")}. An equal share would be ${pct(1 / v.live.length)}.`,
    `Board ${prettyAll(v.board)}. Action so far: ${history(v.from, v.k, v.path).join("; ")}.`,
    `${v.name} to act. Pot ${bb(v.pot)} bb, ${bb(v.toCall)} bb to call. ${v.behind.length ? `Still to act after that: ${v.behind.map((q) => names[q]).join(", ")}.` : "Nobody acts after that on this street."}`,
    `Solver, whole range: ${say(v.mix)}.`,
    ...kindNames(v.street).filter(([k]) => by[k]).map(([k, t]) => `${t}: ${pct(by[k].share)} of the range; ${say(by[k].mix)}${by[k].eq === null ? "" : `, equity ${pct(by[k].eq)}`}.`),
    exactness(v), ...(v.marked ? [`${MARK_SAY.replace("this play", "a marked play")} ${MARKED_PLAYS} Say what the range does, never that a play is right.`] : []),
  ];
}
/**
 * The request for one spot. `topic()` gives the facts Study has for a chat (study-walk.js, study-preflop.js), {facts, ...}.
 * x: what the app says itself (study-say.js).
 */
export async function requestFor(at, x, topic) {
  const facts = topic ? [...(await topic()).facts] : at.multi && !x.d ? await crowdSays(at.multi) : [];
  if (at.v?.close) facts.push(SIZES_SAY);
  if (x.d) {
    if (!topic) facts.push(...(await import("./tutor-facts.js")).decisionFacts(x.d));
    const { reasons } = await import("./tutor-why.js");
    facts.push(...(await Promise.resolve(reasons(x.d)).catch(() => null))?.lines || []);
  }
  const { doubts, manners, strayCards, strayTexture, atOdds } = await import("./tutor-check.js");
  const about = x.d ? `${x.name}, which mostly ${{ fold: "folds", check: "checks", call: "calls", raise: isAggro(x.d.acts[mainOf(x.d)]) && x.d.acts[mainOf(x.d)].t === "b" ? "bets" : "raises" }[kindOf(x.d.acts[mainOf(x.d)])]}` : "the whole range of the player to act";
  const own = [x.text, x.change && `What would change it: ${x.change}`].filter(Boolean).join(" ");
  const given = [...new Set(facts), own];
  const turns = [{ role: "user", content: `${taught(RULES)}\n\nFacts, all from the solution:\n${[...new Set(facts)].map((f) => `- ${f}`).join("\n")}\n\nWhat the app says already, in short: "${own}"\nYour paragraph takes its place, so it has to stand alone, agree with it and go further.\n\nExplain ${about}.` }];
  const cards = x.d ? x.d.hero.cards : null;
  const board = at.v?.board || at.multi?.board || [];
  const check = (text) => {
    const { loose, misread } = doubts(text, { given, hole: x.d && board.length ? cards : undefined, board: board.length ? board : undefined });
    return [
      ...(loose || []).map((y) => `figure: ${y}`), ...invented(text, given.join(" ")).map((y) => `share: ${y}`), misread && `hand: ${misread}`,
      ...strayCards(text, [...(board.length && cards ? cards : []), ...board], given.join(" ")).map((y) => `card: ${y}`),
      ...(board.length ? strayTexture(text, board).map((y) => `board: ${y}`) : []),
      ...manners(text, { most: 100 }), x.d && atOdds(text, x.d, mainOf(x.d)) && "against the solver",
      ...strangers(text, given.join(" ")).map((y) => `hand not given: ${y}`), x.d && against(text, x.d) && "another play",
    ].filter(Boolean);
  };
  return { turns, check };
}
/** Shares that no fact gives, not even as what is left of 100%. Stricter than doubts(), which lets sums through: this text is asked to do without. */
export function invented(text, given) {
  const all = [...given.matchAll(/(\d+(?:\.\d+)?)\s?%/g)].map((m) => +m[1]);
  return [...text.matchAll(/(\d+(?:\.\d+)?)\s?%/g)].filter((m) => !all.some((x) => Math.abs(x - m[1]) <= 1 || Math.abs(100 - x - m[1]) <= 1)).map((m) => m[0]);
}
const HAND = new RegExp(`\\b[${RANKS}]{2}[so]?\\b`, "g");
/** Hands named in an answer that no fact names. Ranges in the facts ("QQ+", "A2s-A5s") name every hand in them. */
export function strangers(text, given) {
  const known = new Set(given.match(new RegExp(`[${RANKS}]{2}[so]?`, "g")) || []);
  for (const [t] of given.matchAll(new RegExp(`\\b[${RANKS}]{2}[so]?(?:\\+|-[${RANKS}]{2}[so]?)`, "g"))) parseRange(t).range?.forEach((w, c) => w > 0 && known.add(className(CLASS[c])));
  const plain = (x) => x.slice(0, 2);
  const all = new Set([...known].map(plain));
  return [...new Set(text.match(HAND) || [])].filter((x) => !(x.length === 3 ? known.has(x) || all.has(plain(x)) : all.has(x)) && !/^\d+$/.test(x));
}
/** Whether an answer recommends in so many words a play that the solver never makes with the hand. */
export function against(text, d) {
  const WORD = { fold: "fold", check: "check", call: "call", raise: "(?:bet|raise)" };
  const by = {};
  d.acts.forEach((a, i) => (by[kindOf(a)] = (by[kindOf(a)] || 0) + d.freq[i]));
  return Object.keys(WORD).some((k) => (by[k] || 0) < 0.05 && new RegExp(`\\b(?:the right play is|the best play is|you should|so|just|simply) (?:to |a )?${WORD[k]}\\b(?! (?:out|back))`, "i").test(text.replace(/[^.!?]*\b(?:not|never|if|would|when|hands?|they|worse|better)\b[^.!?]*[.!?]/gi, "")));
}

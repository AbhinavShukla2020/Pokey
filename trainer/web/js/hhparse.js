// Reads PokerStars and GGPoker hand histories and turns them into plain, anonymous hands.
// No page and no storage here. Players become seats (BTN, BB, ...) while reading; their screen
// names never leave this file.
//
// A hand: {site, id, when, sb, bb, cur, n, hero, cards, stacks, posts, acts, board, shown, net, notes}
//   stacks  at the start, in bb, by seat (seats as in model.js)
//   posts   [{p, x, dead}]  blinds and other forced money, in bb
//   acts    [{s, p, t, to, allin}]  street, seat, action, total put in on that street
//   notes   what keeps the solver from judging it: "ante", "straddle", "post", "no small blind"
import { parse as cards, combo, COMBOS, CLASS, read, rank, suit } from "./cards.js";
import { SEATS, actSay, preflopDecision, grade, isAggro, price } from "./model.js";
import { weigh } from "./preflop-why.js";
import { UNFIT, openingChart, unfit } from "./seats.js";

const START = /^\W*(?:PokerStars\b.*Hand #|(?:GG)?Poker Hand #)/;
const MONEY = "[^\\d\\s(]{0,3}\\s?([\\d.,]*\\d)";
const num = (s) => parseFloat(/^\d+,\d{1,2}$/.test(s) ? s.replace(",", ".") : s.replace(/,/g, ""));
const r2 = (x) => Math.round(x * 100) / 100;

/** Read any amount of text, from tables of up to `most` players. Returns {hands, skipped: [{why, id}]}. Never throws. */
export function readHands(text, most = 6) {
  const blocks = [];
  for (const raw of String(text).replace(/^\uFEFF/, "").split(/\r\n|\r|\n/)) {
    const line = raw.replace(/[\u00A0\u202F]/g, " ").trimEnd();
    if (START.test(line)) blocks.push([]);
    if (blocks.length) blocks[blocks.length - 1].push(line);
  }
  const hands = [];
  const skipped = [];
  const seen = new Set();
  for (const b of blocks) {
    const id = (b[0].match(/Hand #([A-Za-z0-9-]+)/) || [])[1] || "";
    if (id && seen.has(id)) continue;
    seen.add(id);
    try {
      hands.push(readHand(b, most));
    } catch (e) {
      skipped.push({ id, why: e.plain ? e.message : "The text is damaged or incomplete" });
    }
  }
  return { hands, skipped };
}

const stop = (why) => {
  throw Object.assign(new Error(why), { plain: true });
};

function readHand(lines, most) {
  const top = lines[0];
  if (!/Hold'?em/i.test(top) || !/No Limit/i.test(top)) stop("Not no-limit hold'em");
  const stakes = top.match(new RegExp(`\\(\\s*${MONEY}\\s*/\\s*${MONEY}`));
  if (!stakes) stop("The blinds are missing");
  const sb = num(stakes[1]);
  const big = num(stakes[2]);
  if (!(big > 0)) stop("The blinds are missing");
  const cur = (top.match(/\(\s*([$\u20AC\u00A3])/) || [])[1] || "";
  const date = top.match(/(\d{4})\/(\d\d)\/(\d\d)\s+(\d{1,2}):(\d\d)/);
  const bbs = (s) => num(s) / big;

  // Who sits where.
  let button = 0;
  const players = new Map(); // seat number -> {name, stack}
  let at = 1;
  for (; at < lines.length && !/^\*\*\* /.test(lines[at]); at++) {
    const l = lines[at];
    const btn = l.match(/Seat #(\d+) is the button/);
    if (btn) button = +btn[1];
    const s = l.match(new RegExp(`^Seat (\\d+): (.+) \\(${MONEY} in chips[^)]*\\)(.*)$`));
    if (s && !/sitting out/i.test(s[4])) players.set(+s[1], { name: s[2], stack: bbs(s[3]) });
  }
  if (players.size < 2) stop("The list of players is missing");
  if (!button) stop("The button is missing");
  const byName = [...players.entries()].sort((a, b) => b[1].name.length - a[1].name.length);
  const who = (l) => byName.find(([, p]) => l.startsWith(p.name + ": "));
  const named = (n) => byName.find(([, p]) => p.name === n)?.[0];

  const posts = [];
  const acts = [];
  const notes = new Set();
  const shown = new Map();
  const won = new Map();
  const back = new Map();
  const cashed = new Map();
  const give = (m, k, x) => m.set(k, (m.get(k) || 0) + x);
  let street = 0;
  let board = [];
  let hero = null;
  let mine = null;
  let smallSeat = null;
  let bigSeat = null;
  let ended = false;
  for (const l of lines.slice(1)) {
    if (/^Seat \d+: /.test(l)) {
      const s = l.match(/^Seat (\d+): .*(?:showed|mucked) \[([^\]]+)\]/);
      const c = s && cards(s[2]);
      if (c?.length === 2 && players.has(+s[1])) shown.set(+s[1], c);
      continue;
    }
    const head = l.match(/^\*\*\* (?:(FIRST|SECOND|THIRD) )?(HOLE CARDS|FLOP|TURN|RIVER|SHOW ?DOWN|SUMMARY)/);
    if (head) {
      const k = ["HOLE CARDS", "FLOP", "TURN", "RIVER"].indexOf(head[2]);
      if (k > 0 && (!head[1] || head[1] === "FIRST")) {
        street = k;
        const all = cards([...l.matchAll(/\[([^\]]+)\]/g)].map((m) => m[1]).join(" "));
        if (!all || all.length !== k + 2) stop("A board card could not be read");
        board = all;
      } else if (k < 0) ended = true;
      if (head[1] && head[1] !== "FIRST") notes.add("run twice");
      continue;
    }
    const dealt = l.match(/^Dealt to (.+?) \[([^\]]+)\]/);
    if (dealt) {
      const c = cards(dealt[2]);
      if (c?.length !== 2) stop("Your cards could not be read");
      hero = named(dealt[1]);
      mine = c;
      continue;
    }
    const extra = l.match(new RegExp(`^Uncalled bet \\(${MONEY}\\) returned to (.+)$`));
    if (extra) {
      const s = named(extra[2].trim());
      if (s) give(back, s, bbs(extra[1]));
      continue;
    }
    const got = l.match(new RegExp(`^(.+?) (collected|cashed out the hand for) ${MONEY}`));
    if (got && named(got[1]) !== undefined) {
      give(got[2] === "collected" ? won : cashed, named(got[1]), bbs(got[3]));
      continue;
    }
    const p = who(l);
    if (!p) continue;
    const [seat, pl] = p;
    const say = l.slice(pl.name.length + 2);
    const allin = /all-?in/i.test(say) || undefined;
    let m;
    if ((m = say.match(new RegExp(`^posts (.+?) ${MONEY}`)))) {
      const x = bbs(m[2]);
      if (/ante/i.test(m[1])) notes.add("ante"), posts.push({ seat, x, dead: true });
      else if (/straddle/i.test(m[1])) notes.add("straddle"), posts.push({ seat, x });
      else if (/small (&|and) big/i.test(m[1])) notes.add("post"), posts.push({ seat, x: Math.min(1, x) }), posts.push({ seat, x: Math.max(0, x - 1), dead: true });
      else if (/^(the )?small blind/i.test(m[1]) && smallSeat === null) (smallSeat = seat), posts.push({ seat, x });
      else if (/^(the )?big blind/i.test(m[1]) && bigSeat === null) (bigSeat = seat), posts.push({ seat, x });
      else notes.add("post"), posts.push({ seat, x, dead: /small|dead/i.test(m[1]) || undefined });
    } else if (/^folds/.test(say)) acts.push({ s: street, seat, t: "f" });
    else if (/^checks/.test(say)) acts.push({ s: street, seat, t: "x" });
    else if ((m = say.match(new RegExp(`^calls ${MONEY}`)))) acts.push({ s: street, seat, t: "c", add: bbs(m[1]), allin });
    else if ((m = say.match(new RegExp(`^raises ${MONEY} to ${MONEY}`)))) acts.push({ s: street, seat, t: "r", to: bbs(m[2]), allin });
    else if ((m = say.match(new RegExp(`^bets ${MONEY}`)))) acts.push({ s: street, seat, t: "b", to: bbs(m[1]), allin });
    else if (/^(raises|bets|calls)\b/.test(say)) stop("A bet has no amount");
    else if ((m = say.match(/^shows \[([^\]]+)\]/))) {
      const c = cards(m[1]);
      if (c?.length === 2) shown.set(seat, c);
    }
  }
  if (hero === null || hero === undefined || !mine) stop("Your cards are not in the text");
  if (bigSeat === null) stop("Nobody posted the big blind");
  if (!acts.length && !ended) stop("The text is damaged or incomplete");

  // Seated players who were not dealt in neither post nor act.
  const active = new Set([...posts.map((p) => p.seat), ...acts.map((a) => a.seat), hero]);
  const ring = [...players.keys()].filter((s) => active.has(s)).sort((a, b) => a - b);
  const n = ring.length;
  if (n < 2) stop("The text is damaged or incomplete");
  if (n > most) stop(`${most + 1} or more players, and the solver knows tables of 2 to ${most}`);
  if (smallSeat === null) notes.add("no small blind");
  if (!ring.includes(button) && n > 2) notes.add("dead button");
  // Seats clockwise from the blinds: small blind first, or the big blind when heads-up.
  const from = ring.indexOf(bigSeat);
  const lead = n === 2 ? from : (from - (smallSeat === null ? 0 : 1) + n) % n;
  const turn = ring.map((_, i) => ring[(lead + i) % n]);
  if (smallSeat === null && n > 2) stop("Nobody posted the small blind, a spot the solver has not trained");
  if (n > 2 && turn[0] !== smallSeat) stop("The blinds are in an odd place");
  const seat = (s) => turn.indexOf(s);

  // Turn "adds" into street totals and check that the money works out.
  const stack = turn.map((s) => players.get(s).stack);
  const left = [...stack];
  const paid = Array(n).fill(0);
  let bet = Array(n).fill(0);
  const pay = (p, x) => {
    if (x < -0.011 || x > left[p] + 0.011) stop("The bets do not add up");
    left[p] -= x;
    paid[p] += x;
  };
  for (const p of posts) {
    pay(seat(p.seat), p.x);
    if (!p.dead) bet[seat(p.seat)] += p.x;
  }
  let s = 0;
  const out = [];
  const folded = new Set();
  for (const a of acts) {
    const p = seat(a.seat);
    if (folded.has(p)) stop("The actions do not add up");
    while (s < a.s) s++, (bet = Array(n).fill(0));
    let to;
    if (a.t === "f") folded.add(p);
    else if (a.t !== "x") {
      to = a.t === "c" ? bet[p] + a.add : a.to;
      if (isAggro(a) && to <= Math.max(...bet) + 1e-6) stop("The bets do not add up");
      pay(p, to - bet[p]);
      bet[p] = to;
    }
    out.push({ s: a.s, p, t: a.t, ...(to === undefined ? {} : { to: r2(to) }), ...(a.allin || (to !== undefined && left[p] < 0.005) ? { allin: true } : {}) });
  }
  const h = seat(hero);
  return {
    site: /PokerStars/.test(top) ? "PokerStars" : "GGPoker",
    id: (top.match(/Hand #([A-Za-z0-9-]+)/) || [])[1] || "",
    when: date ? new Date(+date[1], date[2] - 1, +date[3], +date[4], +date[5]).getTime() : null,
    sb, bb: big, cur, n, hero: h, cards: mine, stacks: stack.map(r2),
    posts: posts.map((p) => ({ p: seat(p.seat), x: r2(p.x), ...(p.dead ? { dead: true } : {}) })),
    acts: out, board, shown: Object.fromEntries([...shown].filter(([k]) => active.has(k) && k !== hero).map(([k, c]) => [seat(k), c])),
    net: r2((cashed.get(hero) ?? won.get(hero) ?? 0) + (back.get(hero) || 0) - paid[h]), notes: [...notes],
  };
}

/** The last picture of a hand: what nobody called is back with whoever bet it. */
export function uncalled(hand, s) {
  const put = s.seats.map((q, i) => hand.stacks[i] - q.stack);
  const top = put.indexOf(Math.max(...put));
  const back = put[top] - Math.max(...put.filter((_, i) => i !== top));
  if (!(back > 0.005)) return s;
  return { ...s, pot: r2(s.pot - back), seats: s.seats.map((q, i) => (i === top ? { ...q, stack: r2(q.stack + back), bet: r2(Math.max(0, q.bet - back)) } : q)) };
}

/** The table before each action and after the last one: what the replayer shows. */
export function states(hand) {
  const n = hand.n;
  const names = SEATS[n];
  const stack = [...hand.stacks];
  let bet = Array(n).fill(0);
  const folded = Array(n).fill(false);
  const history = [];
  let pot = 0;
  let s = 0;
  for (const p of hand.posts) {
    stack[p.p] -= p.x;
    pot += p.x;
    if (!p.dead) bet[p.p] += p.x;
  }
  const out = [];
  const snap = (next) => {
    const cur = Math.max(...bet);
    const p = next === undefined ? hand.hero : hand.acts[next].p;
    out.push({
      act: next, street: s, board: s ? hand.board.slice(0, s + 2) : [], pot: r2(pot), toCall: r2(Math.max(0, Math.min(cur - bet[p], stack[p]))),
      seats: stack.map((x, i) => ({ name: names[i], stack: Math.max(0, r2(x)), bet: r2(bet[i]), folded: folded[i], button: i === n - 1, hero: i === hand.hero })),
      hero: { seat: hand.hero, cards: hand.cards }, history: [...history],
    });
  };
  const street = (to) => {
    while (s < to) {
      s++;
      bet = Array(n).fill(0);
      history.push({ street: s });
    }
  };
  hand.acts.forEach((a, i) => {
    street(a.s);
    snap(i);
    if (a.t === "f") folded[a.p] = true;
    else if (a.t !== "x") {
      const add = a.to - bet[a.p];
      stack[a.p] -= add;
      pot += add;
      bet[a.p] = a.to;
    }
    history.push({ p: a.p, text: actSay(names[a.p], a.t === "c" ? { t: "c", allin: a.allin } : a) });
  });
  street(Math.max(s, hand.board.length ? hand.board.length - 2 : 0));
  snap();
  return out;
}

/** Why the solver cannot judge the preflop play, or null when it can. */
export function unsuited(hand) {
  if (hand.notes.includes("ante")) return "This hand has an ante. The solver was trained without one.";
  if (hand.notes.includes("straddle")) return "This hand has a straddle, which the solver was not trained on.";
  if (hand.notes.includes("post")) return "Someone posted an extra blind, which changes the price for everyone.";
  if (hand.stacks.some((x) => x < 1)) return "Someone started with less than one big blind.";
  return null;
}

/** The preflop line up to action i (or all of it) in the engine's notation. */
export const lineTo = (hand, i = Infinity) =>
  hand.acts.filter((a, k) => a.s === 0 && k < i).map((a) => (a.t !== "r" ? a.t : a.allin ? "a" : "r" + a.to));

/** Closest option to what was really done; raises are compared by ratio. */
export function nearest(acts, a) {
  if (!isAggro(a)) return acts.findIndex((x) => x.t === a.t || (a.t === "c" && x.t === "x") || (a.t === "x" && x.t === "c" && !acts.some((y) => y.t === "f")));
  let best = -1;
  acts.forEach((x, i) => {
    if (!isAggro(x)) return;
    const d = a.allin && x.allin ? -1 : Math.abs(Math.log(x.to / a.to));
    if (best < 0 || d < best.d) best = { i, d };
  });
  return best < 0 ? -1 : best.i;
}

/**
 * Judge the player's preflop action number i. `preflop` is engine.preflop.
 * Returns {decision, chosen, grade, size?} or {why} when the solver has no answer.
 */
export async function judgePreflop(hand, i, preflop) {
  const no = unsuited(hand);
  if (no) return { why: no };
  const a = hand.acts[i];
  const line = lineTo(hand, i);
  if (await unfit(line, hand.stacks.length, hand.hero, preflop)) return { why: UNFIT };
  let pf;
  try {
    // An open to 4 or 5 bb has a chart of its own.
    pf = await openingChart(line, { stacks: hand.stacks }, a.to, preflop);
  } catch {
    return { why: "The solver could not follow this line." };
  }
  if (pf.error || pf.over || pf.seat !== hand.hero) return { why: "The solver could not follow this line." };
  const d = preflopDecision(pf, line, hand.cards, { title: spotName(hand, i), drill: "review" });
  if (!d.freq || !pf.known) {
    const last = hand.acts.slice(0, i).filter((x) => x.t === "r").pop();
    const jam = last?.allin && pf.toCall > 0;
    return {
      decision: d, why: jam ? "The solver was not trained on an all-in this large at this point." : "This line is too rare for the solver to have learned it.",
      // What the hand needed to win when it closes the action, which is still exact.
      need: jam && pf.acts.length === 2 && pf.seats.every((s, q) => q === pf.seat || s.folded || s.allin || s.bet >= last.to - 0.011) ? price(d).need : null,
    };
  }
  let k = nearest(d.acts, a);
  if (k < 0 && a.t === "c") {
    // Calling is not in the solver's menu when nobody has entered the pot yet.
    k = 1;
    d.acts = [d.acts[0], { t: "c", to: 1 }, ...d.acts.slice(1)];
    d.freq = [d.freq[0], 0, ...d.freq.slice(1)];
    d.ev = null; // the solver has no value for a limp it never makes
    d.openLimp = true;
  }
  if (k < 0) return { why: "The solver has no action like the one you took here." };
  if (isAggro(a) && Math.abs(a.to - d.acts[k].to) > 0.1) d.opened = a.to; // the size that was really made
  await weigh(d, { stacks: hand.stacks });
  const off = isAggro(a) && !d.acts[k].allin && a.to / d.acts[k].to;
  return { decision: d, chosen: k, grade: grade(d, k), size: off && (off > 1.25 || off < 0.8) ? { yours: a.to, solver: d.acts[k].to } : null };
}

/** judgePreflop() with the doubt about raise sizes the solver does not know. `ask` is sizeDoubt of engine.js. */
export async function judgeFairly(hand, i, preflop, ask) {
  const x = await judgePreflop(hand, i, preflop);
  const doubt = await ask(lineTo(hand, i), { stacks: hand.stacks }, preflop).catch(() => null);
  if (!doubt) return x;
  if (x.grade) x.grade = grade(Object.assign(x.decision, { doubt: doubt.text, lean: doubt.lean }), x.chosen);
  return { ...x, doubt: doubt.text };
}

/** "BTN facing a raise from CO" */
export function spotName(hand, i) {
  const names = SEATS[hand.n];
  const before = hand.acts.slice(0, i).filter((a) => a.s === 0);
  const raises = before.filter((a) => a.t === "r");
  const me = names[hand.hero];
  const last = raises.length && names[raises[raises.length - 1].p];
  if (!raises.length) return before.some((a) => a.t === "c") ? `${me} after a limp` : me === "BB" ? "BB unopened" : `${me}, first to enter`;
  return `${me} facing ${["a raise", "a 3-bet", "a 4-bet", "a 5-bet"][Math.min(raises.length, 4) - 1]} from ${last}`;
}

/**
 * The hand after the flop when two players see it: {oop, ip, me, pot, stacks, flops, turns, ...}
 * or {why}. `start(street)` gives pot and stacks when that street begins.
 */
export function headsUp(hand) {
  if (hand.board.length < 3) return { why: "The hand ended before the flop." };
  const out = new Set(hand.acts.filter((a) => a.s === 0 && a.t === "f").map((a) => a.p));
  const live = Array.from({ length: hand.n }, (_, p) => p).filter((p) => !out.has(p));
  if (!live.includes(hand.hero)) return { why: "You had folded before the flop." };
  if (live.length !== 2) return { why: `${live.length} players saw the flop. The solver trees are for two.` };
  const st = states(hand);
  const [oop, ip] = live;
  const start = (street) => {
    const x = st.find((v) => v.street === street) || st[st.length - 1];
    const bets = x.seats.reduce((t, v) => t + v.bet, 0);
    return x.street !== street || bets > 0.001 ? null : { pot: x.pot, stacks: [x.seats[oop].stack, x.seats[ip].stack] };
  };
  return { oop, ip, me: hand.hero === ip ? 1 : 0, start };
}

/** 169 class weights to the 1326 combos the solver uses, without the cards on the board. */
export const spread = (reach, board) => {
  const dead = new Set(board);
  return Float32Array.from(COMBOS, ([a, b], c) => (dead.has(a) || dead.has(b) ? 0 : reach[CLASS[c]]));
};

/** The shape of a preflop line without its sizes, seen from the first seat of six. At a bigger table seats that fold before that one do not count. */
export const shape = (line, n = 6) => (n > 6 ? (line[0] === "f" ? shape(line.slice(1), n - 1) : `${n}:${shape(line)}`) : [...Array(Math.max(0, 6 - n)).fill("f"), ...line.map((x) => (x[0] === "a" ? "r" : x[0]))].join(""));

/** How alike two flops are for strategy; 0 is the same flop up to suits. */
export function flopDistance(a, b) {
  const ranks = (x) => x.slice(0, 3).map(rank).sort((p, q) => q - p);
  const suits = (x) => new Set(x.slice(0, 3).map(suit)).size;
  const [p, q] = [ranks(a), ranks(b)];
  const paired = (r) => r[0] === r[1] || r[1] === r[2];
  const span = (r) => r[0] - r[2];
  return Math.abs(p[0] - q[0]) * 1.5 + Math.abs(p[1] - q[1]) * 0.8 + Math.abs(p[2] - q[2]) * 0.5 + Math.abs(suits(a) - suits(b)) * 3 +
    (paired(p) !== paired(q) ? 6 : 0) + Math.abs(Math.min(span(p), 6) - Math.min(span(q), 6)) * 0.4 + ((p[0] === 12) !== (q[0] === 12) ? 2 : 0);
}
export { combo, read };

const shareOf = (s, a) => Math.round(Math.max(0.1, Math.min(3, a.t === "b" ? a.to / s.pot : (a.to - Math.max(...s.seats.map((x) => x.bet))) / (s.pot + s.toCall))) * 100) / 100;
/**
 * The same for a flop, or null where nobody bet: a bet of half the pot asks for 25%, and the nearest usual size, 75%, for 30%.
 * A phone has room for two sizes, so the usual one that is least like the real one stays beside it. The usual ones are those the
 * engine takes by itself (flop_sizes in engine/src/lib.rs).
 */
export function flopSizesOf(hand, st) {
  const mine = (t) => st.filter((s) => { const a = hand.acts[s.act]; return a && a.s === 1 && a.t === t && !a.allin; }).slice(0, 1).map((s) => shareOf(s, hand.acts[s.act]));
  const [bet, raise] = [mine("b"), mine("r")];
  if (!bet.length && !raise.length) return null;
  const s = st.find((x) => x.street === 1);
  const deep = Math.min(...s.seats.filter((x) => !x.folded).map((x) => x.stack)) / s.pot;
  const usual = deep > 2 ? [0.33, 0.75] : [0.25, 0.5];
  const far = (x) => Math.abs(Math.log(x / bet[0]));
  return { flopBet: bet.length ? [bet[0], usual.sort((x, y) => far(y) - far(x))[0]].sort((x, y) => x - y) : usual, flopRaise: raise.length ? raise : deep > 6 ? [0.75] : deep > 2 ? [0.6] : [] };
}
/** Real bet sizes as shares of the pot, so the solver's tree contains the bets that were made. */
export function sizesOf(hand, st, from) {
  const out = { turnBet: [], riverBet: [], turnRaise: [], riverRaise: [] };
  const key = { 2: "turn", 3: "river" };
  st.forEach((s) => {
    const a = hand.acts[s.act];
    if (!a || a.s < from || !isAggro(a) || a.allin) return;
    const f = a.t === "b" ? a.to / s.pot : (a.to - Math.max(...s.seats.map((x) => x.bet))) / (s.pot + s.toCall);
    out[key[a.s] + (a.t === "b" ? "Bet" : "Raise")].push(Math.round(Math.max(0.1, Math.min(3, f)) * 100) / 100);
  });
  const mix = (real, usual) => [...real.slice(0, 2), ...usual.filter((u) => real.every((r) => Math.abs(Math.log(r / u)) > 0.3))].sort((a, b) => a - b).filter((x, i, l) => l.indexOf(x) === i).slice(0, 3);
  return { turnBet: mix(out.turnBet, [0.5, 1]), riverBet: mix(out.riverBet, from === 3 ? [0.33, 0.75, 1.3] : [0.5, 1.3]), turnRaise: mix(out.turnRaise, [0.75]).slice(0, 1), riverRaise: mix(out.riverRaise, [0.75]).slice(0, 1) };
}

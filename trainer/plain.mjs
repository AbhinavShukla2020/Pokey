// Writes the data of the app as JSON that anybody can read, for a host that hands out no files of raw bytes (trainer/pack.mjs calls this).
// Every file says in "about" what is in it, and has one record a line. The app turns them back into the very bytes they were made from:
// js/worker.js the charts, js/stored.js flops and pots. pack.mjs checks that before anything is written.

import { COMBOS, parse } from "./web/js/cards.js";
import { Near, Rows, leads, order, runs, turnsOf, twins } from "./web/js/rows.js";

const HANDS = 169;
const RANKS = "23456789TJQKA";
/** The hands of a chart in the order of the files: pairs, offsuit, suited. That packs a little better than the order of preflop.bin. */
const ORDER = (() => {
  const [pairs, off, suited] = [[], [], []];
  for (let hi = 0; hi < 13; hi++) {
    pairs.push([RANKS[hi] + RANKS[hi], hi * 14]);
    for (let lo = 0; lo < hi; lo++) off.push([RANKS[hi] + RANKS[lo] + "o", lo * 13 + hi]), suited.push([RANKS[hi] + RANKS[lo] + "s", hi * 13 + lo]);
  }
  return [...pairs, ...off, ...suited];
})();
const lines = (head, name, list) => `${JSON.stringify(head).slice(0, -1)},"${name}":[\n${list.map((x) => JSON.stringify(x)).join(",\n")}\n]}`;

/* ----- the charts before the flop ----- */

/** What a key of preflop.bin is made of, and how many bits each part has: `key_by` and `old_key` in bot/src/abstraction.rs. */
const parts = (seat, limpers, callers) => [["street", 2], ["acts", 5], ["seat", seat], ["raises", 3], ["opener", seat], ["raiser", seat], ["raiserBefore", seat], ["role", 2],
  ["limpers", limpers], ["callers", callers], ["behindLimper", 1], ["toAnswer", 3], ["bigOpen", 1], ["bigRaise", 1], ["depth", 2]];
const SPOT = { 1: parts(3, 2, 2), 2: parts(4, 3, 3), 3: parts(4, 3, 3), 4: parts(4, 3, 3) };
function spotOf(key, layout) {
  const out = [];
  for (const [, bits] of [...layout].reverse()) out.unshift(key % 2 ** bits), (key = Math.floor(key / 2 ** bits));
  if (key !== 1) throw new Error("a chart has a key that plain.mjs does not know");
  return out;
}
const CHARTS = (stacks) => `Before the flop: how often each hand takes each action, as Pokey's solver learned it, ${stacks}. One line is one situation. `
  + "spot: its features, named in the head with their number of bits. acts adds up what is allowed: 1 fold, 2 call or check, 4 raise, 8 the bigger raise, 16 all-in. "
  + "Seats count 0 small blind, 1 big blind, then up to the button; the highest number means nobody. depth: 0 stacks up to 27 bb, 1 up to 65, 2 up to 140, 3 deeper. "
  + "hands: which hands have an answer, as places in the head's list (left out: all of them). rows: one for each action but the first, in the order of acts, "
  + "with one number for each hand, 255 meaning always. The first action has the rest: 255 - round - the other rows.";
/** `list`: entries {key, na, p} of preflop.bin; `version`: the last letter of its first eight. */
export function chartsText(version, list, stacks) {
  const layout = SPOT[version];
  if (!layout) throw new Error(`plain.mjs does not know the keys of charts of version ${version}`);
  // Charts that differ only in raise sizes and players behind stand together, which packs a little better.
  const like = (e) => [e.na, e.key % 2 ** 14, e.key];
  list = [...list].sort((a, b) => { const [x, y] = [like(a), like(b)]; return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
  return lines({ about: CHARTS(stacks), version, count: list.length, spot: layout, hands: ORDER.map(([h]) => h) }, "charts", list.map(({ key, na, p }) => {
    const sum = ORDER.map(([, k]) => { let s = 0; for (let a = 0; a < na; a++) s += p[a * HANDS + k]; return s; });
    const hands = [...sum.keys()].filter((i) => sum[i]);
    return {
      spot: spotOf(key, layout), ...(hands.length < HANDS && { hands }), round: hands.map((i) => 255 - sum[i]),
      rows: Array.from({ length: na - 1 }, (_, a) => hands.map((i) => p[(a + 1) * HANDS + ORDER[i][1]])),
    };
  }));
}

/* ----- flops and multiway pots ----- */

const CARDS = "Two cards are one number: with cards numbered 0 = 2c, 1 = 2d, 2 = 2h, 3 = 2s, 4 = 3c up to 51 = As, it is high * (high - 1) / 2 + low.";
const ROWS = "In a line every row is about the player's hands sorted by higher rank, lower rank, suited or not, suits, where suits that the board treats alike count as one. hands: how many of them get there, how many of the next do not, and so on in turn (left out: all of them). "
  + "In all rows [n] stands for n zeros and [n, x] for n times x. The first number of a row says how to read the others: 0 as they are, 1 each as its difference from the one before, 2 + 2k and 3 + 2k the same, to be added to row k of the same player and kind on this ";
const FREQ = "freq: how often a hand takes each action but the first, 200 meaning always; the first has the rest, 200 - round - the others. ";
const POT = `A pot solved by Pokey, one flop with some of its turns and rivers. head: the players, the money in big blinds, and for each street every decision. ${CARDS} `
  + `ranges: for each street and player their hands (in the order of their numbers) and how often they hold them, 65535 meaning always. nodes: one line for each decision, in the order of the head, where s is the way there, p the player, acts what they can do. ${ROWS}street. ${FREQ}`
  + "ev: what each action is worth, in the head's unit of a big blind (-32768: not known). noise: how uncertain that is, in the same unit (255: not known). eq: the share of the pot the hand would win if the rest were dealt out, 200 meaning all (255: not known).";
/** A multiway pot. `b`: an unpacked .bin of data/multi. */
export function potText(b) {
  const n = b.readUInt32LE(0);
  const head = b.subarray(4, 4 + n).toString("utf8");
  if (head.includes("\n")) throw new Error("a head of more than one line");
  const base = 4 + n;
  const ranges = [];
  const nodes = [];
  for (const s of JSON.parse(head).streets) {
    const seats = s.ranges.map(({ n, off }) => {
      const at = (k) => b.readUInt16LE(base + off + 2 * k);
      const all = [...Array(n).keys()];
      const list = all.map(at);
      const sorted = order(s.board, list);
      ranges.push({ hands: new Rows(n).write(all, list), weights: new Rows(n).write(sorted, sorted.map((i) => at(n + i))) });
      return { n, sorted, rows: Array.from({ length: 5 }, () => new Rows(n)) };
    });
    for (const x of s.nodes) {
      const { n, sorted, rows } = seats[x.p];
      const at = base + x.off;
      const acts = [...x.acts.keys()];
      const na = acts.length;
      const f = (a, i) => b[at + a * n + i];
      const v = (a, i) => b.readInt16LE(at + na * n + 2 * (a * n + i));
      const u = (a, i) => b[at + 3 * na * n + a * n + i]; // how uncertain; after the last action the shares of the pot
      const here = sorted.map((i) => u(na, i) !== 255 || acts.some((a) => f(a, i) || v(a, i) !== -32768 || u(a, i) !== 255));
      const cells = sorted.filter((_, k) => here[k]);
      const put = (k, read) => rows[k].write(cells, cells.map(read));
      nodes.push({
        ...(cells.length < n && { hands: turnsOf(here) }), round: put(0, (i) => 200 - acts.reduce((s, a) => s + f(a, i), 0)), freq: acts.slice(1).map((a) => put(1, (i) => f(a, i))),
        ev: acts.map((a) => put(2, (i) => v(a, i))), noise: acts.map((a) => put(3, (i) => u(a, i))), eq: put(4, (i) => u(na, i)),
      });
    }
  }
  const list = (l) => `[\n${l.map((x) => JSON.stringify(x)).join(",\n")}\n]`;
  // The head stands on the second line just as the solver wrote it: js/stored.js takes it from there.
  return `{"about":${JSON.stringify(POT)},\n"head":${head},\n"ranges":${list(ranges)},\n"nodes":${list(nodes)}}`;
}

/** Several pots in one file. `list`: [{id, text: potText}]. */
export const packPots = (list) => `{"about":${JSON.stringify(`Several pots. Each has its id, then what follows. ${POT}`)},\n"pots":[\n${list.map(({ id, text }) => `{"id":${JSON.stringify(id)}${text.slice(text.indexOf(",\n"))}`).join(",\n")}\n]}`;

const TWINS = "In a line every row is about the player's hands sorted by higher rank, lower rank, suited or not, suits, where of hands that differ only by suits the board treats alike one stands for all, since they are played alike; in a flop whose head has every, each stands for itself. hands: how many of them get there, how many of the next do not, and so on in turn (left out: all of them). "
  + "In all rows [n] stands for n zeros and [n, x] for n times x. The first number of a row is a + 2b + 4q and says how to read the others. a = 1: each as its difference from the one before. b = 1: before that, odd numbers stand for those below zero (1 for -1, 3 for -2) and even ones for those above (2 for 1). "
  + "q = 1 + 2k: to be added to row k of the same player and kind on this flop. q = 2 + 2k: the hands in another order, the lowest first: for ev by row k of it, for round and freq by how much more this action is worth than the best of the others. ";
const PACK = `Flops of one kind of pot, solved by Pokey for two players. ${CARDS} shared: what the flops have in common. same belongs to every head. ranges: for each player their hands and weights in thousandths; on a flop those without its cards. `
  + "trees: lists of decisions, where s is the way there, p the player, acts what they can do. A flop has its id, a head (the board, tree: which of those lists, nodes: how often each action is taken there and what it is worth on average) and one line for each decision. "
  + `${TWINS}${FREQ}`
  + "ev: what each action is worth in hundredths of a big blind, money already in the pot not counted (-32768: not known).";
const PACKS = `Flops solved by Pokey for two players. ${CARDS} shared: what the flops of a kind of pot have in common, once for each kind in the file. same belongs to every head. ranges: for each player their hands and weights in thousandths; on a flop those without its cards. `
  + "trees: lists of decisions, where s is the way there, p the player, acts what they can do. A flop has its id, a head (the board, group: which of the shared ones, left out for the first, tree: which of those lists, nodes: how often each action is taken there and what it is worth on average) and one line for each decision. "
  + `${TWINS}${FREQ}`
  + "ev: what each action is worth in hundredths of a big blind, money already in the pot not counted (-32768: not known).";
/** Are hands that differ only by suits the board treats alike played alike in a flop? In 69 of 2424 flops one to three values differ by 0.01 to 0.03 bb; nothing is rounded away there. `b`: an unpacked .bin of data/flops. */
export function alike(b) {
  if (!known.has(b)) known.set(b, sameForTwins(b));
  return known.get(b);
}
const known = new WeakMap();
function sameForTwins(b) {
  const n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n).toString("utf8"));
  const sets = h.hands.map((l) => twins(h.board, l).filter((t) => t.length > 1));
  return h.nodes.every((x) => {
    const n2 = h.hands[x.p].length;
    const at = 4 + n + x.off;
    const na = x.acts.length;
    return sets[x.p].every(([i, ...l]) => l.every((j) => x.acts.every((_, a) => b[at + a * n2 + i] === b[at + a * n2 + j] && b.readInt16LE(at + na * n2 + 2 * (a * n2 + i)) === b.readInt16LE(at + na * n2 + 2 * (a * n2 + j)))));
  });
}
/** What is written for one flop beside its head: a line for each decision. `b`: an unpacked .bin of data/flops. `before`: in the longer form of 2026, every hand in its place (pack.mjs says when). */
export function flopLines(b, before = false) {
  const n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n).toString("utf8"));
  const one = !before && alike(b);
  const sets = h.hands.map((l) => twins(h.board, l).flatMap((t) => (one ? [t] : t.map((i) => [i]))));
  const kinds = h.hands.map((l) => Array.from({ length: 3 }, () => (before ? new Rows(l.length) : new Near(l.length))));
  return h.nodes.map((x) => {
    const n2 = h.hands[x.p].length;
    const at = 4 + n + x.off;
    const acts = [...x.acts.keys()];
    const f = (a, i) => b[at + a * n2 + i];
    const v = (a, i) => b.readInt16LE(at + acts.length * n2 + 2 * (a * n2 + i));
    const here = sets[x.p].map(([i]) => acts.some((a) => f(a, i) || v(a, i) !== -32768));
    const cells = sets[x.p].filter((_, k) => here[k]).map(([i]) => i);
    const [rounds, freqs, evs] = kinds[x.p];
    const worth = acts.map((a) => cells.map((i) => v(a, i)));
    const lead = leads(worth);
    return JSON.stringify({
      ...(here.includes(false) && { hands: turnsOf(here) }), round: rounds.write(cells, cells.map((i) => 200 - acts.reduce((s, a) => s + f(a, i), 0)), [lead[0]]),
      freq: acts.slice(1).map((a) => freqs.write(cells, cells.map((i) => f(a, i)), [lead[a]])), ev: worth.map((l) => evs.write(cells, l)),
    });
  }).join(",\n");
}
/** Several flops in one file, those of a kind of pot one behind the other. `list`: [{match, id, raw: the unpacked .bin, text: its flopLines}]. With one kind only, shared is no list. */
export function packText(list, before = false) {
  const J = JSON.stringify;
  const pots = [...new Set(list.map((x) => x.match))];
  const parts = pots.map((m, k) => shared(list.filter((x) => x.match === m), k, before));
  const one = parts.length === 1;
  return `{"about":${J(((t) => (before ? t.replace(TWINS, `${ROWS}flop. `) : t))(one ? PACK : PACKS))},\n"shared":${one ? parts[0].said : `[${parts.map((x) => x.said).join()}]`},\n"flops":[\n${parts.flatMap((x) => x.lines).join(",\n")}\n]}`;
}
/** Flops of one kind of pot, the `at`th in the file: what they have in common, and each with the rest. */
function shared(list, at, before) {
  const J = JSON.stringify;
  const heads = list.map(({ raw }) => JSON.parse(raw.subarray(4, 4 + raw.readUInt32LE(0)).toString("utf8")));
  const OWN = ["hands", "weights", "nodes", "board", "id"];
  const same = Object.fromEntries(Object.entries(heads[0]).filter(([k, v]) => !OWN.includes(k) && heads.every((h) => J(h[k]) === J(v))));
  const all = [0, 1].map((p) => [...new Map(heads.flatMap((h) => h.hands[p].map((c, i) => [c, h.weights[p][i]])))].sort((a, b) => a[0] - b[0]));
  const trees = [];
  const lines = heads.map((h, k) => {
    const on = new Set(parse(h.board));
    const own = all.map((l) => l.filter(([c]) => !COMBOS[c].some((x) => on.has(x))));
    const usual = J(own.map((l) => l.map(([c]) => c))) === J(h.hands) && J(own.map((l) => l.map(([, w]) => w))) === J(h.weights);
    const tree = J(h.nodes.map(({ s, p, acts }) => ({ s, p, acts })));
    if (!trees.includes(tree)) trees.push(tree);
    const { hands, weights, nodes, ...rest } = h;
    const head = { ...Object.fromEntries(Object.entries(rest).filter(([x]) => !(x in same))), ...(!usual && { hands, weights }), ...(at && { group: at }), tree: trees.indexOf(tree), ...(!before && !alike(list[k].raw) && { every: 1 }), nodes: nodes.map(({ s, p, acts, off, ...x }) => x) };
    return `{"id":${J(list[k].id)},\n"head":${J(head)},\n"nodes":[\n${list[k].text}\n]}`;
  });
  const ranges = all.map((l) => ({ hands: l.map(([c]) => c), weights: runs(l.map(([, w]) => w)) }));
  return { said: `{${before ? "" : '"rows":2,'}"same":${J(same)},"ranges":${J(ranges)},"trees":[${trees.join()}]}`, lines };
}

/* ----- the list of the flops ----- */

const LIST = "The solved flops, by kind of pot. What all flops of a pot have in common is under same, the rest has one line a flop, in the order of own. "
  + "file is a place in files. root is the first decision, reply the one after a check: acts what can be done, mix how often the whole range does it, ev its average in big blinds. face: after each bet on the flop, by the places of the actions that lead to it, how often the other player folds, calls and raises, null where there is no such bet. The id of a flop that has none here is its match, a hyphen and its board. "
  + "exploit: how far from perfect play, as a share of the pot. w: how much a flop counts in an average over all flops. kb: its size. eq: the share of the pot that the first player's hands would win if the rest were dealt out.";
/** The list of js/tree.js with nothing said twice; `entries` in js/stored.js turns it back. Our own copy has it in this form too (index.mjs), with no `file`. */
export function listText(list) {
  const files = [...new Set(list.flatMap((x) => x.file || []))];
  const flat = (x) => Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (k === "root" || k === "reply" ? Object.entries(v).map(([a, b]) => [`${k}.${a}`, b]) : [[k, v]])));
  const pots = [];
  for (const x of list.map(flat)) {
    const keys = Object.keys(x);
    const last = pots.at(-1);
    if (last?.of === x.match && String(last.keys) === String(keys)) last.list.push(x);
    else pots.push({ of: x.match, keys, list: [x] });
  }
  // The answers to each bet in columns of their own; null where a flop has no such bet.
  for (const p of pots) {
    const ways = [...new Set(p.list.flatMap((x) => Object.keys(x.face || {})))].sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
    if (!ways.length || p.list.some((x) => !Object.keys(x.face || {}).length)) continue;
    p.keys = p.keys.flatMap((k) => (k === "face" ? ways.map((w) => `face.${w}`) : [k]));
    for (const x of p.list) for (const w of ways) x[`face.${w}`] = x.face[w] ?? null;
  }
  const J = JSON.stringify;
  return `{"about":${J(LIST)},\n"files":[\n${files.map((f) => J(f)).join(",\n")}\n],\n"pots":[\n${pots.map(({ keys, list: l }) => {
    const told = l.every((x) => x.id === `${x.match}-${x.board}`); // then the id need not be written
    const own = keys.filter((k) => k === "file" || (!(told && k === "id") && l.some((x) => J(x[k]) !== J(l[0][k]))));
    const same = Object.fromEntries(keys.filter((k) => !own.includes(k) && !(told && k === "id")).map((k) => [k, l[0][k]]));
    return `{"keys":${J(keys)},"same":${J(same)},"own":${J(own)},"flops":[\n${l.map((x) => J(own.map((k) => (k === "file" ? files.indexOf(x.file) : x[k])))).join(",\n")}\n]}`;
  }).join(",\n")}\n]}\n`;
}

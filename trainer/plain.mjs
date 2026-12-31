// Writes the data of the app as JSON that anybody can read, for a host that hands out no files of raw bytes (trainer/pack.mjs calls this).
// Every file says in "about" what is in it, and has one record a line. The app turns them back into the very bytes they were made from:
// js/worker.js the charts, js/stored.js flops and pots. pack.mjs checks that before anything is written.

import { COMBOS, parse } from "./web/js/cards.js";
import { Rows, order, runs } from "./web/js/rows.js";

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
const NODES = "nodes: one line for each decision, in the order of the head, where s is the way there, p the player, acts what they can do. "
  + "hands: which hands get there, as places in that player's list (left out: all of them). freq: how often a hand takes each action but the first, 200 meaning always; "
  + "the first has the rest, 200 - round - the others. ";
const FLOP = `A flop solved by Pokey for two players. head: the board, the money in big blinds, both players' hands and their weights in thousandths, and every decision. ${CARDS} ${NODES}`
  + "ev: what each action is worth in hundredths of a big blind, money already in the pot not counted.";
const POT = `A pot solved by Pokey, one flop with some of its turns and rivers. head: the players, the money in big blinds, and for each street every decision. ${CARDS} `
  + "ranges: for each street and player their hands and how often they hold them, 65535 meaning always. "
  + `${NODES}ev: what each action is worth, in the head's unit of a big blind (null: not known). noise: how uncertain that is, in the same unit (255: not known). eq: the share of the pot the hand would win if the rest were dealt out, 200 meaning all (255: not known).`;
/** `b`: an unpacked .bin of data/flops or data/multi. */
export function solvedText(b) {
  const n = b.readUInt32LE(0);
  const head = b.subarray(4, 4 + n).toString("utf8");
  const h = JSON.parse(head);
  if (head.includes("\n")) throw new Error("a head of more than one line");
  const base = 4 + n;
  const row = (from, count, read) => Array.from({ length: count }, (_, i) => read(from, i));
  const u8 = (at, i) => b[at + i];
  const u16 = (at, i) => b.readUInt16LE(at + 2 * i);
  const i16 = (at, i) => b.readInt16LE(at + 2 * i);
  const pot = !!h.streets;
  const node = (x, n) => {
    const na = x.acts.length;
    const at = base + x.off;
    const acts = [...Array(na).keys()];
    const freq = acts.map((a) => row(at + a * n, n, u8));
    const ev = acts.map((a) => row(at + na * n + 2 * a * n, n, i16));
    const noise = pot && acts.map((a) => row(at + 3 * na * n + a * n, n, u8));
    const eq = pot && row(at + 4 * na * n, n, u8);
    const hands = row(0, n, (_, i) => i).filter((i) => freq.some((r) => r[i]) || ev.some((r) => r[i] !== -32768) || (pot && (eq[i] !== 255 || noise.some((r) => r[i] !== 255))));
    const some = (r) => hands.map((i) => r[i]);
    return {
      s: x.s, ...(hands.length < n && { hands }), round: hands.map((i) => 200 - freq.reduce((t, r) => t + r[i], 0)), freq: freq.slice(1).map(some),
      ev: ev.map((r) => some(r).map((v) => (v === -32768 ? null : v))), ...(pot && { noise: noise.map(some), eq: some(eq) }),
    };
  };
  const list = (l) => `[\n${l.map((x) => JSON.stringify(x)).join(",\n")}\n]`;
  const ranges = pot && h.streets.flatMap((s) => s.ranges.map(({ n, off }) => ({ hands: row(base + off, n, u16), weights: row(base + off + 2 * n, n, u16) })));
  const nodes = pot ? h.streets.flatMap((s) => s.nodes.map((x) => node(x, s.ranges[x.p].n))) : h.nodes.map((x) => node(x, h.hands[x.p].length));
  // The head stands on the second line just as the solver wrote it: js/stored.js takes it from there.
  return `{"about":${JSON.stringify(pot ? POT : FLOP)},\n"head":${head},\n${pot ? `"ranges":${list(ranges)},\n` : ""}"nodes":${list(nodes)}}`;
}

const PACK = `Flops of one kind of pot, solved by Pokey for two players. ${CARDS} shared: what the flops have in common. same belongs to every head. ranges: for each player their hands and weights in thousandths; on a flop those without its cards. `
  + "trees: lists of decisions, where s is the way there, p the player, acts what they can do. A flop has its id, a head (the board, tree: which of those lists, nodes: how often each action is taken there and what it is worth on average) and one line for each decision. "
  + "In a line every row is about the player's hands sorted by higher rank, lower rank, suited or not, suits, where suits that the board treats alike count as one. hands: how many of them get there, how many of the next do not, and so on in turn (left out: all of them). "
  + "In all rows [n] stands for n zeros and [n, x] for n times x. The first number of a row says how to read the others: 0 as they are, 1 each as its difference from the one before, 2 + 2k and 3 + 2k the same, to be added to row k of the same player and kind on this flop. "
  + "freq: how often a hand takes each action but the first, 200 meaning always; the first has the rest, 200 - round - the others. ev: what each action is worth in hundredths of a big blind, money already in the pot not counted (-32768: not known).";
/** What is written for one flop beside its head: a line for each decision. `b`: an unpacked .bin of data/flops. */
export function flopLines(b) {
  const n = b.readUInt32LE(0);
  const h = JSON.parse(b.subarray(4, 4 + n).toString("utf8"));
  const places = h.hands.map((l) => order(h.board, l));
  const kinds = h.hands.map((l) => [new Rows(l.length), new Rows(l.length), new Rows(l.length)]);
  return h.nodes.map((x) => {
    const n2 = h.hands[x.p].length;
    const at = 4 + n + x.off;
    const acts = [...x.acts.keys()];
    const f = (a, i) => b[at + a * n2 + i];
    const v = (a, i) => b.readInt16LE(at + acts.length * n2 + 2 * (a * n2 + i));
    const here = places[x.p].map((i) => acts.some((a) => f(a, i) || v(a, i) !== -32768));
    const cells = places[x.p].filter((_, k) => here[k]);
    const turns = [];
    for (let k = 0, is = true; k < here.length; is = !is) {
      const from = k;
      while (k < here.length && here[k] === is) k++;
      turns.push(k - from);
    }
    const [rounds, freqs, evs] = kinds[x.p];
    return JSON.stringify({
      ...(cells.length < n2 && { hands: turns }), round: rounds.write(cells, cells.map((i) => 200 - acts.reduce((s, a) => s + f(a, i), 0))),
      freq: acts.slice(1).map((a) => freqs.write(cells, cells.map((i) => f(a, i)))), ev: acts.map((a) => evs.write(cells, cells.map((i) => v(a, i)))),
    });
  }).join(",\n");
}
/** Several flops of one kind of pot in one file. `list`: [{id, raw: the unpacked .bin, text: its flopLines}]. */
export function packText(list) {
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
    const head = { ...Object.fromEntries(Object.entries(rest).filter(([x]) => !(x in same))), ...(!usual && { hands, weights }), tree: trees.indexOf(tree), nodes: nodes.map(({ s, p, acts, off, ...x }) => x) };
    return `{"id":${J(list[k].id)},\n"head":${J(head)},\n"nodes":[\n${list[k].text}\n]}`;
  });
  const ranges = all.map((l) => ({ hands: l.map(([c]) => c), weights: runs(l.map(([, w]) => w)) }));
  return `{"about":${J(PACK)},\n"shared":{"same":${J(same)},"ranges":${J(ranges)},"trees":[${trees.join()}]},\n"flops":[\n${lines.join(",\n")}\n]}`;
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

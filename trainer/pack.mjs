// Makes a copy of web/ ready for a plain static host: node trainer/pack.mjs FOLDER   (trainer/hosted.sh does it)
//
// That host hands out no files of raw bytes to everybody, so the charts, the solved flops and the multiway pots go out as JSON that anybody
// can read (plain.mjs says how), and the .bin files stay behind. The charts come in two parts: what every question at 100 bb needs, and the
// other stack sizes. All of these files and the engine get names that change with their content, and index.html says which ones belong to
// it, so a page never meets files of another version. The figures for the turn (data/turns/, data/next/) get such names, too. Nothing is written unless the very code of the app (js/worker.js, js/stored.js) makes
// the same bytes of them again. files.json lists every script and style sheet by its content (js/start.js).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import zlib from "node:zlib";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";
import { texts } from "./loads.mjs";
import { chartsText, flopLines, listText, packPots, packText, potText } from "./plain.mjs";

const HANDS = 169;
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** The functions of the app itself that read the charts. */
export function reader(worker = fileURLToPath(new URL("./web/js/worker.js", import.meta.url))) {
  const g = { TextEncoder, TextDecoder, performance, setTimeout, crypto };
  g.self = g;
  vm.createContext(g);
  vm.runInContext(fs.readFileSync(worker, "utf8") + "\n;self.out = { build, tables };", g);
  return g.out;
}

/** The entries of preflop.bin (bot/src/blueprint.rs), or null for a file of another make. */
export function read(b) {
  if (b.subarray(0, 7).toString("latin1") !== "POKEYBP") return null;
  const list = [];
  let o = 12;
  for (let n = b.readUInt32LE(8); n; n--) {
    if (o + 10 > b.length) return null;
    const [key, na, nb] = [Number(b.readBigUInt64LE(o)), b[o + 8], b[o + 9]];
    if (nb !== HANDS || !na || key >= 2 ** 48 || o + 10 + na * nb > b.length) return null;
    list.push({ key, na, p: b.subarray(o + 10, (o += 10 + na * nb)) });
  }
  return o === b.length && list.every((e, i) => !i || list[i - 1].key < e.key) ? list : null;
}
/** Is this entry about stacks of 65 to 140 bb? The last two bits of a key are the depth (`key_by` in bot/src/abstraction.rs). A lookup at 100 bb
    never leaves these: it may try other sizes of raise and numbers of players, but no other depth (`like` in blueprint.rs). */
export const at100 = (e) => e.key % 4 === 2;

/** The charts as two texts, checked; null if they are not of the kind this knows. */
export function pack(raw, use = reader()) {
  const list = read(raw);
  if (!list) return null;
  const kind = String.fromCharCode(raw[7]);
  const texts = [chartsText(kind, list.filter(at100), "for stacks of about 100 big blinds"), chartsText(kind, list.filter((e) => !at100(e)), "for shorter and deeper stacks")];
  const back = use.build(texts.map((t) => use.tables(Buffer.from(t))));
  if (!raw.equals(Buffer.from(back.buffer, back.byteOffset, back.length))) throw new Error("the charts do not come out the same: nothing was written");
  return texts;
}
const unpacked = (b) => (b[0] === 0x1f && b[1] === 0x8b ? zlib.gunzipSync(b) : b);
/** A pot as text, checked. `b`: its .bin file. */
export function packSolved(b, bytesOf) {
  const raw = unpacked(b);
  const text = potText(raw);
  if (!raw.equals(Buffer.from(bytesOf(text)))) throw new Error("a solution does not come out the same: nothing was written");
  return text;
}
/** A flop as `packFlops` takes it. `b`: its .bin file. */
export const flopFor = (match, id, b) => { const raw = unpacked(b); return { match, id, raw, text: flopLines(raw) }; };
/** Do two unpacked .bin files say the same? Every number of the play to the last byte, and every entry of the head (4.0 may be written 4, and -0.0 as 0). So every grade and every number shown is the same. */
export function sameFlop(a, b) {
  const of = (x) => { x = Buffer.from(x); const n = 4 + x.readUInt32LE(0); return [JSON.parse(x.subarray(4, n).toString("utf8"), (_, v) => (v === 0 ? 0 : v)), x.subarray(n)]; };
  const [[h, x], [g, y]] = [of(a), of(b)];
  return x.equals(y) && isDeepStrictEqual(h, g);
}
/** Flops of one kind of pot as one file, every one of them read back and compared. `flopOf`: the reader of js/stored.js. */
export function packFlops(flops, flopOf) {
  const text = packText(flops);
  for (const x of flops) if (!sameFlop(x.raw, flopOf(text, x.id))) throw new Error(`${x.id} does not come out the same: nothing was written`);
  return text;
}

/**
 * The most text in one file of flops, pots or turn cards: about 500 kB on the way, which a slow phone fetches in half a second. A version of the hosted copy holds 512
 * files and 256 MiB (batches.mjs); with files of this size the bytes run out first.
 */
export const TOGETHER = 1450e3;
export const NEXT = 1250e3; // the raiser's turn cards pack less well
/**
 * Which flops go into one file: neighbours in the list, of one kind of pot, for as long as there is room. `list`: [{match, id, text}].
 * New flops come last in their pot, so the files before them stay as they are and nobody fetches those again.
 */
export function together(list, most = TOGETHER) {
  const out = [];
  const open = new Map();
  for (const x of list) {
    const size = Buffer.byteLength(x.text);
    const o = open.get(x.match);
    if (o && size < most / 2 && o.size + size <= most) o.size += size, o.flops.push(x);
    else {
      const next = { match: x.match, size, flops: [x] };
      out.push(next);
      if (size < most / 2) open.set(x.match, next); // a big one leaves the open file of its pot open
    }
  }
  return out;
}

/**
 * The folders of data/ whose files are of that size already. The others are cut as they were before, to the last byte, so that their names stay. A folder that comes in here
 * gets new names for all its files, and a version holds old and new ones together while it is published: one or two folders a release (HANDOFF.md).
 * "flops" stays out: with the large files a slow phone opens a flop in 0.74 s in place of 0.52 (measured Dec 30), and it would save about 70 files.
 */
export const SWITCHED = ["next", "multi"];
/** The most text in a file of flops (and of whatever has not switched). */
export const FLOPS = 720e3; // about 270 kB on the way

/** The last files of the pots, where they are far from full, go together: what comes in here has flops of one pot in each file. */
export function joined(packs, most = TOGETHER) {
  const out = [];
  const last = new Map(packs.map((x) => [x.match, x]));
  const open = [];
  for (const x of packs) {
    if (last.get(x.match) !== x || x.size > most * 0.8) { out.push(x); continue; }
    const o = open.find((y) => y.size + x.size <= most);
    if (o) o.size += x.size, o.flops.push(...x.flops), (o.match = "pots");
    else {
      const y = { ...x, flops: [...x.flops] };
      open.push(y), out.push(y);
    }
  }
  return out;
}
/** Several pots as one file, each read back and compared. */
export function packSeveral(pots, partOf) {
  const text = packPots(pots);
  for (const x of pots) if (partOf(text, x.id).split("\n").slice(1).join() !== x.text.split("\n").slice(1).join()) throw new Error(`${x.id} does not come out the same: nothing was written`);
  return text;
}
/** The files of turn cards of one kind (next-card.mjs: a line for each flop) cut anew. `texts` in their order. Returns [[the first flop in it, text], ...]; every line stays as it is. */
export function recut(texts, most = NEXT) {
  const cut = texts.map((t) => { const l = t.trimEnd().split("\n"); return { about: l[1], flops: l.slice(2, -1).map((x) => x.replace(/,$/, "")) }; });
  if (cut.some((x) => x.about !== cut[0].about)) throw new Error("turn cards of different kinds");
  const flops = cut.flatMap((x) => x.flops);
  const all = flops.reduce((s, x) => s + x.length, 0);
  const each = all / Math.ceil(all / most); // files of about the same size
  const out = [];
  let size = Infinity;
  flops.forEach((x, i) => {
    if (size + x.length / 2 > each) out.push([i, []]), (size = 0);
    out.at(-1)[1].push(x);
    size += x.length;
  });
  const files = out.map(([i, l]) => [i, `{\n${cut[0].about}\n${l.join(",\n")}\n}\n`]);
  const whole = (l) => JSON.stringify(Object.assign({}, ...l.map((x) => JSON.parse(x))));
  if (whole(files.map(([, x]) => x)) !== whole(texts)) throw new Error("the turn cards do not come out the same: nothing was written");
  return files;
}

/**
 * Turns and rivers solved ahead, the days of the challenge and the pots of the lessons have bytes written as letters in web/. Here they become rows of numbers, each record read back with
 * the code of the app (js/late-ready.js, js/challenge-deal.js) and compared to the last letter.
 */
const same = (what, a, b) => { if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${what} does not come out the same: nothing was written`); };
/** The board of a street: its flop and the cards on the way there. */
const boardOf = (flop, x) => flop && flop + x.k.split(".").filter((s) => /^[2-9TJQKA][cdhs]$/.test(s)).join("");
/** `flops`: the flop of each, "Ks7s4d"; where it is not told, a street takes more room. */
export function plainStreets(list, { plainStreet, packedStreet }, flops = []) {
  return list.map((x, i) => {
    const text = JSON.stringify(plainStreet(x, boardOf(flops[i], x)));
    same("a street", packedStreet(JSON.parse(text)), x);
    return text;
  });
}
/** Is a street as askedStreet() wrote it, read with the code of the app, the street of web/ wherever it says something? How often to the last digit, what it is worth at every decision that is asked; the rest says that it does not know. */
function sameAsked(text, x, R, asked) {
  const [a, b] = [R.openStreet(x), R.openStreet(JSON.parse(text))];
  const fail = (what) => { throw new Error(`a street does not come out the same (${x.k}, ${what}): nothing was written`); };
  if (!isDeepStrictEqual([a.exploit, a.value, a.sum, a.reach, a.seldom], [b.exploit, b.value, b.sum, b.reach, b.seldom])) fail("head");
  const was = new Map(a.nodes.map((n) => [n.s.join("."), n]));
  const now = new Map(b.nodes.map((n) => [n.s.join("."), n]));
  for (const s of asked) if (!now.has(s) || now.get(s).bare) fail(`${s} is missing`);
  for (const [s, n] of now) {
    const o = was.get(s);
    const clean = ({ bare, ...y }) => ({ ...y, hands: new Map([...y.hands].map(([c, h]) => [c, n.bare ? { ...h, ev: 0 } : h])) });
    if (!o || !isDeepStrictEqual(clean(n), clean(o))) fail(s || "start");
    if (n.bare && [...n.hands.values()].some((h) => h.ev.some((v) => !Number.isNaN(v)))) fail("a worth nobody knows");
  }
  // Everything that can follow on the street is there: a hand is played on past its decision.
  for (const s of asked) for (const k of was.keys()) if (k.startsWith(s ? `${s}.` : "") && !now.has(k)) fail(`${k} after ${s}`);
}
/** What of each street of each file is asked and what is only passed: Map("file.place" -> {flop, asked, past}). `list`: openList() of late-ready.js. */
export function usesOf(list, streetsOf) {
  const out = new Map();
  for (const x of list) {
    const text = x.steps.map(String);
    const roots = x.at.map((i) => streetsOf(x.n)[i].k.split("."));
    x.at.forEach((i, q) => {
      const id = `${x.n}.${i}`;
      if (!out.has(id)) out.set(id, { flop: x.f.split("-").at(-1), asked: new Set(), past: new Set() });
      const next = roots[q + 1];
      if (next) out.get(id).past.add(text.slice(roots[q].length, next.length - 2).join(".")); // without the play that ends the street and the card
      else out.get(id).asked.add(text.slice(roots[q].length).join("."));
    });
  }
  return out;
}
/** A file of turns and rivers for practice alone. `uses`: {flop, asked, past} of each street; one that no hand of the list needs has none and is left out, its place kept. */
export const askedText = (list, R, uses) => `{"about":${JSON.stringify(R.ABOUT)},\n"streets":[\n${list.map((x, i) => {
  const u = uses[i];
  if (!u) return "null";
  const text = JSON.stringify(R.askedStreet(x, boardOf(u.flop, x), { asked: [...u.asked], past: [...u.past] }));
  sameAsked(text, x, R, [...u.asked]);
  return text;
}).join(",\n")}\n]}\n`;
export const lateText = (list, R, flops) => `{"about":${JSON.stringify(R.ABOUT)},\n"streets":[\n${plainStreets(list, R, flops).join(",\n")}\n]}\n`;
const DAY = "The ten hands of the daily challenge for some days. hands: k the way to the decision, d its drill, p the seat, c the two cards (0 = 2c, 1 = 2d, 2 = 2h, 3 = 2s, 4 = 3c up to 51 = As), m a check of the possible answers, r the first raise offered or 0. "
  + "streets: for the hands on a turn or river, by number, the streets as the solver left them. ";
/** One day (daily-ten.mjs): its code written out as the ten hands, its streets as rows. `C`: js/challenge.js. */
export function dayText({ code, streets, ...x }, C, R) {
  const { what, hands } = C.unpack(code);
  if (C.pack({ what, hands }) !== code) throw new Error("the code of a day does not come out the same: nothing was written");
  return `{${JSON.stringify({ ...x, what }).slice(1, -1)},"hands":[\n${hands.map((h) => JSON.stringify(h)).join(",\n")}],"streets":{${Object.entries(streets).map(([q, l]) => `${JSON.stringify(q)}:[\n${plainStreets(l, R, l.map(() => /^f:[^:]*:[^:]*:(\w{6})\|/.exec(hands[q].k)?.[1])).join(",\n")}]`).join(",\n")}}}`;
}
const POTS = "Pots that have played the flop, or the flop and the turn, for the lessons. reach: for each of the two players how much of each hand is there, 255 meaning all of it, for all 1,326 hands of two cards. "
  + "With cards numbered 0 = 2c, 1 = 2d, 2 = 2h, 3 = 2s, 4 = 3c up to 51 = As, the hand of two cards has the number high * (high - 1) / 2 + low. [n] stands for n zeros and [n, x] for n times x.";
export function potsText(book, { runs, flat }) {
  const start = (x) => {
    const reach = x.reach.map((t) => runs([...Buffer.from(t, "base64")]));
    same("a pot", reach.map((l) => Buffer.from(flat(l, 1326)).toString("base64")), x.reach);
    return JSON.stringify({ ...x, reach });
  };
  const { spots, ...head } = book;
  return `{"about":${JSON.stringify(POTS)},\n${JSON.stringify(head).slice(1, -1)},"spots":[\n${spots.map(({ starts, ...s }) => `{${JSON.stringify(s).slice(1, -1)},"starts":[\n${starts.map(start).join(",\n")}]}`).join(",\n")}]}\n`;
}

/** The modules in fewer files (bundle.mjs), the style sheets of the page in one. Returns the page that asks for them. */
function joinCode(dir, page) {
  console.log(execFileSync(process.execPath, ["--expose-internals", fileURLToPath(new URL("./bundle.mjs", import.meta.url)), dir], { encoding: "utf8" }).trim());
  const map = path.join(dir, "where.json");
  const where = new Map(Object.entries(JSON.parse(fs.readFileSync(map, "utf8"))));
  fs.rmSync(map);
  const { "js/loads.js": loads, "index.html": next } = texts(dir, where, page);
  fs.writeFileSync(path.join(dir, "js/loads.js"), loads);
  const sheets = [...next.matchAll(/<link rel="stylesheet" href="(css\/[\w-]+\.css)">\n/g)];
  if (sheets.length < 2) return next;
  const css = sheets.map(([, f]) => `/* ${f} */\n${fs.readFileSync(path.join(dir, f), "utf8")}`);
  if (css.some((t) => /@import|@charset|@namespace/.test(t))) throw new Error("a style sheet that has to stand alone");
  sheets.forEach(([, f]) => fs.rmSync(path.join(dir, f)));
  fs.writeFileSync(path.join(dir, sheets[0][1]), css.join("\n"));
  return sheets.slice(1).reduce((t, [l]) => t.replace(l, ""), next);
}

export async function prepare(dir, switched = SWITCHED) {
  const at = (f) => path.join(dir, f);
  const raw = fs.readFileSync(at("data/preflop.bin"));
  const charts = pack(raw, reader(at("js/worker.js")));
  if (!charts) throw new Error("preflop.bin is of a kind that pack.mjs does not know: nothing was written");
  const { bytesOf, entries, flopOf, partOf } = await import(pathToFileURL(at("js/stored.js")));
  const names = {};
  const gone = ["data/preflop.bin"]; // what has another form in the copy
  const later = []; // nothing is written before everything has been checked
  const put = (stem, ext, b) => {
    const name = `data/${stem}-${sha(b).slice(0, 12)}${ext}`;
    later.push([name, b]);
    return name;
  };
  names.tables = charts.map((t, i) => put(i ? "charts-rest" : "charts-100", ".json", t));
  let page = fs.readFileSync(at("index.html"), "utf8");
  for (const kind of ["flops", "multi"]) {
    const list = `data/${kind}/index.json`;
    if (!fs.existsSync(at(list))) continue;
    const plain = entries(JSON.parse(fs.readFileSync(at(list), "utf8")));
    const texts = plain.map((x) => {
      const file = `data/${kind}/${x.id}.bin`;
      gone.push(file);
      const b = fs.readFileSync(at(file));
      return kind === "flops" ? flopFor(x.match, x.id, b) : { match: x.match, id: x.id, text: packSolved(b, bytesOf) };
    });
    const file = {};
    const large = switched.includes(kind);
    const packs = kind === "flops" ? (large ? joined(together(texts)) : together(texts, FLOPS))
      : large ? together(texts.map((x) => ({ ...x, match: "pots" }))) : texts.map((x) => ({ match: x.id, flops: [x] }));
    for (const { match, flops } of packs) {
      const name = kind === "flops" ? put(`${kind}/${match}-${flops.length}`, ".json", packFlops(flops, flopOf))
        : large ? put(`${kind}/${match}-${flops.length}`, ".json", packSeveral(flops, partOf)) : put(`${kind}/${match}`, ".json", flops[0].text);
      for (const x of flops) file[x.id] = name;
    }
    const l = plain.map((x) => ({ ...x, file: file[x.id] }));
    const short = kind === "flops" && l.length ? listText(l) : null;
    if (short && JSON.stringify(entries(JSON.parse(short))) !== JSON.stringify(l)) throw new Error("the list of flops does not come out the same: nothing was written");
    names[kind] = put(`${kind}/index`, ".json", short || `[\n${l.map((x) => JSON.stringify(x)).join(",\n")}\n]\n`);
    gone.push(list);
    page = page.replaceAll(list, names[kind]); // it is asked for ahead
  }
  // The turn over the flops of a pot (turns.mjs) and the turn cards behind single flops (next-card.mjs) are plain numbers already and keep every line. Their list says which file is which.
  for (const kind of ["turns", "next"]) {
    if (!fs.existsSync(at(`data/${kind}/index.json`))) continue;
    const list = JSON.parse(fs.readFileSync(at(`data/${kind}/index.json`), "utf8"));
    const files = {};
    if (kind === "next" && switched.includes(kind)) {
      for (const m of Object.keys(list.pots)) for (const stem of [m, `bb-${m}`]) {
        const own = fs.readdirSync(at("data/next")).filter((f) => f.startsWith(`${stem}-`) && /^\d{1,3}\.json$/.test(f.slice(stem.length + 1))).map((f) => `data/next/${f}`).sort((a, b) => a.length - b.length || (a < b ? -1 : 1));
        if (!own.length) continue;
        files[stem] = recut(own.map((f) => fs.readFileSync(at(f), "utf8")), stem === m ? NEXT : TOGETHER).map(([i, text], k) => [i, put(`next/${stem}-${k + 1}`, ".json", text)]);
        gone.push(...own);
      }
    } else
    // A name that has its content in it is left from an earlier copy in the same folder.
    for (const f of fs.readdirSync(at(`data/${kind}`)).filter((x) => /-\d{1,3}\.json$/.test(x) || list.pots[x.replace(/\.json$/, "")]).sort()) {
      const stem = f.replace(/\.json$/, "");
      files[stem] = put(`${kind}/${stem}`, ".json", fs.readFileSync(at(`data/${kind}/${f}`)));
      gone.push(`data/${kind}/${f}`);
    }
    names[kind] = put(`${kind}/index`, ".json", `${JSON.stringify({ ...list, files })}\n`);
    gone.push(`data/${kind}/index.json`);
  }
  const own = (f) => import(pathToFileURL(at(`js/${f}.js`)));
  const [R, C, W] = [await own("late-ready"), await own("challenge"), await own("rows")];
  // Turns and rivers solved ahead for Practice (late-pack.mjs). The list says which file is which.
  if (fs.existsSync(at("data/late/index.json"))) {
    const list = JSON.parse(fs.readFileSync(at("data/late/index.json"), "utf8"));
    const hands = R.openList(list);
    const read = new Map();
    const web = (n) => { if (!read.has(n)) read.set(n, JSON.parse(fs.readFileSync(at(`data/late/${n}.json`), "utf8"))); return read.get(n); };
    const uses = usesOf(hands, web);
    const files = fs.readdirSync(at("data/late")).filter((x) => /^\d+\.json$/.test(x)).sort((a, b) => parseInt(a) - parseInt(b)).map((f) => {
      const n = parseInt(f);
      gone.push(`data/late/${f}`);
      return put(`late/${n}`, ".json", askedText(web(n), R, web(n).map((_, i) => uses.get(`${n}.${i}`))));
    });
    const short = R.shortList(hands);
    const plain = (l) => JSON.stringify(l.map(({ ids, f, p, steps, c, hard, plain, best, easy, rare, n, at: a, name, slot }) => JSON.stringify([ids, f, p, steps, c, hard, plain, best, !!easy, !!rare, n, a, name, slot])).sort());
    if (plain(R.openList(JSON.parse(short))) !== plain(hands)) throw new Error("the list of turns and rivers does not come out the same: nothing was written");
    names.late = put("late/index", ".json", `${short.trimEnd().slice(0, -1)},"files":${JSON.stringify(files)}}\n`);
    gone.push("data/late/index.json");
  }
  // The hands of the daily challenge (daily-ten.mjs), a month in one file {day: its hands}, so that nobody loads half a year for one day; the last days of 2026 go with January. The page itself says which days are where.
  if (fs.existsSync(at("data/day/index.json"))) {
    const { days } = JSON.parse(fs.readFileSync(at("data/day/index.json"), "utf8"));
    const month = (d) => (d < "2027" ? "2027-01" : d.slice(0, 7));
    names.day = [...new Set(days.map(month))].map((m) => days.filter((d) => month(d) === m)).map((l) => [l[0], l.at(-1), put(`day/${l[0]}`, ".json", `{"about":${JSON.stringify(DAY + R.ABOUT)},\n${l.map((d) => `"${d}":${dayText(JSON.parse(fs.readFileSync(at(`data/day/${d}.json`), "utf8")), C, R)}`).join(",\n")}}\n`)]);
    gone.push("data/day/index.json", ...days.map((d) => `data/day/${d}.json`));
  }
  if (fs.existsSync(at("data/late-spots.json"))) {
    names.spots = put("late-spots", ".json", potsText(JSON.parse(fs.readFileSync(at("data/late-spots.json"), "utf8")), W));
    gone.push("data/late-spots.json");
  }
  const engine = fs.readFileSync(at("data/engine.wasm"));
  names.engine = put("engine", ".wasm", engine);
  names.first = engine.length + Buffer.byteLength(charts[0]); // what has to arrive before the first chart can be shown
  for (const [f, b] of later) fs.writeFileSync(at(f), b);
  for (const f of gone) fs.rmSync(at(f));

  page = joinCode(dir, page);
  const files = {};
  for (const d of ["js", "css"]) for (const f of fs.readdirSync(at(d)).sort()) files[`${d}/${f}`] = sha(fs.readFileSync(at(`${d}/${f}`))).slice(0, 16);
  names.set = sha(JSON.stringify([files, names])).slice(0, 12);
  fs.writeFileSync(at("files.json"), JSON.stringify({ set: names.set, files }));
  const tag = `<meta name="pokey-data" content='${JSON.stringify(names)}'>`;
  if (!page.includes('<script src="js/start.js"></script>')) throw new Error("index.html does not load js/start.js");
  page = page.replace(/<meta name="pokey-data"[^>]*>\n/, "").replace('<script src="js/start.js"></script>', `${tag}\n$&`);
  // The three plain scripts of the head go into the page itself, which starts the solver one round trip sooner. (Our own server's rules
  // allow no script in the page, so in web/ they are files.)
  for (const f of ["theme", "loads", "start"]) {
    const code = fs.readFileSync(at(`js/${f}.js`), "utf8");
    if (/<\/script|<!--/i.test(code)) throw new Error(`js/${f}.js cannot stand in a page`);
    page = page.replace(`<script src="js/${f}.js"></script>`, () => `<script>\n${code}</script>`);
  }
  fs.writeFileSync(at("index.html"), page);
  return { names, sizes: Object.fromEntries(later.map(([f, b]) => [f, [Buffer.byteLength(b), zlib.gzipSync(b, { level: 6 }).length]])) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (!process.argv[2]) throw new Error("give the folder: a copy of web/, never web/ itself");
  if (path.resolve(process.argv[2]) === fileURLToPath(new URL("./web", import.meta.url))) throw new Error("this is for a copy of web/, not for web/ itself");
  const { names, sizes } = await prepare(process.argv[2]);
  const add = (l) => l.reduce(([a, b], [x, y]) => [a + x, b + y], [0, 0]).join(" bytes, gzipped ");
  const of = (kind) => Object.keys(sizes).filter((f) => f.startsWith(`data/${kind}/`) && f !== names[kind]);
  names.tables.forEach((f, i) => console.error(`${i ? "other stacks" : "charts at 100 bb"}: ${add([sizes[f]])}`));
  for (const kind of ["flops", "multi"]) if (names[kind]) console.error(`${kind} in ${of(kind).length} files: ${add(of(kind).map((f) => sizes[f]))}`);
  for (const [kind, what] of [["turns", "the turn over a pot"], ["next", "turn cards"], ["late", "turns and rivers solved ahead"], ["day", "days of the challenge"]]) if (names[kind]) console.error(`${what} in ${of(kind).length} files: ${add(of(kind).map((f) => sizes[f]))}`);
  console.error("all of them come out the same to the last byte");
}

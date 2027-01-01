// The app's own tutor code running in Node: the real engine, the real library, the real chat object.
//   FLOPS=<folder> adds solved flops (id.bin with id.json, the entry for index.json) to the library.
import fs from "node:fs";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import "../core/dom.mjs";
import { install, memory, stopWorkers } from "../core/shim.mjs";
import { entries } from "../../web/js/stored.js";

install();
memory.on = true;
globalThis.pokeyAllSpots ??= true; // see web/js/trust.js
globalThis.pokeyLate ??= process.env.LATE_NOW ? {} : "on"; // the grades and words of turns and rivers are looked at also while LATE_PARTS in trust.js holds them back; {} is what the page does today
globalThis.pokeyOpeners ??= process.env.LATE_NOW ? {} : "on"; // the same for FLOP_OPENERS
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.addEventListener ??= () => {};
Object.assign(document, { addEventListener() {}, documentElement: document.body, querySelector: () => null });

const extra = process.env.FLOPS;
const more = extra ? fs.readdirSync(extra).filter((f) => f.endsWith(".json") && !f.endsWith(".hands.json")).map((f) => JSON.parse(fs.readFileSync(path.join(extra, f)))) : [];
// The flops kept with the tests were solved with fewer sizes than the app now asks of a flop (js/menu.js). What they say is checked against them all the
// same, so they are given a made-up record of the full menu, unless they carry one of their own.
const FULL = { bet: [[0.33, 0.75], [0.5, 1], [0.75, 1.3]], raise: [[0.75], [0.75], [0.75]] };
more.forEach((x) => (x.betting ??= FULL));
const claimed = (raw) => {
  const b = raw[0] === 0x1f ? gunzipSync(raw) : raw;
  const n = b.readUInt32LE(0);
  const head = JSON.parse(b.subarray(4, 4 + n));
  if (head.betting) return b;
  const text = Buffer.from(JSON.stringify({ ...head, betting: FULL }));
  const len = Buffer.alloc(4);
  len.writeUInt32LE(text.length);
  return Buffer.concat([len, text, b.subarray(4 + n)]);
};
const plain = globalThis.fetch;
globalThis.fetch = async (u) => {
  const f = path.basename(String(u));
  if (f === "index.json" && String(u).includes("flops/")) {
    const list = entries(await (await plain(u)).json());
    return { ok: true, json: async () => [...list, ...more.filter((x) => !list.some((y) => y.id === x.id))] };
  }
  const own = more.find((x) => x.id + ".bin" === f);
  if (!own) return plain(u);
  const b = claimed(fs.readFileSync(path.join(extra, f)));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};

if (process.env.LISTED) (await import("../flops/listed.mjs")).listed(); // more pots on offer, see there
const web = new URL(process.env.WEB || "../../web/js/", import.meta.url);
export const load = (f) => import(new URL(f, web));
export const cards = await load("cards.js");
export const model = await load("model.js");
export const engine = await load("engine.js");
export const drills = await load("drills.js");
export const facts = await load("tutor-facts.js");
export const tutor = await load("tutor.js");
const show = await load("tutor-show.js");
export const stop = stopWorkers;

/** A decision by its stored key, the way a past hand is opened again. Solves the turn or river when it must. */
export const decision = (key, hole, seat) => drills.replay({ k: key, c: cards.parse(hole), p: seat });

/** What the page adds under a result (tutor.js explainInline), read from the source so it cannot drift. */
export const SHORT = JSON.parse(/const SHORT = (".*");/.exec(fs.readFileSync(new URL("tutor.js", web), "utf8"))[1]);

/** The exact messages the page sends for a first question. `inline` is the short explanation after a practice spot. */
export async function prompt(ctx, question, { inline = false } = {}) {
  const chat = new tutor.Chat(ctx);
  chat.turns.push({ role: "user", text: question });
  await chat.prepare();
  const drill = inline ? null : await tutor.drillTool(() => {});
  // The part about pictures and links comes last in the page too (Chat.answer); without it this is not what Claude gets.
  chat.help = await show.helpFor(ctx, chat.place);
  const messages = chat.messages(drill, inline ? SHORT : undefined);
  const tools = inline ? [] : chat.toolList(drill).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
  return { messages, tools, facts: chat.facts };
}

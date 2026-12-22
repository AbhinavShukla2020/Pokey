// The app's own tutor code running in Node: the real engine, the real library, the real chat object.
//   FLOPS=<folder> adds solved flops (id.bin with id.json, the entry for index.json) to the library.
import fs from "node:fs";
import path from "node:path";
import "../core/dom.mjs";
import { install, stopWorkers } from "../core/shim.mjs";

install();
globalThis.matchMedia ??= () => ({ matches: false, addEventListener() {} });
globalThis.addEventListener ??= () => {};
Object.assign(document, { addEventListener() {}, documentElement: document.body, querySelector: () => null });

const extra = process.env.FLOPS;
const more = extra ? fs.readdirSync(extra).filter((f) => f.endsWith(".json") && !f.endsWith(".hands.json")).map((f) => JSON.parse(fs.readFileSync(path.join(extra, f)))) : [];
const plain = globalThis.fetch;
globalThis.fetch = async (u) => {
  const f = path.basename(String(u));
  if (f === "index.json" && String(u).includes("flops/")) {
    const list = await (await plain(u)).json();
    return { ok: true, json: async () => [...list, ...more.filter((x) => !list.some((y) => y.id === x.id))] };
  }
  const own = more.find((x) => x.id + ".bin" === f);
  if (!own) return plain(u);
  const b = fs.readFileSync(path.join(extra, f));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
};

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
  const tools = inline ? [] : [...facts.toolsFor(chat.ctx), show.checkTool(chat, chat.turns.length), drill].filter(Boolean).map(({ name, description, inputSchema }) => ({ name, description, inputSchema }));
  return { messages, tools, facts: chat.facts };
}

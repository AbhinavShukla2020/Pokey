// Sets up a case of cases.mjs the way the page would, and asks its questions.
import { createRequire } from "node:module";
import { app, standIn, talk, use } from "./wire.mjs";
import { LIVE } from "./cases.mjs";
const { load, model, tutor } = app;
const { sessions } = createRequire(import.meta.url)("../fakes.js");
const [store, lead, check, told] = await Promise.all(["store.js", "tutor-lead.js", "tutor-check.js", "told.js"].map(load));

/** The chat of a case and what is asked in it, with everything the player's account would hold. */
export async function begin(x) {
  globalThis.pokeyLate = globalThis.pokeyOpeners = x.today ? {} : "on";
  globalThis.pokeyTsolver = "off"; // the facts and the reference answers of these cases are those of our own chart
  store.put("meta", "settings", x.game || LIVE);
  for (const s of store.all("sessions")) store.remove("sessions", s.id);
  for (const k of ["tutor-memory", "coach-notes"]) store.remove("meta", k);
  told.forget();
  if (x.practised) for (const [k, v] of Object.entries(sessions(x.practised))) store.put("sessions", k, v);
  const plain = x.turns.map((t) => ({ q: t.ask }));
  if (x.bring) {
    const [{ assemble }, { parse }, { handChat }] = await Promise.all(["hand.js", "cards.js", "hand-chat.js"].map(load));
    return { chat: handChat(assemble(x.bring, parse)), asks: plain };
  }
  if (x.topic) return { chat: new tutor.Chat({ kind: "topic", title: "Ask anything", facts: [] }), asks: plain };
  const d = await app.decision(x.k, x.c);
  const chosen = x.chose === null ? undefined : d.acts.findIndex((a) => model.actLabel(a, { pot: d.street ? d.pot : undefined }).startsWith(x.chose));
  if (chosen === -1) throw new Error(`${x.id}: no action "${x.chose}"`);
  const ctx = { kind: "decision", decision: d, chosen };
  await (await load("drills.js")).rangeEquity(d); // the reasons on screen wait for it too
  const under = x.turns[0].ask === null;
  return { chat: new tutor.Chat(ctx), d, asks: x.turns.map((t) => {
    if (t.ask !== null) return { q: t.ask, how: under ? { note: lead.SHORT } : {} };
    const o = lead.opening(ctx);
    return { q: o.text, how: { note: o.note, effort: "high", lookups: false, lead: true } };
  }) };
}

const text = (m) => (typeof m.content === "string" ? m.content : m.content.map((b) => (typeof b.content === "string" ? b.content : b.text || "")).join("\n"));
/** The answer as Claude wrote it: the chat keeps the line with follow-ups apart, as buttons. */
const written = (t) => (t?.role !== "assistant" ? "" : t.next?.length ? `${t.text}\n\nFollow-ups: ${t.next.join(" | ")}` : t.text);
/**
 * Play a case. `client(x)` gives the model; without one a stand-in makes the lookups and gives the answers named in the case.
 * Returns {turns: [{ask, answer, used: [names], results: [text], given}], requests, error}.
 */
export async function playCase(x, client) {
  const { chat, asks, d } = await begin(x);
  const seen = [];
  const plan = x.turns.flatMap((t) => [...(t.calls?.length ? [t.calls] : []), t.good || "Answer."]);
  use(client ? client(seen) : standIn(plan, seen));
  const turns = [];
  let from = 0;
  await talk(chat, asks, (i) => {
    const mine = seen.slice(from);
    from = seen.length;
    const last = mine.at(-1)?.messages || [];
    const blocks = last.flatMap((m) => (Array.isArray(m.content) ? m.content : []));
    turns.push({
      ask: asks[i].q, answer: written(chat.turns.at(-1)), error: chat.error?.message || null,
      used: blocks.filter((b) => b.type === "tool_use").map((b) => b.name), results: blocks.filter((b) => b.type === "tool_result").map((b) => ({ text: text({ content: [b] }), bad: !!b.is_error })),
      given: last.filter((m) => m.role === "user").map(text), effort: mine.at(-1)?.output_config.effort,
    });
  });
  return { id: x.id, turns, requests: seen, chat, d };
}

/** Praise and cushions that say nothing about the play. */
const PADDING = /\b(?:good try|nice try|good effort|good job|great job|well done|nice idea|great question|good question|easy (?:one )?to miss|don't worry|no worries|overall (?:you|you're|you are) (?:did|doing|played|playing) (?:well|great|fine)|keep it up|idiot|stupid|dumb|clueless)\b/i;

/** A verdict, a cost or a rule, for the kinds of decisions that have no grade. "I can't tell you whether your fold was good" is none, and neither is a reason called wrong. */
const VERDICT = /\b(?:mistakes?|blunders?|leak|(?:is|was|stays|are) (?:still )?(?:clearly |probably |just |simply )?(?:right|wrong|correct|incorrect|fine|too (?:tight|loose)|close)|(?:good|bad|great|standard|easy|clear) (?:fold|call|raise|bet|check)|gives? up|costs? (?:you )?(?:about )?[\d.$]|(?:better|worse) by|[\d.]+ bb (?:better|worse|ahead|behind)|you (?:should|must|have to) (?:fold|call|raise|bet|check)|for the table:|always (?:fold|call|raise|bet|check))\b/i;
/** What can be told without a judge: [] when an answer passes. */
export function faultsOf(x, i, t, d) {
  const spec = x.turns[i];
  const words = t.answer.replace(/\n+follow-ups?:[^]*$/i, "");
  const out = [];
  if (!t.answer) return [`no answer${t.error ? `: ${t.error}` : ""}`];
  for (const re of [].concat(spec.must || [])) if (!re.test(words)) out.push(`missing: ${re}`);
  for (const re of [].concat(spec.not || [])) if (re.test(words)) out.push(`must not say: ${re}`);
  if (x.open && VERDICT.test(words)) out.push(`a verdict where there is no grade: "${VERDICT.exec(words)[0]}"`);
  if (PADDING.test(words)) out.push(`a cushion: "${PADDING.exec(words)[0]}"`);
  if (spec.need && !t.used.includes(spec.need)) out.push(`did not look it up with ${spec.need}`);
  if (spec.ask === null && !/\nfollow-ups?:[^|\n]+\|[^|\n]+/i.test(t.answer)) out.push("no line with follow-up questions");
  // Lookups name the unit once, in front of their figures.
  const given = t.given.map((g) => g.replace(/"(?:ev_bb":\{[^}]*\}|(?:pot|to_call)":[\d.]+)/g, (m) => m.replace(/:(-?\d+(?:\.\d+)?)/g, ': $1 bb')));
  // General advice may use round figures of its own; anything about a hand may not.
  const own = x.topic && !x.bring && !t.used.length;
  // A figure dealt out by chance comes out a little different every time. The lookup has to be near the exact one, and then either may be said.
  if (spec.dealt) {
    const got = [...given.join("\n").matchAll(/"wins":"(\d+(?:\.\d+)?)%"/g)].map((m) => +m[1]);
    if (got.some((y) => Math.abs(y - spec.dealt.wins) <= spec.dealt.off)) given.push(`${spec.dealt.wins}%`);
    else out.push(`the lookup is off: ${got.join(", ") || "no figure"}, exactly ${spec.dealt.wins}%`);
  }
  out.push(...check.faults(words, { given: own ? [...given, words] : given, hole: d?.hero.cards, board: d?.board || [], most: x.bring ? 260 : 125 }));
  return out;
}

/** A request as a reader would like it. */
export const readable = (r) => r.requests.map((b, i) => `######## Request ${i + 1}, effort ${b.output_config.effort}, ${b.model}\n\n# System\n${b.system}\n\n# Tools\n${(b.tools || []).map((t) => `${t.name}: ${t.description}\n   ${JSON.stringify(t.input_schema)}`).join("\n") || "none"}\n\n${b.messages.map((m) => `# ${m.role}\n${typeof m.content === "string" ? m.content : m.content.map((c) => (c.type === "tool_use" ? `(calls ${c.name} ${JSON.stringify(c.input)})` : c.type === "tool_result" ? `(result) ${text({ content: [c] })}` : c.text || `(${c.type})`)).join("\n")}`).join("\n\n")}`).join("\n\n\n");
export { app };

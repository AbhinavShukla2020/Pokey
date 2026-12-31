// Tools that belong to no single decision: the player's own results, and a hand told in words. Every chat has them, so
// that "what should I work on" and "I had AQ last night" get the app's figures and not a guess. No page elements.
import { SEATS } from "./model.js";
import { parse } from "./cards.js";
import * as store from "./store.js";
import { analyse, analysisFacts, flatten } from "./leaks.js";
import { reasoning, reasoningFacts } from "./reasoning.js";
import { plans, plansFor, spotOf } from "./playbook.js";

const nap = (ms) => new Promise((r) => setTimeout(r, ms));
const PATIENCE = 70000; // how long an answer waits for a hand to be solved

export function resultsTool(chat) {
  // A chat that began at a habit has these lines in its facts already.
  if (chat.facts?.some((f) => /^\d[\d,]* answered spots? in total/.test(f))) return null;
  return {
    name: "my_results",
    description: "What the player's own practice shows: score, proven leaks, which kind of wrong reasoning comes back, early signs, results by street, seat and drill, and the costliest mistakes. Call it for \"what should I work on\", \"what are my leaks\", \"am I getting better\" and before you say anything about their habits. It says itself when there are too few hands to conclude anything.",
    inputSchema: { type: "object", properties: {} },
    execute() {
      const a = analyse(store.all("sessions"));
      if (!a.hands) return { results: [], note: "No practice answers yet, so nothing is known about this player's habits. Say so, name no weakness, and suggest what to practise first." };
      return { results: [...analysisFacts(a), ...reasoningFacts(reasoning(flatten(store.all("sessions"))))] };
    },
  };
}

const ACTION = { type: "object", properties: {
  street: { type: "string", enum: ["preflop", "flop", "turn", "river"] }, seat: { type: "string" },
  action: { type: "string", enum: ["fold", "check", "call", "bet", "raise", "all-in"] }, to: { type: "number", description: "For a bet or raise: the player's total on that street." },
}, required: ["street", "seat", "action"] };

/** `wait` for tests. */
export function handTool(chat, { wait = PATIENCE } = {}) {
  if (chat.versions) return null; // a brought hand has what_if
  let used = 0;
  return {
    name: "work_out_hand",
    description: `Work out a hand the player tells in words: the app checks it against the rules, solves every decision the player had and returns facts for each, with how exact they are. Use it when the player describes a hand with their cards and the betting; not for general questions, and not for the hand in the facts. A flop with two players can take a minute. Seats: 8 players SB BB UTG UTG1 LJ HJ CO BTN; 7 without UTG1; 6 SB BB UTG HJ CO BTN. Fill gaps with the likeliest reading and list each one under \`assumed\`: 8 players live and 6 online, a seat that fits the story, suits that fit. Then tell the player what you assumed. The app knows no straddle, ante or bomb pot: with one, say that the solver was not trained on it and do not call this; a straddle is not a raise. If their cards are missing, ask instead of calling this.`,
    inputSchema: { type: "object", properties: {
      players: { type: "integer", description: "2 to 8, dealt in." },
      stakes: { type: "object", description: 'Like {"sb": 1, "bb": 2, "currency": "$", "live": true}. Leave out when bets are in bb.', properties: { sb: { type: "number" }, bb: { type: "number" }, currency: { type: "string" }, live: { type: "boolean" } } },
      unit: { type: "string", enum: ["$", "bb"], description: "What the amounts are in." },
      hero: { type: "string", description: "The player's seat." },
      cards: { type: "string", description: "AhKd, or AKs, AKo, 77 when suits were not given." },
      stacks: { type: "object", description: 'At the start: {"all": 300} or by seat. Leave out when not said.' },
      board: { type: "string", description: "Every card dealt so far, like Kd8c5h2s, or empty." },
      actions: { type: "array", items: ACTION, description: "In order. Folds before the flop may be left out. End with what the player did; if they ask what to do now, end with the action before theirs and set `asks`." },
      asks: { type: "boolean", description: "True when the player has not acted yet and wants to know what to do." },
      assumed: { type: "array", items: { type: "string" } },
    }, required: ["players", "unit", "hero", "cards", "actions"] },
    async execute(o) {
      if (++used > 3) throw new Error("Three tries are enough. Answer with what you have and call it judgement.");
      const { assemble, follow } = await import("./hand.js");
      const { HandSolve, handFacts } = await import("./hand-solve.js");
      const { stakes, ...rest } = o;
      let hand;
      try {
        hand = assemble({ ...rest, stakes: stakes?.bb ? { currency: "$", live: true, ...stakes } : null }, parse);
      } catch (e) {
        throw new Error(`The hand does not fit together: ${e.message} Correct it and call again, or ask the player.`);
      }
      const now = follow(hand);
      if (o.asks) {
        const l = now.legal;
        if (!l || l.seat !== hand.hero) throw new Error(`It is not the player's turn at the end of this story${l ? `: ${SEATS[hand.n][l.seat]} is to act` : ""}. Correct the actions.`);
        // The solver grades what was done, so an open decision is asked with the plainest action and that is said.
        hand = { ...hand, acts: [...hand.acts, l.toCall > 0 || l.canFold ? "c" : "x"] };
      }
      const solve = new HandSolve(hand, () => {
        if (!chat.live || !solve.busy) return;
        chat.live.status = `Working out your hand. ${solve.busy}`;
        chat.tell();
      });
      await Promise.race([solve.run(), nap(wait)]);
      const over = solve.over;
      if (!over) solve.stop();
      chat.told = o.asks ? { ...hand, acts: hand.acts.slice(0, -1) } : hand; // the screen offers to put it on the table
      return {
        facts: handFacts(hand, solve), ...(o.asks && { note: `The last action, ${hand.acts.at(-1) === "c" ? "a call" : "a check"} by the player, action ${hand.acts.length}, was put in by the app so that the open decision could be solved. The player has not done it: ignore its grade and read the shares.` }),
        ...(!over && { unfinished: "Not every decision was solved in time. Say so. The player can put the hand on the table to see the rest." }),
      };
    },
  };
}
/** The player's own plans (playbook.js), with what the app's check found. Only for who has some. */
export function playbookTool() {
  if (!plans().length) return null;
  return {
    name: "my_playbook",
    description: "The player's own playbook: their plans for spots after the flop, each with what the app's check found. Call it for \"is my plan any good\", \"what is my plan for\", or when a plan of theirs bears on the question. A plan that was not checked is neither right nor wrong: say it is untested. A note about opponents is the player's opinion.",
    inputSchema: { type: "object", properties: {} },
    async execute() {
      const { planFacts } = await import("./playbook-check.js");
      const l = plans();
      return { plans: l.slice(0, 20).map(planFacts), ...(l.length > 20 && { more: l.length - 20 }) };
    },
  };
}
/** For the first message about a hand: the plan the player has for that very spot. */
export async function planLines(d) {
  const [p] = plansFor(spotOf(d));
  return p ? [`The player has a plan of their own for this spot. ${(await import("./playbook-check.js")).planFacts(p)} Hold the hand against it where that helps, and say so plainly when the plan is wrong for this hand.`] : [];
}
export const playerTools = (chat) => [resultsTool(chat), handTool(chat), playbookTool()].filter(Boolean);

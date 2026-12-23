// Every picture and link the tutor can place, in every state, drawn from the real solver with made-up answers.
// Served by gallery.mjs. ?only=range,odds shows some kinds, ?w=356 sets the column width, #stream plays them being written.
import { h, fill } from "./js/util.js";
import { COMBOS, combo, parse, read } from "./js/cards.js";
import { preflopDecision } from "./js/model.js";
import { preflop } from "./js/engine.js";
import { libraryIndex, openFlop } from "./js/tree.js";
import { Chat } from "./js/tutor.js";
import { render } from "./js/tutor-show.js";
import * as store from "./js/store.js";

const q = new URLSearchParams(location.search);

/** Decisions to talk about, built the way practice builds them. */
export async function decisions(all) {
  const pre = async (line, cards, title) => preflopDecision(await preflop(line, { players: 6 }), line, parse(cards), { title, drill: "bb-defend" });
  const ix = (await libraryIndex())[0];
  const tree = await openFlop(ix.id);
  const post = async (steps, kind) => {
    const v = await tree.node(steps);
    // A hand of this kind that the solver gets here with most.
    const c = [...v.hands.keys()].filter((c) => read(COMBOS[c], v.board).cat === kind).sort((x, y) => v.reach[v.player][y] - v.reach[v.player][x])[0];
    const cs = [...COMBOS[c]].reverse();
    const x = v.at(combo(...cs));
    const names = ["BB", "BTN"];
    const said = ["BTN raises to 2.5", "BB raises to 11", "BTN raises to 24", "BB calls", `Flop ${ix.board.match(/../g).join(" ")}`];
    for (let i = 0; i < steps.length; i++) {
      if (typeof steps[i] === "string") said.push(`Turn ${steps[i]}`);
      else {
        const n = await tree.node(steps.slice(0, i));
        const a = n.acts[steps[i]];
        said.push(`${names[n.player]} ${{ x: "checks", b: "bets " + a.to, c: "calls", f: "folds", r: "raises to " + a.to }[a.t]}`);
      }
    }
    return {
      key: `${ix.id}|${steps.join(".")}`, flop: ix.id, tree, steps, drill: "vs-cbet", title: `${names[v.player]} vs ${names[1 - v.player]}, ${ix.pot_type}`, street: v.street, board: v.board, pot: v.pot, toCall: v.toCall,
      history: said, seats: names.map((name, p) => ({ name, stack: v.stacks[p], bet: v.bets[p], button: p === 1 })), hero: { seat: v.player, cards: cs }, acts: v.acts, view: v, freq: x.freq, ev: x.ev,
    };
  };
  return {
    "Preflop: BB against a BTN open, A5s": await pre(["f", "f", "f", "r2.5", "f"], "Ah5h", "BB facing a BTN raise"),
    "Flop: facing a bet": await post([0, 1], "second pair"),
    "Turn: first to act": await post([0, 1, 1, "Th"], "top pair"),
    ...(all && { "Flop: checked to": await post([0], "top pair") }),
  };
}

const EACH = {
  "Preflop: BB against a BTN open, A5s": [
    '[[range]]', '[[range who=them]]', '[[range hand="QQ+, AKs, AKo"]]', '[[range who=CO line="f f r2.5"]]', '[[range line="f f r2.5" stack=40]]', '[[range range="22+, A2s+, KTs+, QTs+, JTs, ATo+, KJo+" label="Loose caller"]]',
    '[[ranges]]', '[[makeup]]', '[[makeup who=them]]', '[[plays]]', '[[hand]]', '[[hand hand="A5s, A4s, A9o, KQs"]]', '[[equity a=me b=them]]', '[[equity a="QQ+, AKs" b="22+, A2s+, KTs+" label="Loose caller"]]', '[[odds]]', '[[odds pot=10 bet=75%]]', '[[line]]',
    '[[example kind=opposite]]', '[[example kind=similar]]', '[[example kind=close]]', '[[example drill=open]]', '[[study]]', '[[drill id=bb-defend]]', '[[drill hero=BB villain="CO, BTN" street=preflop spots=vs_open name="Defend against steals"]]', '[[lesson id=blinds]]', '[[past]]',
  ],
  "Flop: facing a bet": [
    '[[range]]', '[[range who=them]]', '[[range hand="flush draws"]]', '[[range then="call; Th"]]', '[[range then="call; 2c"]]', '[[ranges]]', '[[ranges b="QQ+, AKs, AKo, AQs" label="Tight player"]]', '[[makeup]]', '[[plays]]', '[[hand]]', '[[hand hand="QhQs, JJ, AQs, A5s, top pair"]]',
    '[[nextcard]]', '[[nextcard what=strategy]]', '[[equity]]', '[[equity a="AhAc" b="KsKc" board="Kd8c5h"]]', '[[odds]]', '[[line]]', '[[example kind=opposite]]', '[[example kind=call]]', '[[example kind=bluff]]', '[[example kind=fold]]', '[[example kind=similar]]', '[[study then="call"]]', '[[solve then="call; 2c"]]', '[[solve]]',
  ],
  "Turn: first to act": ['[[range]]', '[[makeup]]', '[[nextcard]]', '[[line]]', '[[solve then="check; check; 2c"]]', '[[solve board="Ah Kd 7c 2s 9h" pot=20 stack=60 oop="22+, ATs+, KTs+, AJo+" ip="77+, A9s+, KJs+, AQo+"]]'],
};
/** The button checked to on the stored flop. */
const ahead1 = async () => (await decisions(true))["Flop: checked to"];
const BROKEN = ['[[range who=XX]]', '[[hand hand="banana"]]', '[[range flop="Ah Kh Qh"]]', '[[lesson id=nothing]]', '[[range line="z z z"]]', '[[nonsense x=1]]', '[[range who=', '[[range who=<img src=x onerror=alert(1)> hand="<script>alert(1)</script>" range="AA" label="<b>bold</b>"]]'];

if (document.getElementById("all")) {
  await store.open();
  const only = q.get("only")?.split(",");
  const all = document.getElementById("all");
  const root = document.documentElement;
  if (q.get("w")) root.style.setProperty("--w", q.get("w") + "px");
  const wanted = (m) => !only || only.includes(/\w+/.exec(m)[0]);
  const chats = [];
  const draw = (state) => {
    fill(all);
    for (const { name, chat, list } of chats) {
      const l = list.filter(wanted);
      if (l.length) all.append(h("h2", name));
      for (const m of l) {
        // The words around a marker belong to it in no other way than by place.
        const box = h("div.say");
        all.append(h("section", h("code", m), box));
        const text = `Before the picture.\n\n${m}\n\nAfter the picture.`;
        const o = { chat, index: 0 };
        if (state === "wait") box.append(render(text.slice(0, text.indexOf(m) + m.indexOf(" ") + (m.includes(" ") ? 1 : m.length - 1)) + (m.includes(" ") ? "" : " "), { ...o, live: true }));
        else if (state === "stream") {
          const el = render("", { ...o, live: true });
          box.append(el);
          let i = 0;
          const t = setInterval(() => (render(text.slice(0, (i += 2)), { ...o, live: i < text.length, into: el }), i >= text.length && clearInterval(t)), 30);
        } else box.append(render(text, o));
      }
    }
  };
  const ds = await decisions();
  for (const [name, list] of Object.entries(EACH)) chats.push({ name, list, chat: new Chat({ kind: "decision", decision: ds[name], chosen: 0 }) });
  chats.push({ name: "Cannot be drawn", list: BROKEN, chat: chats[1].chat }, { name: "No hand in the chat", list: ['[[range who=them]]', '[[range line="f f r2.5" who=CO]]', '[[plays flop="king-high" then="check"]]', '[[odds]]'], chat: new Chat({ kind: "topic", title: "A topic", facts: [] }) });
  // These grow as they are worked out, so their height is not one of those kept beforehand.
  const ahead = { "Flop: facing a bet": ['[[plan]]', '[[whatif]]', '[[whatif change=size]]', '[[against]]'], "Flop: checked to": ['[[plan]]', '[[whatif change=seat]]', '[[whatif change=stack]]'], "Turn: first to act": ['[[plan]]', '[[whatif change=kicker]]'] };
  for (const [name, list] of Object.entries(ahead)) chats.push({ name: `Ahead. ${name}`, list, chat: new Chat({ kind: "decision", decision: ds[name] || (await ahead1()), chosen: 0 }) });
  chats.forEach((c) => c.chat.turns.push({ role: "assistant", text: "" }));
  const b = (t, f) => h("button.btn.small", { type: "button", onclick: f }, t);
  fill(document.getElementById("set"), b("Drawn", () => draw()), b("Waiting", () => draw("wait")), b("Being written", () => draw("stream")),
    b("Light", () => (root.dataset.theme = "light")), b("Dark", () => (root.dataset.theme = "dark")), ...[326, 356, 388, 640].map((w) => b(`${w} px`, () => root.style.setProperty("--w", w + "px"))));
  draw(location.hash.slice(1));
  window.gallery = { chats, draw, EACH };
}

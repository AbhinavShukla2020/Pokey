// The front page of Study: a search, what was open last, the way through a hand (the pot, the flop, then street by street), and every other page as a door.
//   show(el, opt, ctx)   ctx.open(mode, options) as for the pages behind it (study.js)
// A new page of Study needs a line in doors() and nothing else here; the search then finds it. A door has the name its page has.
import { h, fill, ago } from "./util.js";
import { RANKS, face, flopLabel, parse, prettyAll, rank } from "./cards.js";
import { go, icon } from "./app.js";
import { cardRow } from "./table.js";
import { libraryIndex } from "./tree.js";
import { settings } from "./settings.js";
import { FACETS, resolve, seatNames, seg } from "./study-kit.js";
import { handFinder, recentSpots, savedSpots } from "./study-saved.js";
import { spotNotes } from "./spot-note.js";
import { byWords, findFlops, findSpots, heard, potName, potsOf, read } from "./study-find.js";
import { multiIndex } from "./multiway-lib.js";

function styles() {
  if (document.querySelector('link[href$="css/study-front.css"]')) return null;
  return new Promise((done) => document.head.append(h("link", { rel: "stylesheet", href: new URL("../css/study-front.css", import.meta.url).href, onload: done, onerror: done })));
}

/** Kept while this visit lasts: the search, the pot and the ranks that are picked. */
const at = { q: "", kind: "raised pot", a: "BTN", b: "BB", note: "", ranks: [], all: false };
const KINDS = [["raised pot", "Raised"], ["3-bet pot", "3-bet"], ["4-bet pot", "4-bet"]];
const SEAT_ORDER = ["UTG", "HJ", "CO", "BTN", "SB", "BB"];
const FLOPS = 12; // so many stand under the ranks before all are asked for
/** Flops to begin with: unlike each other, and met often. */
const FIRST = [[12, 5, 0], [11, 5, 0], [10, 9, 4], [7, 6, 5], [6, 6, 1], [12, 11, 3]];

/** All pages, in groups: {name, text, find: words a player may search by, go}. */
const doors = (open) => [
  ["Before the flop", [
    { name: "Preflop", text: "Every seat and every hand, 2 to 8 players", find: "charts chart range before open raise 3-bet 4-bet limp quiz", go: () => open("preflop") },
    { name: "Opening hands on one page", text: "Four seats to learn by heart", find: "chart sheet print memorise memorize", go: () => go("opening", { from: "study" }) },
    { name: "Every seat on one chart", text: "From where each hand is a raise, and against whom the big blind plays it", find: "position compare seats blind defend defence utg button table", go: () => open("preflop", { seats: "open" }) },
    { name: "My own chart", text: "Paint your ranges, print them, see where ours differ", find: "custom range edit print save simplify paint personal", go: () => open("preflop", { mine: true }) },
  ]],
  ["What many flops have in common", [
    { name: "Solved flops", text: "All flops of one pot, and how often they are bet", find: "list library compare report aggregate texture", go: () => open("flops", { list: true }) },
    { name: "Find a pattern", text: "Which flops are bet often, big, or hardly at all", find: "rule texture filter", go: () => open("flops", { find: true }) },
    { name: "Facing a bet", text: "Fold, call and raise against each size", find: "defend defence big blind answer check-raise", go: () => open("flops", { facing: true }) },
    { name: "What each hand does", text: "Top pair, draws, nothing: who bets and who checks", find: "by hand kinds value bluff", go: () => open("flops", { hands: true }) },
    { name: "Compare the seats", text: "The same flop after an early and a late raise", find: "by seat position openers utg button", go: () => open("flops", { seats: true }) },
    { name: "Kinds of board", text: "Which flops the raiser bets, 3-bet pots too", find: "texture high card paired monotone 3-bet cbet", go: () => open("flops", { boards: true }) },
    { name: "Turn cards", text: "Which turns the raiser bets again", find: "barrel next card runouts second", go: () => open("flops", { turns: true }) },
    { name: "River cards", text: "Whom each river helps, after a checked or a bet turn", find: "last card runouts scare flush completes", go: () => open("flops", { rivers: true }) },
  ]],
  ["Other pots and your own", [
    { name: "Multiway", text: "Three and four players in the pot", find: "three-way callers live crowd several", go: () => open("multi") },
    { name: "Custom solver", text: "Any turn or river, with the hands and bets you choose", find: "solve board own river", go: () => open("solver") },
    { name: "Open a hand you played", text: "Straight to the decision that mattered most", find: "my hands history import", go: () => handFinder((x) => open(x.mode, x)) },
    { name: "My playbook", text: "Your plans, checked against the solver", find: "plan notes rules", go: () => go("playbook") },
  ]],
];

export async function show(el, opt, ctx) {
  await styles();
  const open = ctx.open;
  const groups = doors(open);
  const pages = groups.flatMap(([, l]) => l);
  let ix = null; // the stored flops, a moment after the page
  let multi = [];
  const row = (name, text, onclick, lead, cls = "") => h("li", h("button.sf-row" + cls, { type: "button", onclick }, lead, h("span", h("b", name), text && h("small", text)), icon("next")));
  const visit = (x) => open(x.opts.mode || "preflop", { ...structuredClone(x.opts), was: x.sub });

  /* what was open last */
  const seen = recentSpots();
  const mine = savedSpots();
  const notes = spotNotes();
  const last = (seen.length > 0 || mine.length > 0 || notes.length > 0) && h("section.sf-last", { "aria-label": "Opened last" },
    seen[0] && h("ul.sf-rows", row(seen[0].name, seen[0].sub, () => visit(seen[0]), h("span.sf-tag", "Go on"), ".sf-on")),
    (seen.length > 1 || mine.length > 0 || notes.length > 0) && h("div.sf-chips", seen.slice(1, 4).map((x) => h("button.chip-btn", { type: "button", title: x.sub, onclick: () => visit(x) }, h("span", x.name))),
      mine.length > 0 && h("button.chip-btn.sf-kept", { type: "button", "aria-expanded": "false", onclick: (e) => { const on = savedAt.hidden; savedAt.hidden = !on; e.currentTarget.setAttribute("aria-expanded", String(on)); } }, `Saved, ${mine.length}`),
      notes.length > 0 && h("button.chip-btn.sf-kept.sf-note", { type: "button", "aria-expanded": "false", onclick: (e) => { const on = notesAt.hidden; notesAt.hidden = !on; e.currentTarget.setAttribute("aria-expanded", String(on)); } }, `Your notes, ${notes.length}`)));
  const notesAt = h("ul.sf-rows.sf-saved", { hidden: true, "aria-label": "Your notes" }, notes.map((x) => row(x.name, x.text, () => visit(x))));
  const savedAt = h("ul.sf-rows.sf-saved", { hidden: true, "aria-label": "Saved spots" }, mine.map((x) => row(x.name, x.sub, () => visit(x))));

  /* the way through a hand */
  const pot = h("div.sf-pot");
  const flop = h("div.sf-flop");
  const kindOf = (p) => p.pot_type === at.kind;
  function drawPot(focus) {
    const pots = potsOf(ix).filter((p) => p.seats.length === 2);
    const mineKind = pots.filter(kindOf);
    if (!mineKind.length) return;
    const bySeat = (l) => [...new Set(l)].sort((x, y) => SEAT_ORDER.indexOf(x) - SEAT_ORDER.indexOf(y));
    const firsts = bySeat(mineKind.map((p) => p.seats[0]));
    if (!firsts.includes(at.a)) at.a = firsts.includes("BTN") ? "BTN" : firsts.at(-1);
    const seconds = bySeat(mineKind.filter((p) => p.seats[0] === at.a).map((p) => p.seats[1]));
    if (!seconds.includes(at.b)) at.b = seconds.includes("BB") ? "BB" : seconds.at(-1);
    const these = mineKind.filter((p) => p.seats[0] === at.a && p.seats[1] === at.b);
    const now = these.find((p) => p.note === at.note) || these[0];
    const pick = (key) => (v) => ((at[key] = v), (at.all = false), drawPot(key));
    const line = (key, label, l) => h("div.sf-line", { "data-line": key }, h("span", label), seg(l, at[key], pick(key), label));
    const [first, second] = at.kind === "raised pot" ? ["Raises", "Calls"] : at.kind === "3-bet pot" ? ["Raises", "3-bets"] : ["4-bets", "Calls"];
    fill(pot, line("kind", "Pot", KINDS.filter(([k]) => pots.some((p) => p.pot_type === k))), line("a", first, firsts.map((x) => [x, x])), line("b", second, seconds.map((x) => [x, x])),
      these.length > 1 && line("note", "Size", these.map((p) => [p.note, p.note ? p.note[0].toUpperCase() + p.note.slice(1) : `Usual, ${raiseOf(p)} bb`])));
    if (focus) pot.querySelector(`[data-line=${focus}] [aria-pressed=true]`)?.focus({ preventScroll: true });
    drawFlop(now);
  }
  const raiseOf = (p) => p.line.find((t) => /^r/.test(t))?.slice(1);
  function drawFlop(p) {
    const cards = (x) => (x.cards ||= parse(x.board));
    const has = (x, l) => { const r = cards(x).map(rank); return l.every((k) => { const i = r.indexOf(k); if (i >= 0) r.splice(i, 1); return i >= 0; }); };
    const hits = p.list.filter((x) => has(x, at.ranks)).sort((x, y) => { const s = (z) => cards(z).map(rank).sort((m, n) => n - m).reduce((t, r) => t * 13 + r, 0); return s(y) - s(x); });
    const start = FIRST.map((r) => p.list.find((x) => has(x, r))).filter(Boolean);
    const some = at.ranks.length ? hits : [...start, ...p.list.filter((x) => !start.includes(x))].slice(0, 6);
    const shown = at.all ? some : some.slice(0, FLOPS);
    const key = (r) => {
      const n = at.ranks.filter((x) => x === r).length;
      const more = at.ranks.length < 3 && p.list.some((x) => has(x, [...at.ranks, r]));
      return h("button", { type: "button", "aria-pressed": String(n > 0), "aria-label": `${face(r * 4)}${n > 1 ? `, ${n} times` : ""}`, disabled: !n && !more, "data-rank": RANKS[r],
        // A second tap takes a pair where there is one, the next lets go again.
        onclick: () => { at.ranks = more ? [...at.ranks, r] : at.ranks.filter((x) => x !== r); at.all = false; drawFlop(p); flop.querySelector(`[data-rank="${RANKS[r]}"]`)?.focus({ preventScroll: true }); } }, face(r * 4), n > 1 && h("small", `×${n}`));
    };
    const say = at.ranks.length ? `${hits.length} ${hits.length === 1 ? "flop" : "flops"} with ${at.ranks.map((r) => face(r * 4)).join(" ")}` : "Pick ranks, or start with one of these";
    fill(flop, h("div.sf-ranks", { role: "group", "aria-label": "Ranks on the flop" }, Array.from({ length: 13 }, (_, i) => key(12 - i))),
      h("div.sf-under", h("p.soft", { role: "status" }, say), at.ranks.length > 0 && h("button.btn.quiet.small", { type: "button", onclick: () => ((at.ranks = []), (at.all = false), drawFlop(p)) }, "Clear")),
      h("div.sf-flops", shown.map((x) => h("button.flop-btn", { type: "button", "aria-label": `${prettyAll(cards(x))}, ${flopLabel(cards(x))}`, onclick: () => open("flops", { id: x.id }) }, h("span.baize", cardRow(cards(x)))))),
      h("div.wrap", some.length > shown.length && h("button.btn.small", { type: "button", onclick: () => ((at.all = true), drawFlop(p)) }, `Show all ${some.length}`),
        h("button.btn.small", { type: "button", onclick: () => open("flops", { list: true, match: p.match }) }, `Solved flops, ${p.list.length}`),
        h("button.btn.small", { type: "button", onclick: () => open("preflop", { line: p.line, players: p.players, stack: p.depth, at: p.line.findIndex((t) => /^r/.test(t)) }) }, "Preflop")));
  }
  const walk = h("section.sf-walk", h("h2", "Walk through a hand"), h("p.soft", "Choose the pot, then a flop. From there you go on card by card, with what both players do."), pot, flop);

  /* every other page */
  const rest = h("div.sf-doors", groups.map(([t, l]) => h("section", h("h2", t), h("ul.sf-rows", l.map((d) => row(d.name, d.text, d.go))))));

  /* the search */
  const note = h("p.sf-heard.soft", { role: "status" });
  const hits = h("div.sf-hits", { hidden: true });
  const front = h("div.sf-front", h("div.sf-main", last, savedAt, notesAt, walk), rest);
  const find = h("input", { type: "search", placeholder: "K72 rainbow, button vs big blind", "aria-label": "Search in Study", autocomplete: "off", autocapitalize: "off", spellcheck: "false", enterkeyhint: "search", value: at.q, oninput: () => ((at.q = find.value), search()),
    onkeydown: (e) => { if (e.key === "Enter") hits.querySelector(".sf-row")?.click(); } });
  const seats = () => (seatNames(settings().seats)?.length >= 6 ? settings().seats : 6);
  const flopRow = ({ x, p }) => row(flopLabel(x.cards ||= parse(x.board)).replace(/^./, (c) => c.toUpperCase()), potName(p), () => open("flops", { id: x.id, ...(asked.hand !== null && { k: asked.hand }) }), h("span.sf-cards", cardRow(x.cards, { small: true })), ".sf-flopped");
  let asked = read("");
  function search() {
    const o = (asked = read(at.q));
    const typed = at.q.trim().length > 0;
    front.hidden = typed;
    hits.hidden = !typed;
    if (!typed) return void ((note.textContent = ""), fill(hits));
    const group = (t, l) => l.length > 0 && h("section", h("h2", t), h("ul.sf-rows", l));
    const kept = [...mine, ...seen.filter((x) => !mine.some((y) => y.name === x.name))];
    const words = byWords(at.q, pages);
    const spots = findSpots(o, seats());
    const twin = (k) => (k % 13) * 13 + Math.floor(k / 13); // the same two ranks, suited
    const asks = o.hand === null ? [[null, ""]] : o.loose ? [[twin(o.hand), `${o.handSay}s`], [o.hand, `${o.handSay}o`]] : [[o.hand, o.handSay]];
    const toSpot = async (x, k) => open("preflop", { line: await resolve(x.line, { players: x.players, stack: x.stack }), players: x.players, stack: x.stack, ...(k !== null && { k }) });
    const f = ix ? findFlops(o, ix) : { flops: [], more: [], miss: null, near: [] };
    const looks = (tex) => tex.map((k) => FACETS.flatMap(([, l]) => l).find((y) => y[0] === k)[1].toLowerCase()).join(", ");
    const crowd = o.seats.length > 2 || /multi|three.?way|3.?way/i.test(at.q) ? multi.filter((x) => x.live > 2 && o.seats.every((s) => x.names.includes(s)) && (!o.ranks || parse(x.board).map(rank).sort((a, b) => b - a).join() === o.ranks.join())).slice(0, 6) : [];
    const list = [
      group("Flops", f.flops.map(flopRow)),
      f.miss && h("p.sf-miss", `${o.board ? prettyAll(o.board) : o.ranks.map((r) => face(r * 4)).join(" ")}${o.looks.length ? `, ${looks(o.looks)},` : ""} is not solved for ${potName(f.miss)}. The closest that are:`),
      group("Close to it", f.near.map(flopRow)),
      group("Before the flop", spots.flatMap((x) => asks.map(([k, t]) => [x, k, t])).map(([x, k, t]) => row(`${x.name}${t && `, ${t}`}`, `${x.players} ${x.players === 2 ? "players" : "seats"}, ${x.stack} bb`, () => toSpot(x, k)))),
      group("All flops of a pot", f.more.map(({ p, tex, n }) => row(potName(p), `${n} solved ${n === 1 ? "flop" : "flops"}${tex.length ? `, ${looks(tex)}` : ""}`, () => open("flops", { list: true, match: p.match, tex: [...tex] })))),
      group("Three or more players", crowd.map((x) => row(x.title, flopLabel(parse(x.board)), () => open("multi", { id: x.id }), h("span.sf-cards", cardRow(parse(x.board), { small: true })), ".sf-flopped"))),
      group("Pages", words.map((d) => row(d.name, d.text, d.go))),
      group("Yours", byWords(at.q, kept).slice(0, 5).map((x) => row(x.name, x.sub, () => visit(x), null))),
    ].filter(Boolean);
    const extra = o.any && o.rest.length && !words.length ? ` Not understood: ${o.rest.join(" ")}.` : "";
    note.textContent = o.any && heard(o) ? `Read as ${heard(o)}.${extra}` : "";
    fill(hits, list.length ? list : !ix && o.any ? h("p.soft", "Looking through the solved flops") : h("div.sf-none", h("h2", "Nothing found"), h("p.soft", "Name a flop and two seats, such as \"A85 two-tone, CO vs BB\", a hand, such as \"A5s button\", or a page, such as \"turn cards\".")));
  }
  fill(el, h("div.sf", h("div.sf-find", find, note), hits, front));
  search();
  const [flops, pots] = await Promise.allSettled([libraryIndex(), multiIndex()]);
  if (!el.isConnected) return null;
  multi = pots.value || [];
  if (flops.value?.length) {
    ix = flops.value.map((x) => ({ ...x }));
    drawPot();
  } else walk.hidden = true;
  if (at.q) search();
  return null;
}

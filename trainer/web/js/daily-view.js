// The daily challenge: ten hands for one day, the same for everybody. The lists are written weeks ahead by daily-ten.mjs into data/day/ and never change afterwards, so every device and every version
// of the app has the same ten on one day.
//
// A day is the player's own: it begins at midnight where they are. A run belongs to the day it was begun on.
// One document for each day: meta/ten-<YYYY-MM-DD>, {id, kind: "ten", v: 1, day, code, what: "all", start, end?, hands: as in a challenge (challenge-view.js)}. In no average and no streak.
//
// With an account the answers go to the server when the tenth is given, and only then does it hand out those of the others (server/src/daily.js). They are not stored on this side.
// practice.js opens it (mode "daily10") and lends its words; the hands and the rows of a result are those of challenge-view.js.
import { day, h, fill, toast, troubleSay } from "./util.js";
import { go, icon } from "./app.js";
import * as store from "./store.js";
import { LENGTH, compare, picksOf, unpack } from "./challenge.js";
import { isHardHand, openHand } from "./challenge-deal.js";
import { btn, copyBox, handRow, many, runHands, saver, styles } from "./challenge-view.js";
import { online } from "./challenge-card.js";
import { readStreet } from "./late-ready.js";

/* ---------- the lists and the results ---------- */

const get = (f) => fetch(new URL(`../${f}`, import.meta.url)).then((r) => (r.ok ? r.json() : r.status === 404 ? null : Promise.reject(new Error("The hands could not be loaded. Check your connection and try again."))));
/** A file asked for once; again after it failed. */
const asked = new Map();
const once = (f) => {
  if (!asked.has(f)) {
    asked.set(f, get(f));
    asked.get(f).catch(() => asked.delete(f));
  }
  return asked.get(f);
};
/** The file of a day. The hosted copy has many days in one, and its page says which: [[first day, last day, file]] (pack.mjs). */
async function fileOf(d) {
  const kit = globalThis.window?.pokeyData;
  if (!kit) return (await once("data/day/index.json"))?.days.includes(d) ? once(`data/day/${d}.json`) : null;
  const at = kit.day?.find(([from, to]) => from <= d && d <= to);
  return at ? (await once(at[2]))?.[d] : null;
}
const had = new Map();
/** The ten of a day: {day, code, hands, streets(q)}, or null where there is no list for it. `streets(q)`: what openHand() needs for a turn or river. */
export async function tenOf(d) {
  if (had.has(d)) return had.get(d);
  const x = await fileOf(d);
  if (!x) return null;
  const { code, hands } = unpack(x.code);
  const out = { day: d, code, hands, streets: (q) => x.streets[q]?.map(readStreet) };
  had.set(d, out);
  return out;
}

const today = () => day();
const docs = () => store.all("meta").filter((d) => d.kind === "ten" && Array.isArray(d.hands) && typeof d.code === "string" && /^\d{4}-\d\d-\d\d$/.test(d.day)).sort((a, b) => (a.day < b.day ? 1 : -1));
const docOf = (d) => docs().find((x) => x.day === d);
const save = (doc) => store.put("meta", doc.id, doc);
const newDoc = (ten) => ({ id: "ten-" + ten.day, kind: "ten", v: 1, day: ten.day, code: ten.code, what: "all", start: Date.now(), hands: [] });
/** How many are still to play. */
const toGo = (doc) => (doc.end ? 0 : LENGTH - doc.hands.length);
/** "31 December" */
const say = (d, how = { day: "numeric", month: "long" }) => new Date(`${d}T12:00`).toLocaleDateString("en-GB", how);

/** Right or wrong, hard hands as squares: nothing in it says what the hands were or what was answered. */
const marks = (rows) => rows.map((r) => (r.out || !r.mine ? "–" : (r.hard ? "■□" : "●○")[r.mine.ok ? 0 : 1])).join(" ");
/** x: compare() of the player's own answers. */
export function shareText(d, x, address) {
  const part = (s, name) => (s.n ? `${name} ${s.mine} of ${s.n}` : "");
  return [`Pokey, daily challenge of ${say(d, { day: "numeric", month: "long", year: "numeric" })}`, `${x.plain.mine + x.hard.mine} of ${x.left} right. ${[part(x.plain, "Plain hands"), part(x.hard, "hard hands")].filter(Boolean).join(", ")}.`, marks(x.rows), "● ■ right, ○ □ wrong, squares are hard hands", address].filter(Boolean).join("\n");
}

/* ---------- on the screen ---------- */

const NAME = "Daily challenge";
/** The page's own address, where anybody can open it: not on claude.ai, in the phone app or behind a sign-in. */
const address = () => (/^https?:$/.test(location.protocol) && !window.claude && !window.pokeyApp && !store.server.info?.required ? `${location.origin}${location.pathname}` : "");
const DAY = 864e5;

/** Runs in `el`; the rest as startChallenge() of challenge-view.js. */
export function startDaily10(el, { words, review, keep, exit }) {
  let gone = false;
  let table = null;
  let turn = 0; // whatever began before the page was changed is not shown any more
  const halt = () => (turn++, table?.stop(), (table = null));
  const quit = () => (halt(), exit());
  const page = (back, ...kids) => {
    halt();
    fill(el, h("div.tz.cg", h("div.tz-top", h("button.btn.small.quiet", { type: "button", onclick: back }, "Back"), h("h1", { tabindex: "-1" }, NAME)), kids));
    scrollTo(0, 0);
    el.querySelector("h1").focus({ preventScroll: true });
  };

  async function front() {
    const d = today();
    const doc = docOf(d);
    if (doc?.end) return result(doc);
    page(quit, h("div.tz-body", h("p.tz-lead", { role: "status" }, "Opening today's hands")));
    const mine = turn;
    let ten;
    try {
      ten = await tenOf(d);
    } catch (e) {
      if (!gone && mine === turn) page(quit, h("div.tz-body", h("h2", "The hands did not open"), h("p", { role: "alert" }, troubleSay(e)), h("div.tz-go", btn(".main", "Try again", front))));
      return;
    }
    if (gone || mine !== turn) return;
    // One that was begun before midnight may still be finished.
    const late = docs().find((x) => x.day < d && !x.end && x.hands.length && Date.now() - new Date(`${x.day}T12:00`) < 1.5 * DAY);
    const old = earlier(d);
    page(quit, h("div.tz-body",
      late && h("section.cg-in", h("h2", `${say(late.day)} is not finished`), h("p", `${many(toGo(late), "hand")} to go. It still counts for that day.`), h("div.tz-go", btn("", "Finish it", () => play(late)))),
      ten || doc ? [
        h("p.tz-lead", doc ? `${say(d)}: ${many(toGo(doc), "hand")} to go.` : `Ten hands for ${say(d)}, the same for everybody.`),
        h("ul.tz-facts", h("li", h("b", "One go."), " What you answer stands, and you see what was right after the tenth hand."), h("li", h("b", "New at midnight."), " Your own midnight, where you are. Hands you have begun can be finished after it."),
          h("li", h("b", "Not in your averages."), " It is a game to compare. What Pokey wants you to practise is in Today's session."),
          online() && h("li", h("b", "Others here see your answers"), " to these ten once they have played them too, and you see theirs.")),
        h("div.tz-go", btn(".main", doc ? "Go on" : "Play the ten hands", () => play(doc || newDoc(ten)))),
      ] : h("section", h("h2", "No hands for today"), h("p", "This copy of Pokey has none for this day. Load the page again for a newer one, or deal ten hands for you and a friend yourself."), h("div.tz-go", btn(".main", "Challenge a friend", () => go("practice", { mode: "challenge" })))),
      old));
  }
  const earlier = (not) => {
    const l = docs().filter((x) => x.end && x.day !== not).slice(0, 7);
    return l.length > 0 && h("section", h("h2", "Earlier days"), h("ul.tz-hands", l.map((x) => {
      const c = compare(x.hands, null);
      return h("li", h("button.cg-line", { type: "button", onclick: () => result(x) }, h("span", h("b", say(x.day)), h("small", `${c.plain.mine + c.hard.mine} of ${c.left} right`)), icon("next")));
    })));
  };

  async function play(doc) {
    halt();
    const mine = turn;
    let ten = null;
    try {
      ten = await tenOf(doc.day);
    } catch (e) {
      return toast(e.message);
    }
    if (gone || mine !== turn) return;
    save(doc);
    const { hands } = ten || unpack(doc.code);
    table = runHands({ el, title: NAME, doc, save, words, open: (q, how) => openHand(hands[q], { ...how, streets: ten?.streets(q) }), isHard: (d) => isHardHand(d, "all"), onStop: front, onEnd: () => {
      doc.end ||= Date.now();
      save(doc);
      result(doc);
    } });
  }

  /** What the others answered: {done, others: [{id, name, picks}] or null while one's own are not in}. Sends one's own first. */
  async function others(doc) {
    if (!online()) return null;
    const user = store.server.info.user.id;
    const got = await store.server.call(`daily?day=${doc.day}`, undefined, user);
    return got.on && got.mine === null && got.open ? store.server.call("daily", { day: doc.day, picks: picksOf(doc.hands) }, user) : got;
  }

  /** `got`: of others(); `who`: the one to compare with. */
  function result(doc, got, who) {
    const x = compare(doc.hands, who?.picks || null);
    const own = compare(doc.hands, null);
    const again = () => result(doc, got, who);
    const out = LENGTH - own.left;
    const wrong = doc.hands.filter((a) => a.ks && a.ks[a.did].cost > 0);
    const score = (t, s, small) => s.n > 0 && h("tr", h("th", { scope: "row" }, t, h("small", small)), h("td.num", h("b", String(s.mine)), ` of ${s.n}`), who && h("td.num", h("b", String(s.theirs)), ` of ${s.n}`));
    const people = h("div.cg-part");
    const verdict = who && (x.winner === "me" ? `You did better than ${who.name}.` : x.winner === "them" ? `${who.name} did better.` : x.winner === "level" ? `Level with ${who.name}.` : "Too few hands to compare.");
    page(who ? () => result(doc, got) : doc.day === today() ? quit : front, h("div.tz-body.tz-result",
      h("section.tz-head", h("p.soft", say(doc.day)), h("h2", verdict || (own.left ? `You got ${own.plain.mine + own.hard.mine} of ${own.left} right.` : "No hand could be opened")),
        x.left > 0 && h("table.cg-score", h("thead", h("tr", h("td"), h("th", { scope: "col" }, "You"), who && h("th", { scope: "col" }, who.name))), h("tbody", score("Plain hands", x.plain, "They are what they look like."), score("Hard hands", x.hard, "Common habits get them wrong."))),
        !who && out > 0 && h("p", { role: "note" }, h("b", `${many(out, "hand")} left out. `), "This version of Pokey asks or grades ", out === 1 ? "it" : "them", " differently now, or the hand could not be opened.")),
      !who && people,
      !who && own.left > 0 && h("section", h("h2", "Send your result"), h("p.soft", "Nothing in it gives a hand away."), copyBox(shareText(doc.day, own, address()), "", "Your result as a text")),
      x.left > 0 && h("section", h("h2", "Hand by hand"), h("p.soft", "Tap one to see why."), h("ul.tz-hands", x.rows.map((r) => handRow({ a: doc.hands.find((y) => y.q === r.q), r, theirs: !!who, name: who?.name, open: (a) => {
        const at = scrollY;
        halt();
        review(el, a, () => (again(), scrollTo(0, at)), "Back to the daily challenge");
      } })))),
      !who && wrong.length > 0 && saver(wrong, keep),
      !who && doc.day === today() && h("p", "The next ten come at midnight."),
      !who && earlier(doc.day)));
    if (who) return;
    const mine = turn;
    if (got) return table_(people, doc, got);
    others(doc).then((g) => g && !gone && mine === turn && ((got = g), table_(people, doc, g)), (e) => mine === turn && fill(people, h("p.soft", { role: "status" }, `The others could not be loaded. ${troubleSay(e)}`)));
  }
  function table_(at, doc, got) {
    if (!got.on || !got.others) return;
    const l = got.others.map((p) => ({ p, c: compare(doc.hands, p.picks) })).sort((a, b) => b.c.plain.theirs - a.c.plain.theirs || b.c.hard.theirs - a.c.hard.theirs || a.p.name.localeCompare(b.p.name));
    const of = (s, name) => (s.n ? `${name} ${s.theirs} of ${s.n}` : "");
    fill(at, h("section", h("h2", "The others here"), l.length ? h("ul.tz-hands", l.map(({ p, c }) => h("li", h("button.cg-line", { type: "button", onclick: () => result(doc, got, p) }, h("span", h("b", p.name), h("small", [of(c.plain, "Plain"), of(c.hard, "hard")].filter(Boolean).join(", "))), icon("next")))))
      : h("p.soft", "Nobody else has played these yet.")));
  }

  styles().then(() => gone || front());
  return {
    place: () => ({ mode: "daily10" }),
    stop() {
      gone = true;
      halt();
    },
  };
}

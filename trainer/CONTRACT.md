# Pokey trainer: how the pieces fit

A no-limit hold'em trainer in the style of GTO Wizard, for one micro/low-stakes 6-max player who uses
it on a phone and a computer. Plain ES modules, no framework, no build step, no bundler. It is served
(a) as a page hosted on claude.ai, where `window.claude` gives it Claude and account storage, and
(b) by our own Node server (`trainer/server`), installable as a phone app. The same files serve both.

    trainer/engine/     Rust: the solver as WebAssembly, data builders (do not touch; do not run cargo)
    trainer/web/        the app. index.html, css/, js/, data/
    trainer/server/     Node server: accounts, sync, Claude proxy

## Shared modules (read them before writing anything; small, commented)

| file | what it gives you |
|---|---|
| `js/util.js` | `h()` element builder, `fill`, `bb()`, `pct()`, `draw(weights)`, `markdown(text)` (safe), `toast`, `ago`, `day`, `uid` |
| `js/cards.js` | cards as ints, `parse`, `pretty`, `combo`, `COMBOS`, `CLASS`, `className`, `read(hole, board)` hand reader (made hand, draws, group 0-8), `GROUPS`, `texture(board)` |
| `js/model.js` | seats, actions, `actLabel`, `actColor`, the **Decision** object, `grade(d, i)`, `GRADES`, `attempt(d, i)`, `preflopDecision`, `preflopMix` |
| `js/engine.js` | `preflop(line, {players, stack, stacks})`, `equity({a, b, board, combos})` (ranges as text, 169 weights or [combo, weight] pairs), live solving helpers |
| `js/tree.js` | `libraryIndex()`, `openFlop(id)`, `Tree` and `NodeView`: walk any postflop line; turn and river solve live in a worker when not stored |
| `js/grid.js` | `rangeGrid`, `mixFill`, `preflopCells`, `mixBars` |
| `js/table.js` | `pokerTable(decision, {reveal})`, `card`, `cardRow` |
| `js/store.js` | account-synced documents: `all(kind)`, `get`, `put`, `remove`, `watch(fn)`, `status` |
| `js/settings.js` | `settings()`, `setSetting(k, v)` |
| `js/app.js` | the shell; `go(screen, opts)`, `icon(name)`. Each screen exports `async show(el, opts)` and may return a cleanup function |

Money is in big blinds. Preflop lines are arrays from the first player to act: `["f","f","f","r2.5","f","c"]`
(`f` fold, `c` call or limp, `x` check, `r2.5` raise to, `a` all-in). 6-max seats: 0 SB, 1 BB, 2 UTG, 3 HJ, 4 CO, 5 BTN.

## Modules other modules rely on (exact exports)

* `js/drills.js` (practice): `DRILLS: [{id, name, group, street, blurb, make(opt) -> Promise<Decision>}]`,
  `drill(id)`, `replay(attempt) -> Promise<Decision>` rebuilds a decision from a stored attempt,
  `rangeSummary(decision) -> string[]` short factual lines about both ranges at this point (used by the tutor).
  Practice is endless: drills generate new spots until the player stops. Also exports `customDrill(spec)`,
  `validateSpec(spec) -> {ok, error, spec}` and `SPEC_HELP`; `go("practice", {spec})` starts a custom drill.
* `js/ai.js` (tutor): `aiReady() -> Promise<{ok, why}>`, `ask(turns, {onText, signal, tools, effort}) -> Promise<{text}>`.
* `js/tutor.js` (tutor): `openTutor(ctx)`, `tutorButton(ctx, label) -> Element`, `explainInline(ctx) -> Element`
  (streams a short explanation in place). `ctx` is `{kind:"decision", decision, chosen}` or
  `{kind:"topic", title, facts: string[], opener}`.
* `js/coach.js` (tutor): `coachPanel(ctx, {score, auto}) -> {el, stop()}` goes under every practice answer: reasons from solver data at
  once (`why.js`), Claude after two seconds, a talk in place. Call `stop()` when the spot is left. `sessionPanel(all)` after a run.
  When it speaks up is `settings().coach` (`"all"`, `"mistakes"`, `"ask"`); `settings().socratic` asks a question first.
* `js/why.js`: `why(d, i) -> {lines, tip}`, `quiz(d)`, `hint(d)`. No Claude, no page.
* `js/hand.js`: a hand the player brings, as plain data; `follow`, `problem`, `vary`, `assemble`. `js/hand-solve.js` works out each
  decision and always says which part of the solver answered and how exact it is. `go("tutor", {hand})` opens a chat about one.
* Chats are drawn only through `bubble` and `liveView` in `js/tutor.js`, so anything added there shows everywhere.
* `js/leaks.js` (tutor): `analyse(sessions) -> {hands, score, evLost, byDrill, leaks: [{id, title, detail, drill, weight, n}], trend}`.
  Pure functions, no DOM.

Import other people's modules lazily (`await import("./tutor.js")`) inside try/catch where they are optional, since they may land later than yours.

## Stored documents (`store.put(kind, id, doc)`)

* `sessions/<uid>`: `{start, drill, mode, hands: [attempt...]}` one per practice run, written as it goes. At most 100 hands each.
* `cards/<key+cards>`: spaced repetition of missed spots: `{attempt, box, due, seen}`.
* `chats/<uid>`: `{title, facts, turns: [{role, text}], attempt?, hand?, variants?, solved?}`. `hand` as in `js/hand.js`; `solved` is a summary for reading, not for grading.
* `meta/settings`, `meta/profile`, `meta/report-<uid>` (`{text, start, hands}`), `meta/lessons` (`{done: {id: time}}`), `meta/drill-<uid>` (`{kind:"drill", spec, created, by}`),
  `meta/coach-notes` (`{kind, list: [{id, t, text, drill}]}`, at most 12, the player can delete them), `meta/coach-answers` (`{kind, list: [{k, t, n}]}`, the last 40 explanations).
Ids may contain only letters, digits, `-` and `_`. Never rename kinds or fields: people's history must keep loading.

## Look and voice

* Use the tokens and components in `css/app.css` (`.btn`, `.btn.main`, `.seg`, `.chip-btn`, `.panel`, `.tag`, `.cols`, `.head`, `.mix`, `.act`, `.grid13`, `.load`, `.bar`). Add only what is missing to your own css file.
* The idea is a table at night: warm charcoal (or, by day, pale stone) surfaces and one lit petrol table, the only rich colour. Neutral things stay neutral. Fold blue, call green and bet reds are data colours, appear only on actions, and all carry white text.
* `.split` with `.split-side` is the full-height desktop layout: a stage on the left, reading matter on the right. `pokerTable` fills whatever box it is given (it measures its own container), so set a height, never a scale. `tableTop()` draws an empty table for artwork, `motif(drill)` (`js/motif.js`) a small drawing of a drill, `.bignums` large figures, `.land` the entrance of an answer.
* Headings and figures use `--disp`, text `--body`. `.grid13` is a dark board in both themes.
* Phone first: must work one-handed at 390 px wide (primary buttons reachable at the bottom, 44 px targets, no sideways page scroll at 360 px) and use the width well at 1280 px. Light and dark both. Keyboard shortcuts on desktop.
* No tracked capitals, eyebrows, emoji, accent bars on cards, gradients for decoration, or boxes inside boxes. Sentence case.
* Copy is short, plain and exact, for someone who plays NL2-NL50. Say "solver" or "GTO", never invent statistics, users or testimonials. Empty states say what to do next. No em dashes.
* `alert/confirm/prompt`, `window.open`, downloads and `localStorage` for lasting data do not work in the hosted page: build dialogs in the page and store through `store.js`.
* Text from Claude or from storage is never inserted as HTML: use `h()`/`textContent`/`markdown()`.
* Be honest about limits: EVs postflop come from solved trees with a few bet sizes; preflop frequencies come from self-play training and are noisy for rare lines.

## Working rules

* Own only your files. If a shared module has a bug or lacks something, make the smallest compatible change and say so in your report; never restyle or rename.
* `node trainer/dev.mjs 8123` serves `trainer/web` at http://localhost:8123 (no caching; start it if it is not running). Test in a real browser: `NODE_PATH=<folder with playwright>/node_modules node script.cjs` with `require("playwright")`, `chromium.launch()`. Put scripts and screenshots in your own folder under the session's scratch directory, look at screenshots at 390x844 and 1280x800, light and dark, and fix what looks wrong. No console errors.
* The machine may be busy with solver jobs: one browser at a time, close it when done.
* Do not commit, push, publish or start agents. Do not touch `bot/`.

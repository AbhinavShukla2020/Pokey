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
| `js/model.js` | seats, actions, `actLabel`, `actColor`, the **Decision** object, `grade(d, i)`, `GRADES`, `attempt(d, i)`, `preflopDecision`, `preflopMix`. `RARE` and `offLine(d)`: after the flop with two players nothing is graded once an action on the way was taken by under 5% of the range (`view.rare`, which `Tree` sets on every decision); one rule for Practice, Play, own hands, Study and the tutor. The one exception is `byPrice(d)`: the last call of the river where the price settles it. It needs `view.seldom` and `view.then`, which `Tree` sets; Play builds its decisions without a tree and leaves them ungraded. Practice shows such a grade and does not count it. `isHint(d)` (`hint` on the decision or its view): a turn or river after a flop that is not stored, in a hand of the player or at the bot table. The ranges are an estimate, so `grade()` never gives a verdict there and every reader goes by that; the figures are shown with `HINT_SAY`. `HandSolve` sets it, and `gradeSpot()` where the table had no stored flop (`spot.known`); three and more players at the table are not solved at all then. Old marks lose their grade when read: `long()` in `hand-results.js`, `noLonger()` in `guessed-answers.js` (table answers after a stored flop have `x.rg`), `RULES` in `tutor-played.js`, `hinted` in `server/src/tally.js`. `LATE_LINE`: a turn or river play made under 15% of the time that loses under 1.5% of the pot has no grade (`near`); sizes are graded. `deepOnes(d)`: all-ins on a river for more than 2.5 pots. One called right has no grade (`deep`), one called wrong is graded, and the other plays are held against the best of the others; `deepSay()` has the words, `fair()` is the decision the other words go by. Study shows them |
| `js/engine.js` | `preflop(line, {players, stack, stacks})`, `equity({a, b, board, combos})` (ranges as text, 169 weights or [combo, weight] pairs), live solving helpers |
| `js/tree.js` | `libraryIndex()`, `openFlop(id)`, `Tree` and `NodeView`: walk any postflop line; turns and rivers solve live in a worker, flops only where `js/menu.js` allows it; `fine: {target, maxMs}` in `new Tree` asks for more exact turns and rivers. Turns and rivers are solved to `LATE` (0.2% and 0.01% of the pot). `sizes` are the bets a tree may use, `late: {2, 3}` other ones for its turns and rivers; own hands pass the bets that were really made (`flopSizesOf` and `sizesOf` in `js/hhparse.js`) |
| `js/study-*.js` | Study. Reusable: `study-quiz.js` `quizPanel`, `study-hand.js` `openHandAt(hand, open)`, `study-saved.js` `handFinder(open)`, `rangepicker.js` `editRange`, `ownRanges()`. The library lists `data/flops/index.json`, written by `jobs.sh flops` (or `node index.mjs` alone); each entry has `w`, its weight in an average that stands for all flops, and matchups, flops and order come from `library.json`. An entry with `players` was solved for that table (8, for the seat before the lojack), without it for six seats: seat names come from `seatsOf(entry)`, options for `preflop()` from `optAt(entry)`, never from `SEATS[6]`. Saved ranges are `meta` docs of kind `range`; quiz answers are `sessions` with mode `quiz` |
| `js/grid.js` | `rangeGrid`, `mixFill`, `preflopCells`, `mixBars` |
| `js/table.js` | `pokerTable(decision, {reveal})`, `card`, `cardRow`, `settle(el)`: moves a bet or the dealer button that lies on something else to the nearest free place, once the table is on the page and again when its size changes. `glide(el)`: called before the table changes its height, lets everything on it move to its new place. `stepTable(step, {num, was})`: one step of a hand being played out; what nobody touched since the table `was` keeps its place. `gather(was)`: the bets of a finished street move to the pot Where a bet or the dealer button lies is decided in `settle` alone, from its seat, for every size of table: style sheets only size them. `chips(x, {cash})`: a pile that adds up to the sum beside it; the pile at the pot is what earlier streets put in. `.asks` marks the seat whose turn it is. |
| `js/store.js` | account-synced documents: `all(kind)`, `get`, `put`, `remove`, `watch(fn)`, `status` |
| `store.copyOut()`, `store.copyIn(text)` | a whole history as one text, and adding one: how a player moves from claude.ai to our own server ("Bring your history here" in More, Account and data). Takes the server's `api/export` file as well. Later versions stand, `join.js` joins, nothing is deleted. "Save my data as a file" shows on claude.ai only when the page was declared with `downloads: true` |
| `js/gate.js`, `js/friends.js` | only on our own server: the sign-in screen when an account is required (`store.gate()`), and the owner's page. On claude.ai neither appears. What people are told about who sees their data is `noticeText()` in `js/account.js`; keep it true |
| `js/settings.js` | `settings()`, `setSetting(k, v)` |
| `js/beginner.js` | beginner mode: `isBeginner()`, `standing()`, `narrow()`, `simple()`, `figures()`; see "Beginner mode" below |
| `js/pre-sheet.js` | every sure question before the flop at once: what is hard, what is left, where the answer for a hand turns; see "Hard hands" below |
| `js/habits.js` | how hard a decision is for a person: `lookOf(d)`, `sayingsOf(answer)`, `hardSay(d, have)`; see "Hard hands" below |
| `js/setup.js` | how the player plays: `setupCard()` on Home, `choose(id)`, `unit()` (a writer of amounts in the player's unit), `plays()` for the tutor, `differ()` where the charts differ from the game |
| `js/table-money.js` | pure: `blinds(stakes)`, `writer(unit)`: `num`, `chips`, `act` for what lies on a table (whole dollars at a live one), `full` for the same action with its unit where nothing beside it says what is counted (buttons: "Raise to 2.5 bb"), `say` for what something is worth or costs (to the cent), `text` for sentences (two decimals are a value, anything else chips). Stored answers stay in bb; money is only how they are written, and nothing is graded with it |
| `js/seat-names.js` | pure: what CO or HJ means, shown in Practice for the first few answers |
| `js/seats.js` | tables of seven and eight: `bigTables()` asks the charts themselves whether they are trained for them (`bigNow()` is the answer so far, `BORROWED` the words when they are not), `seatsFor()` how many seats to deal, `linesOf(n)` every situation before the flop, `preKey`/`readPreKey` (from `model.js`), `preOpt(stack, n)` |
| `js/opening.js` | `openingSheet(n, names)`: the opening hands of LJ, HJ, CO and BTN as raise, either way, not sure or fold, with a mark on close ones, as `js/close-opens.js` sorts them, and the short lists to learn. `js/opening-page.js` (`go("opening", {seat, from})`) is the page, from More and Study, with a print view in `css/opening.css` |
| `js/app.js` | the shell; `go(screen, opts)`, `icon(name)`. Each screen exports `async show(el, opts)` and may return a cleanup function |

`js/worker.js` shares a live flop, and on computers a live turn, between up to six workers. The solving worker starts the others itself, from the same
file; each does some of the next cards, and they only exchange messages (shared memory would need page headers that the
hosted page cannot set). A shared turn is the same as one worker's to the last digit; phones solve turns in one worker, since helpers take memory
(`test/core/shared.test.mjs`). Where helpers cannot start, or fail, one worker does it all, more slowly. The engine is built for
WebAssembly SIMD: Safari 16.4, Chrome 91, Firefox 89 or later.

**Wide screens**: `css/desk.css` is linked last with `media="(min-width: 900px)"` and holds everything that is only for a computer: the
control sizes for a mouse (36 px, `pointer: fine`; a tablet keeps 44), and from 981 px the layouts. Phone rules stay in the screens' own files.
Screens that load their own stylesheet (`play`, `quickfire`, `more`, `opening`) come after it, so rules for them there need a stronger selector.
**The chart** (`js/grid.js`): a hand out of the range sinks into the page (`.off`), a hand folded 85% or more is pale (`.folds`; `loud: true` in
a cell keeps it strong), a hand of which less than a third is left has an ink label (`.part`). Fills mixed with `var(--panel)` get the
chart's own slate there. `test/theme/contrast.test.mjs` checks the labels, and that red-green and blue-blind players can tell the actions apart.

**Lines on actions** (`settings().marks`, in More under Look; off by default): for players who cannot tell the action colours apart, checks and
calls carry level lines, bets and raises slanting ones, folds none. `settings.js` puts `data-marks="on"` on `:root`. Every chart gets them from
`mixFill`; anything else painted in one action's colour needs `"data-m": markOf(action)` (`js/grid.js`) on its `i`, and css/study.css does the rest.
**Study's charts** (`js/study-view.js`): the Range view is coloured by what a hand has made (`madeOf`, `madeKey`, tokens `--k-value` `--k-mid` `--k-draw`
`--k-air`); before the flop, where that means nothing, it shows equity against the last raiser. `chart(..., {only: i})` shows one action alone. The key under a chart that switches it is `onlyRow()` in `study-kit.js`.
An item `{wait, hint, onView}` in `strip()` is a step still to come: a seat before the flop, the next card after it.
`kindsPanel`, `comboTile`, `filterPanel` and `chart` also serve pots with several players: `facts()` in `multiway-study.js` gives them the form they read.

Money is in big blinds. Preflop lines are arrays from the first player to act: `["f","f","f","r2.5","f","c"]`
(`f` fold, `c` call or limp, `x` check, `r2.5` raise to, `a` all-in). 6-max seats: 0 SB, 1 BB, 2 UTG, 3 HJ, 4 CO, 5 BTN. At eight: 0 SB, 1 BB,
2 UTG, 3 UTG1, 4 LJ, 5 HJ, 6 CO, 7 BTN; at seven without UTG1. A preflop answer is stored under `pf|line`, `pf|line|stack` or, at any table
but six, `pf|line|stack|players`: always read it with `readPreKey`, never by splitting.

The reliable spots (`js/trust.js`) are dealt at the player's table of 7 or 8, whether or not the charts are trained for it: the extra first
seats fold (`asSix(line, n)`), and what is left has the same charts, ranges, values and solutions as at six. `test/eight/same.test.mjs` walks
every line with one opener and at most one caller and compares them number for number (`PREFLOP=`, `ENGINE=` and `FLOPS=` try other charts);
`test/eight/words.test.mjs` does it for the words. If the first fails after a swap, `sureLine()` has to go back to six seats. The cards the extra
seats folded are in no chart; `test/eight/folded.test.mjs` estimates what they matter (equity only, its assumptions at the top). The
charts know nothing of the cards the extra seats folded, so neither test can say what those are worth. Stored flops keep their six-handed id; one dealt at
eight is `f:<line>:100x8:<board>` with `base`. Pots with three or more players are dealt with six.

Everything else at seven and eight seats before the flop appears by itself (the seat choice in Practice and Play, the drill `live-pots`, specs with
`seats`) as soon as the charts are trained for them, and stay away while the first two seats of a bigger table play alike. There is no
switch to set. New charts and the engine that reads them must be put in place together: an old `engine.wasm` refuses a newer
`preflop.bin`, and then nothing works. `node --test test/eight/*.test.mjs` and `test/eight/screen.test.cjs` run in both states. A line whose
chart is out of order by more than `ROUGH` (`disorder` in `tutor-facts.js`) is not dealt, and Study says so.

**Starting fast.** `js/start.js` (a plain script in the head) starts the solver's worker before any module is there, `index.html` asks for all
modules of Home together and `js/loads.js` names those of the other screens. Both lists are written by `node trainer/loads.mjs`: run it after
adding a module or an import (`test/speed/pack.test.mjs` fails otherwise; the app works all the same, only slower). `js/waiting.js` has what
stands on a screen meanwhile: `waitShape(name, text)`, `chartWait(text)` (says how far the charts are), `notHere(title, text, again)`. Whatever
can take more than a second shows its shape at once and says what is coming; what fails offers "Try again" and must really try again, so a
promise kept for later has to be dropped when it fails.
**The hosted copy** (`hosted.sh`, `pack.mjs`, `plain.mjs`): that host gives guests on a public link no `.bin` file, so there the charts, flops and
pots are JSON that anybody can read: numbers in lists, one record a line, `about` says what they mean. Never put encoded bytes there. The charts come in
two parts, what questions at 100 bb need and the other stacks. `js/worker.js` (charts) and `js/stored.js` (flops, pots) turn the files back into the
very bytes of the `.bin` files, and `pack.mjs` writes nothing unless they do. All of them and the engine carry a name made from their content. The page names
the ones it belongs to (`<meta name="pokey-data">`: `tables`, `flops` and `multi`, the two lists, whose entries have a `file`), so versions cannot mix.
`js/worker.js` keeps charts and engine in the browser's cache `pokey-data` and drops older ones. Without that `<meta>`, as in `web/`, the `.bin` files are read.
The engine gets the entries in pieces of 256 KB (`load_more`), so that the charts
are never in its memory both as a file and as tables; an engine built before that takes the whole file and needs twice the room. `web/` itself, our own server and the tests use the plain files. `node trainer/test/speed/measure.cjs` measures the start on a slow phone.
**Scripts and styles on the hosted copy.** A version holds 512 files, and half of them were modules, so `bundle.mjs` joins the modules into 48 files (`MOST`), Home's by themselves, and `pack.mjs`
the style sheets of the page into one. `web/` stays as it is: the dev server, our own server and the tests use single modules. A module added to `web/js/` costs no file at the host. What bundle.mjs can read:
named imports and exports, `import * as`, and `import("./name.js")` with the name written out; anything else stops the export. In a hosted copy a module is found with `test/speed/ours.cjs`; list it in `SEEN` if a test needs its exports.
The files are called `js/in-NAME-MARK.js`: never like a module, since an open page of an earlier version may still ask for that one, and with a mark that is another one whenever any module has changed, since files of two releases do not fit together (`--later` in `batches.mjs` keeps those of the last one). bundle.mjs borrows the parser inside Node (`--expose-internals`); if an update of Node takes it away, `test/speed/bundle.test.mjs` fails and the export stops.
**Solved flops on the hosted copy.** `pack.mjs` puts flops of one kind of pot together, up to 800 kB of text a file (about 270 kB on the way; `together`, `packText`), since a version may hold 512 files and 256 MiB;
multiway pots are written the same way, several to a file (`potText`, `packPots`), up to `TOGETHER` (1.45 MB of text, about 500 kB on the way), and the turn cards of `data/next/` are cut anew into files of about that size (`recut`), whose list says which flop is where. `SWITCHED` names the folders with such large files. Flops could follow (`joined`), but then each one opens slower. `js/rows.js` says how a flop is written: still numbers that anybody can read, but each row as its difference from one before it, equal numbers counted, and what the flops of a file share said once. That is 45% of the text and 64% of the way through the network
that all numbers in full took, and loses nothing: `packFlops` reads every flop back and compares it with its `.bin` (`sameFlop`), at every export, before anything is written. New flops come last in their pot, so earlier files keep their names. The list says once what the flops of a pot share (`listText`, turned back by
`entries()` in `stored.js`); `libraryIndex()` gives the same entries as ever, and a plain array, single files and `.bin` files are still read. `openFlop(id)` fetches the
file a flop is in, checks it by the sum in its name, and `js/kept-files.js` keeps it on the device (80 MB, least recently opened goes first; where nothing can
be stored it is fetched each time). `js/sw.js` does the same on our own server, with 150 MB. The iPhone app ships all `.bin` files and needs neither.
A file that is missing, damaged or out of reach fails with `lost: true`. Then `openBook()` says "unsolved" with `lost: true`, Practice deals another
stored flop, and with none left a sentence says so, as in Study. No flop is solved on the device in its place. Play leaves the stored flop out. Lessons, Quick fire and the tutor show their usual message. `test/speed/packs.test.mjs`, `test/phone/packs.test.cjs`.

**A page that is open while a new version arrives.** On the hosted copy its flop files are gone then, and a script it has not loaded yet comes from the new version. `window.pokeyNewer()` (`js/start.js`) asks `files.json`
whether that has happened, `pokeyLoad()` loads the page again. A lost flop file asks it (`stored()`): the error then has `newer: true` and the words `NEWER` (`menu.js`), and Practice stops at the first such file. `part(key, load)` in `app.js` loads
every screen, and every part of Study, and does not open the first script of a newer version on an old page; `unopened()` says why something did not open. A list that never fits the page keeps nobody out after one more load. On our own server
`sw.js` keeps a page on its own files. One it does not have and the server has in another version only is answered with 410, never with the new file. `test/speed/newer.test.cjs`, `server/test/worker.test.js`.

**Waits in Practice.** The next hand is ready before Next is pressed (`Feed` in `practice.js` keeps three). A hand played on is worked out from the moment its flop is asked:
`think()` of `playOn()` solves what follows the solver's own play, after a turn or river that is under way; a flop solved for later begins again unless it is more than half done (`worthWaiting()` in `engine.js`). Another answer is solved when it is given.
While the list of drills is read, `warm()` brings back the question that was left open (a turn or river is solved again), and nothing solves flops: they are stored. None of this changes a goal of a solve.
A hand after the flop is on the table at once and is then played out for up to 5.5 s (`playOut`): that is a setting, not a wait. `measure.cjs` gives both times, "practice hand" and "practice answer".

**Which flops count.** `js/menu.js` is the one place that says so, with its evidence. A flop for two players is listed, dealt, shown and graded by only if the sizes it
records (`betting` in the file and, by `index.mjs`, in the list) are the full menu: two bets or more on the turn, a raise on turn and river. No record counts as too few.
`libraryIndex()` and `openFlop()` hold to that, `NodeView.simple` marks a tree that does not (`doubtful()` then grades nothing in it, turns and rivers included), and `kept()`
leaves out what older versions solved on the device. `DEVICE` (false) says whether a flop may be solved on the device: `Tree` refuses with `noFlop()`, an error with
`unsolved: true` whose words are for the player. Tests set `globalThis.pokeyDeviceFlops`. `ONE_RIVER`: with one river size in the file a flop loss under 1% of the pot is not graded.
`MENU` is what Study solves with until the player chooses. `test/core/full-menu.test.mjs` fails when any path solves, shows or grades such a flop.

## Modules other modules rely on (exact exports)

* `js/drills.js` (practice): `DRILLS: [{id, name, group, street, blurb, make(opt) -> Promise<Decision>}]`,
  `drill(id)`, `replay(attempt, { exact }) -> Promise<Decision>` rebuilds a decision from a stored attempt
  (one whose spot has more sizes today still opens, with the answer found by its size; `exact` refuses it, for callers that go by an action's place),
  `rangeSummary(decision) -> string[]` short factual lines about both ranges at this point (used by the tutor).
  Practice is endless: drills generate new spots until the player stops. Also exports `customDrill(spec)`,
  `validateSpec(spec) -> {ok, error, spec}` and `SPEC_HELP`; `go("practice", {spec})` starts a custom drill.
  While practice keeps to the most reliable spots, a custom drill deals only its reliable part. `sureOf(spec)` is "all", "some" or
  "none", `sureSays(it)` the sentence for the player ("" when there is nothing to say). One with none is asked about first.
  `customDrill(spec, uid, {everything: true})` and `go("practice", {drill, everything: true})` deal all of it.
* A hand from tonight: `enterHand(open, {words})` in `js/handhistory.js` opens the builder (`hand-builder.js`, the only place where a hand is tapped in), keeps the
  result with `toHistory()` (`hand.js`, the opposite of `fromHistory()`) under the site name `OWN`, and `open(key)` shows it in the same review as imported hands, in
  dollars. `net` is null while nobody can know who won; `unsure` names the sizes the player did not remember, and they reach the tutor as `notes`.
* `js/hand-results.js`: `follow(hand, key, hear)` works out the decisions of a kept hand in the background, one hand at a time, also after the review is left (then
  anything else that needs the solver goes first). Answers after the flop are kept in meta `hs-<key>` (`kind: "solved"`, short form with the grade given) and are worked
  out again when the charts or the hand changed; the whole solutions stay in memory for Study and the tutor (`adopt(solve)`).
  A graded answer also keeps `said`, the reason in words (`reason(d, i)`: plain.js, null where it proves nothing). `known(hand, key)` reads what is kept without solving;
  `catchUp(list, hear)` works out many hands, one behind the other. How exact an answer is stands once under the hand: `howSureAll()` and `doubtSay()` in `hand-solve.js`.
* **"Solve this flop properly"** (own hands only; never Practice, Play or Study). `js/own-flop.js` says what may be graded once this device has solved a flop, and by which rule: `planOf(hand, index)` (the five pots of `POTS`, about 100 bb, the bet
  sizes of `MENU` and `TURN`, or the reason why not), `treeOf()` (the solved flop, and the same with strong hands held back) and `ruled()`: a mark needs a loss of `LINE` (4%) for a seldom play and the same mark behind both. That is way D of `bot/eval/LATER-STREETS.md`;
  the flop itself stays without a grade. `js/flop-job.js` solves it in a worker of its own (`solveTo` and `node`, the engine's usual requests, so a faster engine needs no change here), one at a time, up to an hour, and keeps it in IndexedDB `pokey-own-flops`; only a solve that reached
  `GOAL.target` is kept. `js/own-flop-view.js` is the panel under a hand and the line on My hands. Answers have `from: "own"`; with `hint` they have no grade and `why` says which rule stopped it. `again()` and `refresh()` in `hand-results.js` work a hand out afresh when its flop has come.
  **On a phone** (`phone()` in `flop-job.js`) the same solve to the same goal runs in one worker (`alone` in `solveTo`), never a rougher one. `roomFor()` asks the engine for the size first and says "Not on this phone" above `PHONE_MB`, after the phone has
  closed the page twice under the player's eyes (the note `pokey-flop-going` in localStorage: `front`, `died`), or when it would take two hours. `reserve` in the engine makes the room in one piece or fails at once. Every three minutes, and when the page is put away, the worker
  writes the solve into a file of the page (OPFS, "a long solve that outlives the page" in `worker.js`) and takes it up again bit for bit (`share` 10 to 12: `copy`, `notes`, `resume` in `bot/src/live.rs`). Another engine or question begins afresh. After a restart nothing begins by itself: `half()` offers it.
  **For the computer**: `meta/fw-<hand>` `{kind: "flop-wish", key, flop, t}` is a wish from the phone; My hands on a computer offers to solve it. Only the verdicts travel back, in the hand's `meta/hs-...`; `join.js` keeps verdicts with `from: "own"` over a later look by a device without that flop.
  `node trainer/ios/mac/long-solve.mjs` kills the page in the middle of a solve in the app's kind of web view (`FULL=1` to the end); `test/phone/own-flop-phone.test.cjs` is the phone's panel and the way over the computer.
  **How long** is said as a range (`togo()` in `flop-job.js`), and only after 45 s and 60 rounds; before that the panel says that it is not known. **How exact** is never said for such a flop or a turn or river behind it: the solver's own distance is an estimate that was far off before.
  A decision behind one has `behind: true` (`bh` in the tutor's stored spots), and the tutor's facts and cards then leave the figure out.
  **Another `engine.wasm`**: `slot.sh nice node trainer/test/core/same-engine.mjs OLD.wasm` solves 20 turns and rivers of Practice, a flop and a stored route with both. If every answer is equal it notes that in `trainer/engine/same-answers.json`, and the figures of the lessons on
  turns and rivers, which name their engine, stand. If not, run `late-data.mjs` and `late-measure.mjs` again.
  Raises of other sizes come from `MORE` in `own-flop.js` with ranges of their own (`data/open-ranges.json`, `bot/eval/RANGES-3BB.md`). `MORE.on` is false and there is no such file yet; switched on, a pot counts only with `passed: {ranges: true, rule: true}`.
  `node trainer/test/flops/own-flop-check.mjs FOLDER ID` holds the marks against the measurement; run it after a new engine. Tests: `test/flops/own-flop.test.mjs`, `test/home/own-flop.test.cjs` (`WAIT=1` for a whole solve).
* `js/own-hands.js`: the kept hands (`kept()`), their grades (`grades(hand)`, `worst()`), and `ownLeaks()`, patterns in them. It turns decisions into answers like those of
  practice (`answersOf()`) and asks `analyse()`; nothing is stored among the practice answers or counted with them. Left out: estimates, grades in doubt, hands the charts
  hardly ever have there, and everything from the first guessed bet size on. A pattern has to be proven by `patterns.js` and to have gone wrong in `CASES` different hands.
  Until then `more` says how many hands it would take: the player's own answers are repeated until the same test is sure. Shown on My hands, with one line on Progress.
  **Your table beside the solver:** `countedOf(hand)` gives what was done and the solver's shares for the same cards, `besideSolver()` compares them by kind of spot, `ownLeaks().beside` holds the lines. Limits are those of `lean.js`;
  only lines and flops of `sureLine()` (trust.js) count, where the hand is 100 bb deep in effect, also decisions without a grade, and none of a running session. That somebody folds too rarely, calls or bets too much is told from
  imported hands only: folded hands are seldom entered from memory. A line that says the same as a pattern (`sameThing()`) stands with it. No win rate and no amount per hour is ever shown there.
* `js/own-again.js`: "Your own spots again" on My hands (`go("more", {page: "again"})`): graded decisions of kept hands dealt once more, mistakes mixed with as many right ones, one a hand. It judges nothing anew: `dealable()` lets a decision in only when `grade()` without sizes says the same of the old play as the kept grade,
  and `verdictOn()` leaves a raise against a river bet open. `meta/own-again` is `{kind: "own-again", seen: {"<key>|<at>": [time, 1 | 0]}}`, the last 300; no score counts it. `test/home/own-again.test.mjs`, `.cjs`. Where the idea comes from and what else is worth having: `GTOPEN-IDEAS.md`.
* **Finding hands again.** `js/hand-filter.js` (pure): `entryOf(x, tags)` says what a kept hand can be found by, `find(entries, filter, sort)` which fit and for which decision, `said(filter)` the filter in words, `drillsOf(entry, hit)` drills
  of like spots. `WRONG` are the grades that count as a mistake; close, uncertain and ungraded decisions never do, and a new grade has to be sorted in there. A street and a grade have to meet in one decision. `js/hand-list.js` draws bar, filter and rows
  on My hands; practice answers appear only when asked for. A hand without its answers after the flop is named, not passed over. `js/hand-tags.js` keeps the player's tags.
  At most `MOST` (2,000) hands are kept, `handhistory.js` says why; past it, or when the browser has no room, the player is told and nothing is deleted. `test/home/many-hands.cjs` measures.
* A hand may carry `suits` (cards whose suit was forgotten; `settleSuits()` keeps them from making a flush) and `straddle` (kept, never graded: no chart has one).
* **Quick notes and the session log.** `js/notes.js` (no page) keeps both and words them, `js/quick-note.js` is the note (`quickNote(start, done)`, from Home, My hands and a running session), `js/live-log.js` the log
  (`go("more", {page: "live"})`, one session under `live:<id>`), `js/note-rows.js` the list "To finish", `js/sheet.js` the page over the page that they share with the builder. A note is written with its second card and again
  with every tap, so nothing waits for Done. `finishNote(note, open)` in `handhistory.js` opens the one builder with `note: {ask, seat, hand, told, check}`: what the note does not know (`tableOf()`: players, seat, blinds, always the stacks)
  is asked first, one question at a time, and nothing is shown as known before it was said. For cards noted without suits (`hand`) `standIn()` in `hand.js` picks suits, again whenever the board grows, never a card that lies there; they are listed among the guesses. A stack nobody remembers is listed in `unsure`, so those hands stay out of `ownLeaks()`. `differs()` says where the hand does not fit the note; neither is corrected.
  The finished hand is an ordinary kept hand. Home draws nothing while a sheet is open (`covered()`).
  Results: `totals()` has money, hours and what luck alone does to such a total; there is no rate per hour anywhere, and none may be added for a small sample.
* **Before, at and after a live table.** `js/warmup.js` chooses the ten hands before a session (`go("practice", {mode: "warmup"})`, offered in the session log and, for a live game in Settings, on Home): `warmPlan()` is the plan of the day with ten spots,
  live drills and the leaks of `ownLeaks()` leaning in, at most three missed hands, two spots before the flop first, only drills that `within(DRILLS)` offers, so trust.js decides as everywhere. Its answers are ordinary practice answers in a session with `mode: "warmup"`; what is left of it is `meta/warmup` and goes on for two hours.
  **No help with a hand while the session runs:** `held(hand)` in `notes.js` is true for a hand of the running session. `grades()`, `waiting()` and `ownLeaks()` leave it out, and My hands shows it without grades, reasons or the tutor until the session has ended (or was forgotten for `LONG`). Whoever shows a judgement of an own hand asks `held()` first.
  Afterwards (`js/live-after.js`): an ended session has two cards, the play (`playOf()`, `playSay()`, no money in it) and the money (`luckSay()`: what luck alone does in that time). `handSay()` names luck where play and result point different ways. The two are never put into one figure.
* **A decision without a verdict** in My hands says what is certain (`js/no-verdict.js`): the exact price and who can still raise, which hands beat the player's now (counted over all hands somebody can hold), the cards that complete a draw. Then one rule of thumb, for pots with several players or limpers only, always with `THUMB` behind it.
  None of it is a grade and no sentence there says that the play was right or wrong. A sampled estimate (three and more players) is folded away under it and has no verdict line. `test/home/live-hands.mjs` measures how many decisions of a made set of live hands are judged, and what stops the others.
* **For Study after a session** (`js/study-list.js`): `worthStudy(hands)` picks at most three spots, one a hand, from what is known already: the dearest wrong ones first, then the biggest pots played right. `openSpot(row, open)` works that one decision out again and hands Study its place. Shown in the session log for the last three sessions with hands, and on each session's page. Held hands are never in it.
* More has a short front; settings, account and data are pages: `go("more", {page: "settings" | "account" | "hands" | "solver"})`. `allSpots` is a switch there ("Every kind of spot"). On a phone the calculators and the opening hands are a page too (`"tools"`, one tile); a wide screen shows them in front (`.mo-front`).
* `js/tutor-topics.js`: `name` is in plain words, `term` what players call it. Ids and drill ids are stored, names may change; `words` must find a topic by its own name.
* `js/ai.js` (tutor): `aiReady() -> Promise<{ok, why}>`, `ask(turns, {onText, signal, tools, effort}) -> Promise<{text}>`.
* `js/tutor.js` (tutor): `openTutor(ctx)`, `tutorButton(ctx, label) -> Element`, `explainInline(ctx) -> Element`
  (streams a short explanation in place). `ctx` is `{kind:"decision", decision, chosen}` or
  `{kind:"topic", title, facts: string[], opener, place?}`.
* `js/coach.js` (tutor): `coachPanel(ctx, {score, auto, onMatch}) -> {el, stop()}` (`onMatch()` deals a spot like this one and brings "Check that I understood") goes under every practice answer: reasons from solver data at
  once (`why.js`), Claude after two seconds, a talk in place. Call `stop()` when the spot is left.
  `sessionPanel(all, {onTen, list, lean, habit}) -> {el, stop(), ideas}` after a run, without Claude and unasked: at most two ideas that cost most, the hand that shows the first, what went well, how little a short run says, and "Ten hands on exactly this"
  (`go("practice", {spec | drill, most: 10})`; a run left open keeps its `most`). `habit`: the habit of whole hands named above it, which is then only trained. The ideas come from `review(all).ideas` in `js/coach-notes.js`: a wrong play belongs to the wrong reason behind it (`onceOf()` in reasoning.js), else to the kind of play, never to both; choices too
  close to call are left out. `both` is said when somebody goes wrong in both directions, praise needs more right answers than blind picking gets, and `tenFor(idea, drills)` gives only spots the solver is sure of. A daily session played in one go has this panel in place of "Work on".
  When it speaks up is `settings().coach` (`"all"`, `"mistakes"`, `"ask"`); `settings().socratic` asks a question first.
* `js/plain.js`: `plain(d, i) -> {text, tip, code}` or null: the reason as a coach says it at the table, without percentages, and the rule that goes with it. `why()`
  hands it on as `plain`, and the panel under an answer shows it first, with `lines` and `tip` closed under "The numbers"; Claude is told what was read there.
  Pots of three or more have `js/plain-multi.js` for it (`plainMulti(d, i)`, checked by `test/tutor/plain-multi-claims.mjs`): what the hand is against all of them at once,
  whom a bet has to get past, who acts behind. It follows the limits of the grade: what cannot be told apart, or is not graded, is said to be so and not explained.
  Beside a river check where the solution's own bets say nothing, `quiet()` there looks for more: as many better hands as worse ones pay a bet, the better half of their hands beats
  this one, a bluff has to get past somebody with at least a pair, nobody bets behind (or seldom does). A free showdown is no full reason for a hand that is usually ahead, nor is
  "nearly all your hands check": after those the words still say that no single reason stands out.
  It is null for a hand that never gets here, and until `meet` is there: then the figures are shown as before.
  A river bet that is neither value nor bluff has two more reasons, worked out by `helps(d, m, b)` in `because.js`: "first" (a check lets better hands bet, while more worse hands
  call than would bet themselves) and "few" (the better hands that fold are worth more than the calls lose). Where neither holds the words say that we see no clear reason; nothing is made up.
  A river check against a bet that worse hands would call has "raised" (the calls alone would pay, so the raises are what costs) and "evenCalls" (about as many worse calls as better ones).
  `headingOf(d, i, g)` in `honest.js` is the heading over the answer: "close" is not said over words that say nobody could measure it.
  Which share makes "most" or "hardly ever" stands once, in `SAY`. A choice that was wrong is answered first (`missed`, `missedPre`). Before the flop "ahead" is counted hand by hand (`meet.duel`), and "mostly" is more than half.
  The words fit the hand: a draw is never told to want a cheap showdown, "pure bluff" is only said where a call leaves almost no way to win, "A bluff only works when they fold" is not said
  to a hand that beats 40% of the range, a hand of the player's own kind is a bigger or a smaller one ("a bigger flush"), and "Only a raise goes wrong" is not said next to a size of raise that is fine.
  After a rare line `byPrice(d)` in `model.js` lets one thing be graded: call against fold on the river, where no more betting can follow. It asks two things. Every step of the opponent has to be usual (each at
  least `RARE`), because the player's own odd play says nothing about what the opponent holds. And the price has to settle it in the worst case: each hand against the verdict stays with the weight it had before the
  first rare step, and of the hands for it only one in `MISSING` (3) is there. A raise stays ungraded (`code: "clear"` with "Whether a raise does better still, we cannot say").
  Measured by solving the same flops twice, independently, and comparing the last river call after a rare line (194 river spots on 87 flops where the opponent had only done usual things): the player's
  equity moved by 0.9 points in the middle case, by 35 in the worst hundredth and once by 94, so no margin on the equity alone is safe, not even odds 16 times better than the price. With one in three no verdict turned
  round (373 hands where the fold is wrong, 274 where the call is); with one in two 1 did, with all of them 17. That is no proof: a few spots in a hundred could still turn. After a rare step of the opponent the
  equity moved by up to 93 points, and nothing is graded there. Turn all-ins were not measured well enough and stay ungraded.
  Such an answer is shown with its grade and is not counted towards progress. The spots are not dealt on purpose (`doubtful(d)` without a choice stays true), and Play leaves them ungraded.
  One voice: the words never doubt what the grade above them decided. Ahead by less than the solution can be off (`code: "lean"` in `because.js`, `deep` is the reason for the
  solver's play all the same), a graded answer reads how little the other choice costs, and one without a grade which way the solver leans; beyond that margin nothing is called unsure.
  `voiceFault` in `plain-claims.mjs` holds this for every choice. `closeSize()` in `model.js`: close only between two sizes, so the heading says that and not that the play is close.
  `js/telling.js` counts what is special about this very hand, so that the reason is not one that fits any hand: every draw at once and whether its flush is the best one, what most
  of the hands behind a bet have in common, whether hands without a pair have a draw or still beat the player's, which card of the player's takes calls, better hands or bluffs away (river only), whether
  nearly the whole range checks to whoever raised or bet last, and which seats play the hand before the flop (`seatsSay`, from the charts and the measured hands; what was measured too roughly is not named).
  The rule must not speak against the lesson: after a wrong fold no rule says how much a big bet asks for. A thought behind the player's choice is taken up once, in the reason or before it, not in both.
  The sum of a price is shown only where the hand is within 12 points of it. A deep all-in on the river is left out and the player's own play explained against the rest (`gradedOthers` in `model.js`).
  `test/tutor/words-look.mjs [n] [seed]` deals the default Practice, answers two in three wrong, and prints text, rule, note and figures, with every sentence checked.
  Each sentence has a kind in `test/tutor/plain-claims.mjs`, which works it out again from the solution or
  the charts; `claims.mjs` and `pre-claims.mjs` ask it for every choice of every decision, and a new sentence without a kind fails.
  A sentence can hold and still be the wrong one to say. `test/tutor/audit-look.mjs [spots] [seed]` prints what Practice says next to the figures, to be read by
  a coach; what was found that way has a rule each in `audit.test.mjs`: a hand that is ahead is no bluff, a wrong size of the right bet is called wrong (all-in as well),
  folds that could still win are not "beaten already", an answer without a grade is not told off, "worse pairs" are pairs.
  Added codes in `because()`: "risk", for a bet of three pots or more that nothing else explains. "size" can carry `usual` ("smaller", "bigger": where most bets of all hands go) and `more`.
* `js/hints.js`: `hint(d) -> text`, handed on by `why.js`; `js/hints-multi.js` for three or more players. One or two questions to think about, only from what the
  player can see: never from frequencies or values, no percentages, no word on what to do. `test/tutor/hints.test.mjs` checks each fact, and that another answer gives the same hint.
* `js/tutor-spotcard.js`: `reasonOf(why) -> {lines, tip, nums}` and `reasonBlock(that)`: quiz, walk and own-hand cards keep and show the reason in words, with the figures closed under "The numbers".
* `js/honest.js`: the tutor is blunt about the play, never about the person, and never surer than the solver. `HONEST` opens every talk (in `RULES`), `BLUNT` goes with a request that has no `RULES`;
  `verdict(d, i, {simple})` is the first sentence under a wrong answer and empty where the grade is uncertain; `ruling({...})` judges a whole hand whoever won it. `never(freq)`: a play the solution never makes has only a rough price, which is said with "about", and a small mistake is not told from an ordinary one there. No prompt asks for praise.
  A play that is fine is not argued against afterwards: where the solver mainly does something else, one sentence names both ("A smaller bet is fine, though the solver checks more often."). `fineFault` in `plain-claims.mjs` holds every explanation to it.
* `js/close-opens.js`: first in from LJ, HJ, CO and BTN (2 to 5 players behind, at 6, 7 and 8 seats, 100 bb, a raise to 2.5 bb) every hand was measured by itself, and `data/close-opens.json` (mark, value, error; `trainer/close-opens.mjs` makes it from `bot/eval/opens-marks.tsv`) has the last word over the chart.
  It is the one source for the recommended play, its grade and its words, in Practice, Play, own hands, Home, Study, quizzes, games, the one page and the tutor. `openOf(q)` gives `{side, how, turned, was, value, error, weak}`; `how` is `clear` (mark open or fold), `lean` (close, error 0.05 or less: that side is a little better), `even` (close, no side ahead) or `rough` (close, error over 0.05: the chart's play is the one to learn).
  Where the measured side is not the chart's (`turned`, 24 hands of 676, such as A2s in the cutoff), `engine.preflop()` hands out the chart with the recommended play in its place (`pf.measured`, records by class), so everything argues for that side, and `turnedSay(o)` must stand beside it: the chart by itself does the other thing. `chartPreflop()` is the chart as it is, for prints and measurements only. Ranges further on in a line stay the chart's own.
  That row of the grid ([0, 1]) names a play and is no share: nobody measured how often to raise. It carries `words` ("close", "a little better"), so whatever shows shares goes through `saidShare`, `mixSaid`, `barOf` (or `inWords(q, freq)` for stored numbers) and never writes "100%", "0%" or "always" for such a hand. The chart's own share is said once, by `turnedSay`. Ranges are counted from `pf.chart`, the untouched grid (`preflopMix` does), and no question about shares and no example is made of a turned hand.
  Grades: the recommended play is never wrong. Against a clear one, the value given up is graded by the usual lines (`weak` marks: never worse than an inaccuracy). Against a close one there is `{grade: "unsure", loss: null, tied: true | "rough"}`: it counts neither way, and `labelOf(g)` calls it "Close" or "Not sure". Every answer already stored keeps its grade.
  Only what was measured well may be called "either way is fine" or "next to nothing"; the chart gives way only to a clear mark or to a value beyond its error. `test/core/close-opens.test.mjs` holds all 676 hands to the file. It names its charts: with others the list is empty and the test fails until the opens are measured again. Seats whose marks fail their own check are left out.
  `test/tutor/honest.test.mjs` holds the prompts to it, `verdictFault` in `plain-claims.mjs` every answer. What a real model makes of it needs `eval/run.mjs --live`.
* `js/bb-exact.js`: the same for the big blind against one raise to 2, 2.5 or 3 bb (each size has its own list, see below) from UTG, HJ, CO or BTN (100 bb, everybody else out; at 7 and 8 seats once the extra ones have folded), a call against a fold. `data/bb-exact.json` (`trainer/bb-exact.mjs` makes it from `bot/eval/bb-live-marks.tsv`) names its charts too.
  **The few bet sizes behind these values** (`lean` in the file, `LEAN` and `leant()` in `trainer/bb-exact.mjs`, `bot/eval/RANGES-3BB-EXACT.md`): a mark that would not clear its error with their lean taken out is close. That took 42 marks away (19 at 2.5 bb, 7 at 2, 16 at 3) and made or turned none; the values stay as measured, on two boards the lean is only a doubt.
  `close-opens.js` stays what everything asks: `openOf(q)` gives such a record with `bb: true` and `side` "call" or "fold", and `turnedSay`, `openSay`, `closeness` answer for it. `roleOf(o, act)` is "best", "other", or null for a 3-bet: those have rules of their own below. They keep their share in a turned row, whose words say "worse", "good too", "not sure" or "not checked".
  A hand the chart mostly 3-bets has no `openOf()`: the 3-bet stays the play to learn, unless it falls behind as said below. Only its fold is graded by the measured call (`recordOf(d)`), without a price and never worse than a mistake. Hands without a record (folded nearly always) are judged as before. `pf.measured` has null for all of these.
  A call that pays only with good play after the flop (`needsPlay(o)`: next to nothing with the charts' own play) says so once in words, and "The numbers" give both values. The values stand there and nowhere else.
  Against the small blind's own raise nothing is graded (`d.unsure = "odd raiser"`): that range is partly chance. Measured on December 30 and still closed: `bot/eval/BB-VS-SB.md`. `test/core/bb-exact.test.mjs` holds all hands to the file.
  **The opener against a 3-bet** (`data/vs-threebet.json`, made by `trainer/vs-threebet.mjs` from `bot/eval/vs-threebet-marks.tsv`; rule and results: `bot/eval/VS-THREEBET.md`): BTN against a 3-bet to 10 bb from BB or SB, CO against one to 7.5 bb from BTN, after an open to 2.5 bb, 100 bb. The same records, with `three: {foe, to, up}`. A 4-bet was not measured and never has a grade (`unmeasured(q, i)` has the sentence). `sureLine()` lets the two BTN lines through, `mayDeal(q)` only their clear hands: whoever deals for Practice asks both. `test/core/vs-threebet.test.mjs` holds the file, the grades and the deals.
  **The rough count of 3-bets** (`ups` in `data/bb-exact.json`): bb over folding with everybody playing the chart, from 150,000 deals a hand, its error with 0.5 bb for every flop the 3-bet leads to. It once decided which 3-bets are mistakes. It no longer decides anything: it is only the figure given for a hand without a solved pot.

  **3-bets there, judged by solved pots.** Written down before it was applied; before it, the rough count decided. Seen by then: the 26 hands against each opener in `bot/eval/threebet-pots.tsv`. Not seen: any solved value of the other hands below.
  Why: the rough count makes too little of many 3-bets (by about 1 bb for middle pairs and up to 1.25 for suited connectors), so what it calls a mistake is not safe.

  *Which hands.* All 105 that the rough count calls behind against at least one opener are solved against all four, on the 24 flops of the calls, in the way of `bot/eval/THREEBET-POTS.md`. So nothing is carried over from one hand to its family. A hand without a solved pot is never called a mistake for the rough count.
  *Two footings.* Against a 4-bet the big blind calls where that is best, or never calls (it folds, or goes all-in where that is clearly better). Values are bb over folding; the call is the exact one; errors are two standard errors as in the plan, and less than 0.05 bb is no difference.
  To blame a 3-bet, the first footing takes the best answer to the 4-bet as it was measured, even if it is not clear that it is the best; where the chart hardly ever calls the 4-bet, the value of that call is that of the solved flops alone. To praise one, another answer than folding has to be better by more than its error, as in the plan. So a doubt never goes against the player and never for the 3-bet.
  1. *Behind*: on both footings it trails the fold, or the call, by more than the error of that difference.
     The chart makes it under 10% of the time: a mistake, by the usual lines for the smaller of the two gaps, never worse than a mistake, without a price.
  2. *Ahead*: on both footings it leads the fold and the call by more than the error, and that stays so with 5 points more or fewer folds of the opener. The chart makes it under 10% of the time: *good*. The call stays the play to learn.
  3. Everything else that the chart makes under 10% of the time: *Not sure*, no grade.
  4. The chart makes it at least 10% of the time: judged by its share, and never wrong, unless it is behind. (Changed after the first opener was scored: the plan had left the rough count of `data/defend.json` in force here. That is a count of the same kind, and it called AJs against UTG wrong, which the solved pots do not.) Then it is *Not sure*. If it was also the recommended play, a clear mark for call or fold takes its place, but only if it stays behind with 5 points more folds as well: to go against the chart takes more than to doubt it. Without such a mark the spot is uncertain; with one that depends on the folds, the 3-bet stays the play to learn.
  5. A call is not called wrong for a 3-bet that is not ahead in the sense of 2. Where the call is measured to be better than a fold and the 3-bet, made at least 10% of the time, is neither ahead nor behind, the app says that neither is wrong and why: the two are too close to tell apart, or one is better only while the raiser folds as often as on the chart, or the 3-bet is better only with good play against a 4-bet.
  Why 5 points of folds count in 2 and 4 but not in 1: with enough folds every hand can be 3-bet, 72o too. An opener who folds that often is a leak to use, no reason to teach the 3-bet.

  Applied (`pots` in `data/bb-exact.json`, from `bot/eval/threebet-footings.tsv`): of the 312 seldom 3-bets that the rough count called wrong, 148 still are: 22 against UTG, 49 HJ, 34 CO, 43 BTN. Nearly all are weak offsuit hands, the rest the weakest suited ones; no pair, no suited ace and no suited connector is among them.
  Good though the chart seldom makes them: 77, 88, 99 against UTG, 88, 99, A5s, JTs against CO. The other 363 are *Not sure*, 95 of them without a solved pot. One often made 3-bet falls behind, 82s against BTN, and is *Not sure*. The recommended play changes for one hand: 65s against CO is the chart's 3-bet again, with the call right as well.
  `threeBetOf(d, i)` judges, `solvedOf(d)` has the figures, `levelOf(d)` the sentence of 5, `settle()` puts the measured side in the place of a 3-bet (`from: "raise"`; no hand today), `noPlay()` finds a spot without a play (none today). `test/core/bb-exact.test.mjs` and `plain-claims.mjs` each work the rule out again from the file.
  **Raises to 2 and 3 bb** (`sizes` in `data/bb-exact.json`: `{to, marks, ups, pots}`; from `bot/eval/bb-sizes-marks.tsv` and `bb-sizes-footings.tsv`; how: `bot/eval/BB-SIZES.md`). The charts answer every small raise in the same way, so these have lists of their own, with all 169 hands.
  Their marks are stricter: a hand is *close* unless its mark stays with a raiser who opens an eighth more hands (2 bb) or fewer (3 bb), and with a big blind who calls what the list says; the errors hold that too. In `pots` a last 1 means that there is no judgement of the 3-bet: another raiser turns it, or it pays only because the charts fold too often there.
  `CHECKED_RAISES` in `trust.js` names the sizes; `otherSize()` lets no other through (2.2 bb too was not measured), and Practice deals 2.5 half of the time, 2 and 3 bb a quarter each. Records carry `to`, and the sentence of a turned hand names the size.
  Old answers to 2 and 3 bb were graded by the list for 2.5 bb: they count only where the list for their size bears the grade out (`otherRaise` in `guessed-answers.js`; newer ones have `fi`). `test/core/bb-sizes.test.mjs` holds all of it to the file.
* `js/why.js`: `why(d, i) -> {lines, tip, lead, plain}` (`lead`: index of the line that says most), `quiz(d)`, `hint(d)`. No Claude, no page.
  `quiz` asks and answers in words ("about one time in four"); its answers have rules in `post-claims.mjs`.
  On rivers `js/why-parts.js` adds where the gain of one play over another comes from, hand by hand (`WHY-EXACT.md`): `meet(d)` keeps it as `d.meet.parts`, and `fromParts()` in `plain.js` turns the largest gain and cost into words.
  After the flop the reason comes from `js/because.js` (`meet(d)`, awaited inside `rangeEquity(d)`; `because(d, i)`; `aimOf(b)`, the one
  definition of value, bluff and protection that Study and the tutor also use). Every sentence it can write has a rule in
  `test/tutor/claims.mjs`, which works the numbers out again from the solution; `claims.test.mjs` fails on a false sentence and on one
  without a rule. `late-words.test.mjs` does the same for hands solved ahead (`data/late`; `HANDS=20 SEED=11` for more), `late-look.mjs` prints them to read. `flop-words.test.mjs` does it for stored flops (`dealt-words.mjs` deals both), `test/study/says-more.test.mjs` for Study over the whole library (`STEP=60`; rules in `says-rules.mjs` and `group-rules.mjs`). "Mostly" needs 55 in 100 (`CLEAR` in
  `plain.js`); a hand that nothing can beat is called that, not "ahead of almost all". Larger samples: `claims-sample.mjs`, then `FLOPS=<folder> node trainer/test/tutor/claims.mjs`.
  Before the flop the reason comes from `js/preflop-why.js` (`meetPre(d)`, awaited there too; `becausePre(d)`), and
  `test/tutor/pre-rules.mjs` holds the rules (`node trainer/test/tutor/pre-claims.mjs [all | false | KIND] [hands] [lines] [tables]`).
  Sentences about what a choice earns appear only where `data/worth.json` has the line. After new charts run both checks again.
  `js/told.js` picks among rules that fit a hand equally well the one read longest ago: `told(d, code, [[id, text]])`.
  `tip` must be true of the decision it stands under: what it advises is what the solver does there, and it names a draw, a pair or an
  all-in only when there is one. `test/tutor/reason-faults.mjs` checks this without using `why.js`; `node trainer/test/tutor/reasons.mjs
  [per drill] [seed]` deals decisions from every drill and prints their reasons for reading. `chartFamily(d)` and
  `outOfOrder(view, class)` in `tutor-facts.js`: hands of the same kind on the chart, and the neighbour a hand contradicts (then it is
  called uncertain, not explained, and not dealt in practice).
* Uncertain answers: `doubtful(d, i)` in `model.js` says when the app is not sure of its own answer; the words and `grade()` both follow
* A line of their own for three pots: on flops where UTG, HJ or CO raised and only the big blind called, a play made under 15% of the time is wrong only from 6% of the pot (`EARLY` in `menu.js`, `view.wrong`, `wrongLine(d, i)` in `model.js`; measured in `bot/eval/pot-trust.md`). `margin(d)` and the lines between inaccuracy, mistake and blunder stay. A grade withheld for that has `ranges: true`, and the words name the preflop ranges as the reason, not the solution. Kept answers lose such marks when they are read (`noLonger`, `long` in `hand-results.js`); nothing stored is changed.
  it, and `test/tutor/uncertain.test.mjs` holds them together. The grade is then `unsure`, with score 100 and no loss, so ask
  `counts(grade)` before counting anything and `toneOf`/`markOf` for its colour and mark. `flatten()` leaves such answers out. Whoever
  makes a preflop decision that will be graded calls `await weigh(d, opt)` (`preflop-why.js`) first: it finds the doubts that need
  other seats' charts or equity. Stored answers keep the grade they were given.
* `js/hand.js`: a hand the player brings, as plain data; `follow`, `problem`, `vary`, `assemble`. `js/hand-solve.js` works out each
  decision and always says which part of the solver answered and how exact it is. `go("tutor", {hand})` opens a chat about one.
* Chats are drawn only through `bubble` and `liveView` in `js/tutor.js`, so anything added there shows everywhere.
* `js/leaks.js` (tutor): `analyse(sessions) -> {hands, score, evLost, byDrill, leaks: [{id, title, detail, drill, weight, n}], trend}`.
  Pure functions, no DOM. `leaks` holds proven weaknesses only; `signs` what may become one (used to deal more such spots, always worded as unproven);
  `fixed` former ones that seem gone (too unreliable to show: 10% of simulated players who changed nothing get it, 15% of those who improved); `moods` haste and late hours. Each leak has `sure`, `fix`, `topic`, `drills`.
* `js/finding-words.js`: a finding in plain words, `plainly(id) -> {what, why}`, and `examples(id, all)`, the player's own hands of that kind. A new entry in `LIST` of
  `patterns.js` or in `crowd.js` needs words there (`test/progress/words.test.mjs`). `what` never says how often or how sure: `figure` and `detail` of the finding do.
* `js/top-leaks.js`: "Your three biggest leaks", the card on Progress. `topLeaks(a, all, every)` takes proven leaks only, in the order of `costFirst()`, and the lean last (it has no price). Early signs are never
  named there, only as what the week is about. One is open at a time: the habit, the reason in words, two of the player's own hands (`go("practice", {attempt, from: "progress"})`) and a drill on just that, or
  a line that there is none practice may deal (`trust.js`). Figures and "Do this instead" are in the row below. With nothing proven it names nothing.
* Progress: the first screen of a phone (390 x 844) holds how it goes, a leak with the player's hands, and the day's next step; everything else is a row to open. `test/progress/screen.test.cjs` checks it.
* `js/how-exact.js`: how far to trust a pot with three or more players, `howExact(v) -> {id, tag, say}`, the same four words in Study, Practice and More. The figure behind it is `exactness()`.
* `js/patterns.js` decides what is proven: a kind of mistake made clearly more often than the player's others, spots of the same price compared.
* `js/leak-then.js`: "leaks then and now". Under each proven leak on Progress (`leaksView`) and My hands: was it smaller, larger, no clear change or too early to say in the last three weeks (`LATELY`), with one thing to do. The test is `gainOf()` with the limits of `gains()` (`GAIN`, `FAIR` in `tutor-plan.js`), both ways round;
  it has no limits of its own. Old answers count by today's rules because they come from `flatten()`. Own hands: undated ones are left out, typed-in and imported ones are never held against each other. Tests `progress/leak-then`.
  `compareSets(now, before)` compares like with like; use it wherever the app says better or worse, never two plain averages.
  A new habit to look for is one entry in `LIST`. After any change there run `node trainer/test/progress/run.mjs 20 28 40` (players with known
  habits, about ten minutes) and compare how often it finds them and how often it claims something that is not there; `players.test.mjs` is the short version.
  Larger pools of spots: `deal-pool.mjs`. `WEB=<other copy>/web/js/` measures another version.
* `js/crowd.js`: pots with three or more players as a subject. `playersOf(h)` is the one place that tells how many players an answer is about, `judged(h)` whether the solver
  could tell right from wrong in it. `crowd(all)` (as `analyse().crowd`) has the scores by players and street, each street against the same decisions heads-up, and the weaknesses that
  come with the crowd; those also stand in `leaks` and `signs` with the topic `multiway`. After a change run `crowd-players.mjs` in `test/progress` next to `run.mjs`.
* `js/lesson-checks.js`: when a proven lesson is asked again (three weeks, then 7 and 16 more; a week after a miss), one a day at the most. `next.checkToday()`, `go("learn", {lesson, check: true})`.
* `js/late.js`: turns and rivers solved when asked for, from stored pots (`data/late-spots.json`). A lesson's `prove: [{late: {from, at, hands}}]` deals from it: `from` "bet", "quiet", "bet bet", "bet quiet"; `at` "bet" (the raiser after a check), "face" (the big blind against that bet), "first" (the big blind to act first), "probe" (the raiser against its bet), "two" (which of two hands is the better bluff). Only one solve runs at a time, the next is worked out ahead.
* `js/late-live.js`: the pictures `measured`, `holds`, `airs` for a lesson's `live` step.
* `js/which-hand.js`: "Which is the better call?": two hands in one spot before the flop, the player picks the one whose call is worth more (`data/which-hand.json`, made by `trainer/which-hand.mjs`; rule and figures: `bot/eval/WHICH-HAND.md`). `whichQuestion()` makes a question for `askRange()`,
  `whichNow()` gives Endless a small share of them, on Hard too. Hard and easier pairs are always dealt together, or the prettier hand would mostly be right. A cause is only named where the file has one. Answers are kept under `asks` (`y: "which"`), never among hands. Mode `which-hand`. `whichQuestion({part})` asks from a list of its own for one drill, evenly mixed by itself (`bot/eval/HARD-MORE.md`): `open` ("Which is the better open?"), `three`, `big3`. On Hard `drillFeed()` in practice.js puts them among the hands of Opening the pot, Facing a 3-bet and Big blind defence (`partFor()`), and goes on with them alone when the hard hands have run out.
* `js/two-flop.js`: the same after the flop, two hands in one decision on one stored flop: "Which is the better call?" and "Which is the better check-raise?" (rule and figures: `bot/eval/HARD-FLOP.md`). `flopQuestion(drill)` lets the drill deal the flop (`make({street: 1})`), picks two hands of which one is right by `grade()` and the other graded wrong, and gives a reason out of `meet()`; without one there is no question. On Hard `drillFeed()` puts them into Facing a flop bet and Facing a check-raise; Endless asks a few (`flopNow()`). Stored like the others, under `asks` with `y: "which"`.
* `js/flop-pairs.js`: "Same hand, other flop": the same two cards against the same kind of bet on two stored flops (`pairOf`). Six pairs in ten turn the play around. A pair is only dealt when both answers are sure
  and one reason makes up most of the difference (`shares`, `reasonFor`); the figures are read again in `test/practice/pairs.test.mjs`. The second decision carries `pair`. Drill id `flop-pairs` (not in `DRILLS`; its answers count
  with `vs-cbet` and `vs-raise`). `mix.js` starts one in place of such a spot (`PAIRS`), not on Hard and not for beginners.
* `js/hand-line.js`: a hand played on. `goesOn(d, i)` names the play the hand goes on from: after one the solver hardly makes (`RARE`) nothing could be graded, so it goes on from the nearest usual one, and the button says so. The
  answer keeps its own grade. `storyOf` and `lessonOf` make the one paragraph about the whole hand: where it was won or lost by a decision, which one mattered most and why (the words of `plain.js`), the rule for next time. It speaks from graded decisions only; a decision without a verdict is
  named as not judged (`unjudged()`) and never with a hint at right or wrong: `entry()` keeps nothing of it. `low` is the note on low-stakes players, only for live $1/$2 and $2/$5 (`lowGame()`), and under a mistake only when it is about that one.
* `js/hand-story.js`: the same for a hand the player really played, on its page, in the tutor's facts (`lessonFacts()`) and on the card "Your whole hand". `ownLesson(hand, spots, {pre, won})` is null while an answer is missing. What it needs of a decision is kept with its
  reason (`said.about`, `said.low`, `reason()` in `hand-results.js`). `test/tutor/hands-look.mjs` prints such paragraphs, `test/tutor/hand-claims.mjs` holds every sentence against the decisions: a new sentence needs a rule there.
* `tips()` in `plain.js`: what tips a close spot after the flop, one habit of the other player. `lineSay(d)` there and `beside(d)` in `preflop-why.js`: the next hand that goes the other way before the flop.
* Turn and river reasons (`plain.js`): `story2()` says what the last card and the betting so far tell about the other player's hands (the card paired many of them, gave some a flush, what the flop call left, what a check gave away), `missedDraw()`, `callers()` who pays off a bluff,
  `hurts()` a card that takes away folds. Rules in `LATE` of `test/tutor/plain-claims.mjs`; read them with `DRILLS=river-bluff,turn-again node test/tutor/words-look.mjs 30 7`. `js/third-man.js`: `alone(d)` (awaited in `rangeEquity(d)`) the chances against the one who bet alone, `crowded(d)` whether the third player turns the price.
* `js/whole-hand.js`: "Play the hand out" in Practice (`mode: "hand"`). `dealWhole()` deals from the first decision before the flop: the charts play the other seats, so pots come as often as at a table, with plain folds and raises
  that everybody folds to thinned (`FOLDS`, `WALKS`), and the flop is often one where the raiser has something to decide (`TELLS`). Only decisions `trust.js` is sure of are dealt, and with only sure spots on only their pots go on. After the flop it is `fullHand()` / `playOn()` of `drills.js` with `fair`: cards and the
  opponent's play come as they fall after the flop (on Hard they are picked as elsewhere). On Hard most hands are chosen from their flop backwards (`PLAN`, `flopAsks()` in `drills.js`): a stored flop and a hand where the solver is sure and always betting, calling or checking goes wrong, each right answer about as often; the big blind is not asked for a check the solver makes with nearly everything (`d.checked`). After a play the solver hardly makes the hand goes on with one it does make (`goesOn`; `state.went`, and `state.turned`: no result is told). A hand outside the solved range (`gap` where the play before the flop was right) and a pot with a 3-bet (none passed `bot/eval/pot-trust.md`; the button's answer to it is asked, `THREES`) end it as `{over: "off", say}`, without a result. The verdicts wait until the hand is
  over unless `settings.handSay` is "now"; until then the bar keeps the figures from before the hand. At the end of a run the habit comes before the score (`habitOf()`, `habitSay()` in `lean.js`), with the hands where the solver is sure it was wrong. To measure: `test/practice/whole-hand-count.mjs`.
* `js/late-drills.js`: turn and river drills by decision (`river-catch`, `river-bluff`, `turn-again`, `river-thin`). `picks()` chooses hands by what they beat and by `lookOf()`; only sure answers, never one that every simple player gets right,
  and no grade is touched. `lateDrills()` in `drills.js` lists them; they are not in `DRILLS`, so Endless and the day never deal them by themselves. `packed: true` (`river-thin`, `how-much`): dealt only from hands solved ahead, never searched for on the device, `available` only when `data/late/` has them, which `late-pack.mjs` writes from 40 hands on; when all have been dealt they come again and the first one says so (`d.again`). Old answers stay readable. To measure: `test/practice/late-drills-count.mjs`.
* `js/late-ready.js`, `data/late/`: turn and river hands solved ahead for all turn and river drills, written by `node late-pack.mjs build|check|write WORK`. Each brings the streets it needs as the solver left them (the way to the decision and all that
  follows it), which `Tree.given` puts in place of a solve, so grade, words, Study and tutor read them like any other. Solved to half the distance of `LATE`. Files are fetched by need, about 1.5 MB of text each. `readyDeal()` in `drills.js` deals them first, each once, in other
  suits; then the search on the device goes on. A street whose ranges are not those of today's flop is not used, and a hand whose best play is another one now is passed over. Build the pack again when the flops or the rules of a grade change.
* `KEEN` in `drills.js`: how often the next card of a hand played on is looked for until most simple rules go wrong after it. It chooses cards only, never grades.
* Close spots after the flop: with two players most hands are closer than the solution can be off. `drills.js` deals a share of those on purpose (`CLOSE`, by level) and otherwise takes hands whose best play is
  at least 1.5 margins ahead (`clearer`), with each play the answer about as often as before. It chooses spots only: no grade and no rule for what is reliable depends on it. Deals that choose by the answer (`tells`) or by likeness (`sides`) are left alone.
* Shares of new spots: `needs()`/`owed()` in `drills.js` say what is set aside after the flop (what a finding or an early sign points to 30 and 15%, 3-bet pots 15% when a sign there is third or later, bets faced on the river 30%, rivers in all 35%, "Betting into a crowd" 12%, three or more players 20%; always kinds of spots, never chosen by the right answer. `tuned()` asks that drill for `weak` hands six times in ten: `deal()` in `multiway.js` then draws as the solver has it and puts other hands back);
  `dealer()` in `mix.js` uses them for Endless and `daily.js` has the same floors for today's session.
* The re-test: `js/retest.js` (pure) and `js/retest-view.js`. `go("practice", {mode: "retest", focus: id})` deals 20 spots of one weakness that was a focus, a few of them with the old habit as the right play. It is offered after 10 chances to go wrong that way, for bet sizes after 4. The size of a bet on a flop, and an answer given without a size (`sm`), are never such a chance (`traps()` in `patterns.js`), because no size is marked there. `works(plan, x)` in `tutor-plan.js` tells how each focus stands: training, ready, again or better. What a re-test has shown to be better no longer counts as a finding (`overcome()`, used by `analyse()`). Drills take `opt.tells(answer) -> weight` to choose the hand by the answer it would leave behind.
* `gains()` in `tutor-plan.js`: weaknesses that were a focus (`plan.focuses`: id, title, since when) and have become clearly rarer. Anything stricter or looser has to be measured first:
  `learns: ...` and the unchanged players in `run.mjs`, 42 days.
* To measure new charts or flops: `FLOPS=<folder of id.bin and id.json> node trainer/test/progress/deal-pool.mjs POOL.jsonl 500`, then `POOL=POOL.jsonl SEED=<new> node trainer/test/progress/run.mjs 30 28 40`. Both take `SURE_ONLY=1` for a player who has not asked for all spots (`js/trust.js`), which is how everybody begins.
  `paired.mjs` lets two versions judge the same answers, which is what tells a change from chance: twelve players do not.
* Home for a first visit is `js/home-land.js` (a show of one hand, then what the app does, all with real spots); once a hand was played or the game chosen it is the day in `js/home.js`. Tests get past the first page with `.ld-play` or by storing a `game`. `js/home-hand.js` is the hand on both, `js/chart-cloth.js` the chart in its table: it lights up with the answer, never before, and leaves out the cells under seats, bets and cards.
* `js/first-spots.js` holds three opening charts so that the first hand needs no solver. `node trainer/first-spots.mjs` writes it: run it after every change of `data/preflop.bin`; `test/home/landing.test.mjs` compares them.
* `js/review-cards.js`: `nextCard` (when a missed idea comes back), `putOff` (the same after an answer that was not graded: later, and no better or worse known) and `inOrder` (which of those due comes first: what belongs to a weakness, then what cost most).
* `go("practice", {spot})` deals a stored answer's spot unanswered, then others like it.
* `go("practice", {mode})`: `"daily"` (today's session), `"ranges"` (questions about whole ranges), `"endless"`, `"review"`, `"hand"`.
* `js/mix.js` decides what Endless deals. The setting `endless` is "both" (default), "pre" or "post"; `choice()` reads it, `fits(street)` tests a spot. It only deals what is on hand and solves beside the run.
* **Hard hands** (`js/habits.js`). Five simple players answer every decision after the flop by their own cards alone, three before it, and five others for the opener against one 3-bet (`bot/eval/VS-THREEBET.md`: none of the hands dealt there is hard). A hand is `hard` when its grade is clear (the best kind of play is graded right, another one wrong) and at least half of them
  are graded wrong; `trivial` when none is. It takes nothing but the grade, so it changes no grade, and works for stored answers too (`isTough` in `patterns.js`).
  Nobody just calls with a set or better out of habit (`sure`), so such a hand is not hard for wanting a raise. `hardSay` is "" where no reason can be seen (a suited hand before the flop, a good draw that looks like a check), and Practice leaves it out where the explanation says already what looks natural.
  `AIMS` in `drills.js` has the shares for each level; from level 2 on trivial hands are rare. `answerFor` and `EVEN` keep fold, check, call and raise varied among hard hands. The level goes by the plain hands, and stays below 3 while `leanIn` finds that the player bets far too often. The sharp flop bets (`sharpDeal`) leave out trivial hands from level 2 on, and are not used on Hard.
  The setting `hardness` is "hard" or anything else for the default ("adapts"); `hardness()` in `mix.js` reads it, beginner mode ignores it. It holds for Endless and the drills of `canHard()`, not for today's session, reviews or tests.
  Hard also deals `twin`s: hands of the same spot that look the same to all the simple players, where the plain play is right. Without them the opposite of what a hand looks like would always be right: so half of Hard, and from level 2 on part of every street after the flop on Adapts (`flop` and `late` in `AIMS`). There a place that is known is used, with a looser look-alike or any hand that is not trivial, rather than another turn or river solved, and look-alikes that no simple player gets wrong are only let in at times. After too many places without a look-alike it is a hand that only some of the simple players get wrong, and after that a hard one, so a missing look-alike never ends a drill. When no other hard hand is left `make()` throws an error with
  `spent`, and Practice says so. Hands answered on Hard within 30 days are not dealt again there.
* **Before the flop, sure spots only** (`js/pre-sheet.js`). `sheetOf` looks through every hand of every spot `sureLine` lets through (4 opens, the big blind against 4 seats and 3 sizes), once a visit; `preflopDeal` picks the spot by what is left there. Nothing is dealt that was not before.
  A hand *turns* where its clear answer is a fold in one such spot and not in another: `s.turns[k]` has the nearest, `d.turn` goes with the decision, and `turnSay` is the sentence under the verdict. Such hands count as look-alikes and come first among them; a hand met in the last 60 is dealt more often where it turns, less often where it does not.
  Among opens only one hand turns clearly (T9 offsuit), and just 25 are hard, all raises: `OPENS` deals half of those and half clear folds. When they are used up Hard throws `spent` with `again: true`; `opt.back` (the button "Play them again") and Adapts let hands of before in again after `AGAIN` others. Such deals carry `d.round` (said before the answer) and `d.before` (this very hand, said only after it, or it would give the answer away).
  A missed hand comes back in another sure spot (`moved` in `drills.js`), as often with the same answer as with the other one. To measure: `test/practice/pre-pool.mjs` (what there is) and `pre-players.mjs` (made-up players in runs of 40, 80 and 200).
* Hands played on over the streets: `playFrom` tries up to two other cards when the next one leaves nothing to decide, as long as nobody is waiting, and where the opponent's own hand mixes two plays (each at least 20%) it leans to the one that leaves a decision. So the cards
  dealt there are no sample of what comes how often, and the summary of a hand says so. Not in beginner mode.
* Scores: `rated(h)` in `leaks.js` leaves hard hands, and all answers with `hc`, out of averages, ratings, the level and goals (`averaged` takes them all while there are fewer than 10 plain answers and these are under half of the list; `tough.inAll` then says so, and the screens do too). `analyse().tough` has their own score. In `patterns.js` a wrong play that a hand looks made for has price
  classes of its own (`LURE`), so habits are found on hard hands too, but like is held against like. To measure: `test/practice/hard-deal.mjs` and `hard-table.mjs`; `hard.test.mjs` and `hard.test.cjs` test it.
* `js/flop-pool.js` (practice): flops by name, in any suits, and those solved on this device where `js/menu.js` allows them, for any seats and stacks, kept in IndexedDB `pokey-flops` (at most 48, dropped when the preflop
  ranges change). Ids look like `f:f-f-f-r2.5-f-c:100:Kd8c5h` (actions before the flop, stack, board) and stand where a library id stands in an answer's `k`.
* **Finding the right thing.** Home (`js/home.js`) is one next step and at most four doors (`doors()`, `MOST`): another door takes the place of one of them. Status (a session that runs, hands to finish) and
  the week's plan are no doors; the plan's card (`week()`) is between the two, one line on a phone; without a plan `.hm-going` says how it goes. The lower part of Practice is `js/chooser.js`: "Again" (the last three drills, read from `sessions`), a search and
  up to six doors with one sentence each. A new drill needs a place in its `GOALS`, whatever is not a drill a row in `whole()` or `skills()`; the search then finds it. Ids of drills and `go("practice", ...)` know nothing of it.
  Rows of other parts: a challenge to a friend goes in as `friends: [challengeRow()]` of `chooser()`, ten hands of the day under today's session, a friend who waits is named on Home in place of the news.
  `go("practice", {goal: "late"})` opens Practice with one kind of decision unfolded.
  `js/news.js` is the "New" line: put the newest entry first in `NEWS`; the first one not closed is shown, one a day. Settings: `newsSeen` the ids closed (one id as text in older data), `newsShut` the day of the last. Test: `test/home/find-way.test.cjs`.
  On a phone Progress has no tab: Home's head has a button to it (`.hm-prog`), and More has it in its first group.
  Its three leaks start shut under 800 px of height, so that their names and the day's button are on the first screen; turning one opens it.
* **Words that explain themselves** (`js/word-notes.js`, `settings().words`, on by default): outside Learn a poker word gets a dotted line, once a page, five at most and two in a paragraph; a tap says what it means. The meanings are those of `glossary.js`, for seats, bb, EV and two-tone those of `beginner-words.js`.
  Only running text (`p`, `li`, `dd`) is looked at, after a screen has stopped drawing; `.no-words` keeps a part out. Beginner mode and lessons mark their own words.
* **Custom solver and Multiway, first page**: `setup()` in `study-solver.js` asks who is playing and what lies on the table; everything else is filled in and folded (`details.other`: hands, pot and stacks; bet sizes and rake; how far to trust it).
  **What happened before** (`js/study-story.js`; test `study/story`): on a turn or river after a flop stored for these two players (same line, pot and stacks, suits swapped where needed) the player picks how the flop went, and pot, stacks and hands are read off the stored flop
  as in the walk. A river needs the turn as well, which is solved in the form (at most `ENOUGH` from perfect play, or it is not used). `s.base` keeps what was there before the flop, `s.story` is `{id, flop, turn: steps in the stored tree, rare, words}`; a kept spot has `story: {flop, turn}` and its hands are read again.
  Lines that leave a player with next to no hands (`none`) are listed and cannot be chosen.
  No stored flop, no story: the page says that the hands would be a guess. After a line the solver seldom takes the tree carries that (`rare`), so nothing under it is graded.
  What is folded says in its first line what is in it. The board it starts with is an example (`s.sample`): the first card tapped replaces it. The words on trust take their numbers from `LATE` and `ENOUGH` in `tree.js`.
  `list()` in `multiway-study.js` shows one word on trust for each street, from `trustSay()`; the full sentence is folded under it. Pots with one opponent are folded at the end.
* **Study's front page** (`js/study-front.js`; `go("study")` without options, and the Study tab): a search, what was open last, the way through a hand (the pot, the flop, then street by street) and every other page as a door.
  A new page of Study needs a line in `doors()`; a door has the very name its page has, and the search finds it. `js/study-find.js` (pure) reads what is typed: cards, seats, kind of pot, stack, a starting hand. A flop that is not stored is said to be missing,
  with the closest stored ones under their own names. `{mode: "flops", list: true}` is the list of solved flops. In beginner mode the tab still opens the chart. Each entry of the history stands for one place in Study, so a step back from another screen finds it.
  Tests: `test/study/front.test.mjs`, `test/study/front.test.cjs`.
* `js/next.js` decides what comes first, for every screen: starting check, today's session, a re-test that is due, the next piece of the week, a proven lesson due for a check, endless. The course is named only while there is no plan.
  Home, Practice, Learn, Tutor and Progress ask it (`nextUp`, `session`, `focus`, `nextLesson`, `going`) and never make an order of their own.
  The week's `focus()` is in every session: `daily.plan(pr)` takes its drill as `pr.focus`.
* `js/check.js` is the starting check, `go("home", {check: true})`. `meta/check`: `{level: 1 | 2 | 3, right, of, missed: [drill], when}` or `{skipped: true, when}`.
  Its answers are not hands and count in no average; `drills.profile` uses the level for the first 15 answers and the missed drills for the first 40.
* **Skill test** (`go("practice", {mode: "skill"})`): 60 hands in 5 parts of 12, no hints, nothing told before a part is done. `js/skill-test.js` (pure) has the make-up (`JOBS`, `layout`), the slots
  ("face3 stop hard": kind of decision, whether the right play stops or goes on, whether the hand is what it looks like by the simple players of `habits.js`), the level as a range (`levelOf`), what stands out
  (`findingsOf`), the next step and `compare`. `js/skill-deal.js` deals from the drills of `trust.js` only and solves turns and rivers ahead (`Deck`; a solved hand that fits no place of this part changes places with a later one of the same kind, so the make-up stays), `js/skill-view.js` has the pages (loaded when opened), `js/skill-card.js` the row in Practice and Progress.
  Every slot needs hands that Practice can deal: the big blind has no "stop hard" one, since against 2.5 bb (`CHECKED_RAISE`) no tempting fold is clear enough; `test/skill/apart.test.mjs` fails where the stock has none for a slot.
  Limits and wording rest on `test/skill` (made-up players of known strength): whoever changes a slot, a share or a limit runs `node test/skill/simulate.mjs`, and raises `VERSION` when old and new tests cannot be compared. No win rate, stake or rank among people is ever claimed.
* **Challenge a friend** (`go("practice", {mode: "challenge", code?})`): the same ten hands for two people, no hints, then both results hand by hand. `js/challenge.js` (pure) has the codes (`pack`, `packResult`, `unpack`) and who won (`compare`: plain hands decide, hard ones only when
  those are level; hard as in `leaks.js`). `js/challenge-deal.js` deals only what `trust.js` is sure of, from flops of the library, every play graded (`fits`), and opens a friend's hands again (`openHand`). A hand goes by its key, cards and a fingerprint of its answer (`markOf`): where an update changes that, it is left out for both, and under
  `LEAST` hands nobody wins. The places in `WHATS`, `DRILLS`, `SEATS` and `PIECES` are in every code sent: only add at the end. A code is a stranger's text: `unpack` lets only known shapes through, and nothing in it is shown. A link has it behind the `#` (`route` in `app.js`), so no server sees it.
  By name between accounts: `api/challenges` and `api/challenge` (`server/src/challenges.js`, with who may read what). A friend's answers come only once one's own are in, and are not stored on this side.
* **Daily challenge** (`go("practice", {mode: "daily10"})`, `js/daily-view.js`): the same ten hands for everybody on one day, one go. Not Today's session: it is in no average and chooses nothing to practise. The hands are not dealt on the device but read from `data/day/<YYYY-MM-DD>.json`,
  `{v, day, code: as of a challenge, streets: {place: [street as in late-ready.js]}}`, with `index.json` `{days}`, written weeks ahead by `node daily-ten.mjs [DAYS] [FIRST DAY]`. A day that is on the site is not changed. **After a change of grading, flops or charts** run `node daily-ten.mjs check`, then `node daily-ten.mjs replace` (new hands only for those that fail). Until then such a hand costs nothing: `openHand` sees by the fingerprint that its answer is no longer the same, the page skips it, and it counts for nobody; the result says how many were left out, and with fewer than `LEAST` left no winner is named. New turns and rivers must clear `lateLine` by half as much again (`ROOM`). **The list ends**: run it again in time, a day without a list shows "No hands for today". `node daily-ten.mjs check` says which
  hands an update of flops, charts or grading would leave out. The day is the player's own (`day()`), and a run belongs to the day it was begun. The hands are played and the rows drawn by `js/challenge-view.js`. The hosted copy has all days in two files (`pack.mjs`), loaded when the page is opened. Others' answers: `api/daily` (`server/src/daily.js`), only once one's own are in.
* `js/daily.js` plans the daily session, `js/range-questions.js` makes and records the questions about ranges. Neither touches the page.
* How the player plays, all optional: `game` ("live12", "live25", "online", "unsure"; missing means not asked yet), `seats` (6, 7 or 8: Study, hand entry, Play and Practice), `money` (true: dollars in Practice and on Home), `opens` (0 for the chart's sizes, 4 or 5 bb: the first raise in practice at 100 bb or more with no caller or limper; the charts were trained on 2.5 and 4.2).
* **Say why first** (`settings().thinkFirst`, off by default; `js/think.js`, `js/reasons.js`): after the action, and before anything about the answer shows, the player taps one or two reasons or types one.
  `reasons.js` offers them from what the player can see and judges each from the solver's data: `main`, `minor` (true, but not what decides it), `wrong` (only where the data shows it) or `unknown` ("can't tell"; always for uncertain answers).
  Claude only sorts typed words under those reasons. Where the two differ the data's verdict stands, and what the data cannot settle is shown as Claude's view, not checked. The action's grade never changes.
  Kept with the answer as `why`: `{r: [{i: reason id or null, v, x?, q?: the player's words}], v: main | minor | wrong | mixed | none | unknown | null, t?: typed text, late?: 1 (picked after the answer, not counted)}`. A wrong one also keeps the finding as `s`; `o: 1` marks words the app could not match without Claude.
  Without Claude `js/own-words.js` matches only plain statements in typed words to a reason (`sortWords(text, ids)`), never one with a "not", an "if" or a doubt in it; for the rest the page says that it cannot tell.
  `js/reasoning.js` finds which kind of wrong reasoning comes back: `reasoning(flatten(sessions)) -> {given, open, plays, slips, beside, sound, kinds, lead}`. Only judged reasons given before the answer count, one hand once, the last 30 of a kind.
  Named from 3 wrong ones on, "a habit" only from `HABIT` on and when somebody who goes wrong once in four times would hardly ever get there (`luck()`, `LUCK` in `reasons.js`). Shown under "Your reasons" in Progress (`js/reasoning-view.js`), told to the tutor (`reasoningFacts`),
  and one line in "This week" (`weekLine`) while no weakness in the plays is proven. `test/tutor/reasoning.test.mjs` counts every number again and holds what a kind says against the real findings: a new kind needs an entry in `FOUND` there.
  "They never fold at my stakes" and the like have ids of their own (`pool-calls`, `pool-bluffs`): never offered, only found in typed words, and always `minor`, for the solver knows no such players.
* **A page of Study says the plan and keeps the rest one tap away** (`js/study-fold.js`): the idea of a range shows three sentences (`leadOf`), the rest behind "Read on"; every other block of text on a flop, turn or river page is a closed row, `fold(id, title, el)`, which stays open while the app is. Warnings, marks of trust, a rough solve, the player's own note and the answer to what was tapped stay in view. A new block there comes in a `fold`.
* **After an answer in Practice** (`feedback()` in `practice.js`, `coachPanel()` in `coach.js`, order at the end of `css/practice.css`): verdict, the whole reason, "At low stakes", the rule, then rows (`fold`), then buttons. The first three and Next are to be in view at 390 x 844 without scrolling; the reason and the low-stakes line never go into a row. `parted()` lets only named kinds of sentence wait, never by count. A row stays as the player left it for the next hand; the tutor's opens by itself when Claude has written there. Marks of trust stay in view.
* **Study explains by itself** (`settings().studyExplain`: "full" by default, "short", "off"). `js/study-say.js` `say(at, k, combo)` gives the app's own words: for a hand those of Practice (`plain`, `flips`, `lowStakes`),
  for a whole range sentences of its own, each with a rule in `test/study/says.test.mjs`, which fails on one that is false or has none. `limitOf(v, tree)` there is the one place that decides what may be said: `ungraded: true` or `graded: false` on a tree
  or a decision means the play and nothing about costs or grades; a flop solved on the device without such a mark gets no words at all. `js/study-tutor.js` decides when Claude is asked (`teller`: 1.5 s on one spot, one request at a time, given up on moving on, `DAILY` a day on a device,
  kept under `pokey-study-says` by solution, hand and stakes), what it is told and what its answer has to pass; raise `VERSION` there with any change to the request. Uncertain answers are never sent. `js/study-explain.js` is the panel; `says.told(ctx)` lets a chat go on from the words on screen (`ctx.said`, `chatFor` in `tutor.js`).
* **At low stakes** (`settings().lowStakes`, on by default; `js/low-stakes.js`, `js/low-players.js`): a part of its own under the solver's reason, on what to do differently with this hand against usual low-stakes players.
  `meetLow(d)` after `rangeEquity(d)` looks up what it needs (`d.low`), `lowStakes(d, i, {simple})` gives `{rule, text, same, wrong}` or null, `lowLines(d, i)` the same for Claude. A judgement, never a solver result: it touches no grade,
  and a wrong play that it points to is still called wrong first. Assumptions, sources, rules and how often each pointed the right way: `LOW-STAKES.md`. A new rule belongs there, in `test/tutor/low-stakes.test.mjs`, and measured with `test/tutor/low-measure.mjs`; `low-look.mjs` prints dealt spots to read.
* **Beginner mode** (`settings().beginner`, false unless the player turns it on: "New to poker" in `setupCard({alone: true})`, which also answers how they play with `unsure`, or the switch in Settings; `setBeginner(on)`). `js/beginner.js` has the steps, `js/beginner-words.js` the words, `js/beginner-view.js` what is shown. Off, every path is as without it. It changes what is dealt, how much is shown and how it is said, never a grade.
  *Dealing*: `STEPS` 1 to 3 name a few drills (`within(list)`) and how far the best play has to be ahead of every other one (`lead`, 5%, 4% and 2.5% of the pot after the flop); `eased(d, opt)`, called by `tuned()`, passes the step on as `opt.clear`, and `preflopDeal`/`postflopDeal` then deal only hands that pass `clearHand(d, step)`: every other kind of play is graded a mistake or a blunder.
  It is asked after `trust.js` and `menu.js`, so it only leaves spots out. Folds, calls and raises get fixed shares as the answer (`SHARE`), or the clear hands would nearly all be folds. Flop bets of one's own are in no step but the last: the few clear ones are nearly all bets in position and all checks out of it. A spot without a clear hand is dealt at level 1 and does not count for the step.
  *The next step* comes after `NEED` right of the last `OF` (10 of 12) answers dealt for the step, counted from the stored answers (`st`) by `standing()`; nothing else is stored. In step 4 nothing is left out and the level is 2 at most.
  *Shown*: `simple()` and `figures()` stand for the settings `simple` and `showEv`: what the player chose, or without sizes and without values in this mode. Read them and not the settings. Hands are not played on to the next street, unless `playOn` is set. `explainWords(els)` makes poker words tappable; a word that new sentences use needs a line in `beginner-words.js`.
  *Said*: the app's sentences are those of `plain.js`, with a few phrases said more simply (`SIMPLER`); each can be turned back, so `test/tutor/beginner.test.mjs` holds them against the solution by the rules for everybody. Requests to Claude end their rules with `TEACH` (`taught(text)`), and kept answers have `|new` in their key.
  Study starts with the chart, the hand and its reason (`.bg-study` hides the rest until "Show everything").
* A sitting in Practice (answers less than 60 min apart, whatever the drill): a flop rests until a third of all boards have been dealt since, `unseen()` in `js/drills.js`; suits do not make it another one. Longer would run out of the common kinds and end a sitting with pairs and one suit. A missed idea comes back in the
  same run some 4 to 6 spots later, never more than one in four spots, with other cards on another flop (`comeBack()` in `js/practice.js`: Endless, drills, the day's session where it takes the place of a new spot of the same drill). Before the answer nothing says so. The
  summary deals the missed hands again (`playAgain()`): the player has just seen them, so those answers (`d.twice`) are not stored. Back from Study within 30 min, Practice shows the answer the player left.
* `test/practice/steps.test.cjs` draws every step of 69 played-out hands at six widths and the heights a phone leaves the table: overlaps, bets nearer to another seat, moves without a cause, small writing.
* Practice settings: `simple` (answers without bet sizes), `playOn` (a flop decision continues to the turn and river), `playOut` (false, "fast", or true, which is the default: decisions after the flop are led up to by the hand itself, `js/playout.js`), `playOutAsked` (after three replays skipped by hand in a row the question offers once ever to turn `playOut` off), `allSpots` (false by default: practice deals only the spots the solver is sure of, listed with the reasons in `js/trust.js`; `offer()` in `drills.js` refills `DRILLS` after a change). The tests of the other drills set `globalThis.pokeyAllSpots`; `dev.mjs` does it for browser tests when `TEST_FLOP` is set. `js/defend.js` with `data/defend.json` (made by `trainer/defend.mjs`) says what the big blind's answers to a 2.5 bb open are worth, so close hands count either way; a hand's values are used only while the chart answers as it did when they were measured.

Import other people's modules lazily (`await import("./tutor.js")`) inside try/catch where they are optional, since they may land later than yours.

## Whole ranges, and facing a bet

* `js/range-practice.js` (screen `range`, `go("range", {id, steps} | {match} | {from})`): one flop decision, and the player says what every hand does, by kind of hand or on the grid. `range-spots.js` picks the decision, `range-score.js` judges, `range-words.js` says what was misunderstood, all without a page. Turns get marks and a cost, but no level (`levelOf` was measured on flops), and are left out of better or worse in Progress.
  Only stored flops with two players: `lineup()` throws for anything else, and a file that does not arrive gives no question. What a hand gives up is `grade()`'s loss, so a hand whose plays are worth the same is right either way, and what the solution cannot settle counts neither way. Each hand counts as often as it is dealt, with the other range's cards taken out.
  First bets cost next to nothing whatever one does, so `telling()` leaves out decisions where one action with every hand is as good, and `levelOf()` has other limits for them than for the answer to a bet. `test/range/sizes.mjs` shows what the limits rest on.
  Three ways to answer: *Quick* (kinds of hands without sizes, `plain()`: graded as Practice does without sizes; before a bet a kind can be *Mixed*, `MIX`, which is judged as two halves), *Sizes*, *By hand*. `beside()` puts every kind next to the solver's play and calls it off only where it cost something.
  A turn (`turnsOf()` in `range-spots.js`, `go("range", {street: 2})`) follows a stored flop on a way the solver takes at least `RARE` of the time and is solved on the device like the turns of Practice. It is not dealt where more than `UNSURE` of the range has no sure answer.
  `js/range-progress.js` keeps the results (`meta/range-paint`, now with `v` level, `s` street, `o` kinds that were off, `ms`), says on Progress whether they get better, and gives `rangeTimes()`: a range counts as one spot of its day (`activity(..., more)`).
  A flop of a pot that `trust.js` is not sure of (`!sureEntry() && onlySure()`) shows only where the player and the solver differ: no mark, no cost, and nothing is kept.
* `js/facing.js` and `js/facing-report.js` (Study, Solved flops, "Facing a bet"; `{facing: true, match}`): fold, call and raise against each size over all stored flops of a pot. Sizes come from the files. A flop where the bet is made less than `RARE` is left out and counted. Averages need `FEW.all` flops, a kind of flop `FEW.kind`; a sentence needs a difference far beyond chance (`SURE`).
  The figures are `face` in `data/flops/index.json`, written by `trainer/index.mjs` with the same `facesOf()`; with an older list the page reads them from the flops, one after the other.
* `js/hands.js` and `js/hands-report.js` (Study, Solved flops, "What each hand does"; `{hands: true, match, job: "bet" | "33" | "75" | "130" | "all", kind, tex}`): what each kind of hand (`KINDS` in `range-score.js`) does on the flop, over the stored flops of the pots in `POTS`,
  which are the ones the solver is sure of. The raiser's bet after a check, and the big blind's answer to each size. What is a mistake is `grade()`'s word, all sizes count as one play, and shares are shown to the nearest 5%. The figures are `data/flop-hands.json`, written by
  `trainer/hands.mjs`, which `index.mjs` runs after a new list; `test/study/hands.test.mjs` fails when they are not those of the stored flops. A new sentence in `lessons()` needs a rule there.
  `job: "r33" | "r75"` is the raiser's answer to a raise of that bet: only flops where the bet and the raise are both really made (`RARE`).
* `js/turns.js` and `js/turns-report.js` ("Turn cards"; `{turns: true, match, line: "0.0" | "0.1.1" | "0.2.1" | "0.3.1", kind, flop}`): on which turn cards the raiser bets after the flop was checked through, or bet and called, with which sizes and hands, and what the big blind answers.
  The figures are `data/turns/`: `index.json`, and for a pot `{pot}.json` with its averages, statements and a row for each flop, fetched when the page is opened. The 49 cards of each flop are in it too (`cards`), or for a pot of more than 200 flops in `{pot}-cards-N.json`, fetched when a flop is shown. All figures are in `turns-full/`, which only the tests read. They are written by `node turns.mjs FOLDER` from flops whose 49 turn cards were all solved by `engine/src/bin/turns.rs` the way the app solves a turn (`TURN`, `LATE` in `tree.js`), so a card opened from the report shows the same play. A flop is refused when it was solved
  from another flop solution than the app has, with other bets or less exactly. A way through the flop that is rare (`RARE`) is not in it; a line with fewer than eight flops gets no average. A flop that is solved again drops out of the report (`current()`) until its turns are, too. Plan for more: `bot/eval/turn-report-plan.md`.
* `js/rivers.js` and `js/rivers-report.js` ("River cards"; `{rivers: true, match, line: "0.0" | "0.1.1" | "0.2.1" | "0.3.1", way: "x" | "b", kind, every}`): whom each kind of river helps after the turn was checked through (`x`), or bet and called (`b`: the raiser's most used size), next to the other rivers of the same turns. Counted from the ranges the solved turns end with, never solved: it says who gains, not who bets, and nothing is graded.
  `view: "play"` ("What to do"): how often the raiser bets the river after each way there, how often the big blind bets first, its folds by size, and why, from solved rivers (6 turns x 8 rivers a way). Shares to the nearest 5%, only where `figure()` finds the error of the draw under 5 points; nothing behind a 130% flop bet, nothing of single flops, nothing graded. A kind of river is named only from a gap of 8 points on more than 4 of 5 flops.
  `data/rivers.json` is written by `node rivers.mjs FOLDER PART OF FILE` over a folder of stored turns (in small lots with `MOST=25`: what the pages keep fills the memory) and `node rivers.mjs join FILE.. SOLVED`, where SOLVED comes from `node rivers.mjs solved RIVERS PICKS.json SOLVED` over the solved rivers (kept outside the repository, `../bot/eval/river-report-plan.md`); run it again after new turns were stored. A flop solved again since is left out until then. An average needs 8 flops, a lesson 2 points of equity on more than 4 of 5 flops. `test/study/rivers.test.mjs` counts it all again.
* `js/next-card.js` and `js/next-card-view.js` ("Every turn card", from a stored flop; `{next: flop id, line, hand: combo, card}`): the 49 turn cards of one flop by what they do to the board, how often the raiser bets each after the big blind checks, which cards help whom, and what one hand does on each. No grades.
  The figures are `data/next/` (about 18 MB, `index.json` and files of `PART` flops, fetched when the page is opened; the flop's own page asks only for the index and hides the link without it), written by `node next-card.mjs FOLDER` from the same folder as `data/turns/`, checked the same way (`solved()` in `turns.mjs`) and read back before they are written.
  Plain numbers, and one digit for each hand (`ABOUT`). In the hosted copy these files, and those of `data/turns/`, have names that change with their content, as flops do: `names.next` and `names.turns` are their lists, `files` in them says where each one is. `is` ties a flop to its solution: one that is solved again shows nothing until its turns are, too. One hand's play is known in sevenths, so the page only says bets, checks or both; its reasons are facts of the cards and its share of the pot against the big blind's hands at the end of the flop.
  `job: "lead" | "answer"` asks the same of the big blind: which cards it bets first, and how it answers the bet the raiser takes most there (`JOBS`, `askedOf()`). Those figures are `data/next/bb-*.json` (about 20 MB, `ABOUT_BB`), fetched only when they are asked for. A hand's share is then taken against the hands the raiser bets, next to the price of the call.
* `js/flop-find.js` and `js/flop-find-view.js` ("Find a pattern"; `{find: true, tex: [], does: [], pot, seat, open: match}`): the stored flops of all pots by `FACETS` and by what happens there (`DOES`). `patterns()` tells a kind of flop apart only where it differs from the other flops of the same pot in three of four pots (`APART`).
  Why: `js/flop-why.js` over `data/flop-why.json` (written by `node flop-why.mjs` from the stored flops, run it after new flops came in: a flop without its own figures has no part in the reasons). A reason is told only where these flops differ in it (`LEAST`) and the play goes with it on the OTHER flops of the pots, too (`GOES`).
  "Practise this pattern" is a custom drill with `study: {flops: [keys of FACETS], role: "agg" | "def", seat}`, dealt like any other; it is offered from `ENOUGH` flops on that `gradable()` in `drills.js` finds, which counts only what `trust.js` is sure of, and only where the pattern is there in the pots of those flops, too (`holdsIn()`). `FACETS` are in `js/flop-kinds.js`.
* `js/openers.js` and `js/openers-report.js` ("Compare the seats"; `{seats: true, two, tex, board}`): the same flop after a raise from UTG, HJ, CO or BTN, all called by the big blind. Only flops stored for every seat shown are compared (`sharedBy()`), so averages never mix up the seat with the sample.
  `now` in `data/flop-hands.json` holds the raiser's equity and both sides' share of a good top pair or better. `with` holds the weight of a flop among those that these seats share: the pots have unequal numbers of flops, so the weights of the list would not do.
  "Practise this" in both is a custom drill whose description has a part of its own, `study: {match, job, kind, tex}` or `{seats, tex}` (`handDrill()`, `seatDrill()` in `hands.js`; not in `SPEC_HELP`, the tutor does not write it).
  `dealFrom()` chooses flop, size and kind of hand by the figures; `studyDeal()` in `drills.js` deals them. A part of the hands comes from the nearest kinds with the opposite answer, and which side they are on follows what
  was dealt so far, so that neither "always fold" nor "always go on" does well. Too few flops (12 for the hands asked for, 8 for the others): a sentence instead of the button. The raiser's own bet has no such drill,
  since a bet is hardly ever graded wrong there; the seat drill is the big blind's answer for the same reason.
* `js/hand-river.js`: "Street by street" in the Hands tab of a stored flop's walk: the picked hand (one pair of suits, `suitsOf()`) at each of its decisions along the line, with what the solver mostly does and one sentence on what the card did, whom the hand beats and what the play does.
  Reads solved streets only; the button deals the hand on (`onward()`: both players' most usual plays, then a random card, solved like any turn or river). Nothing is graded, no play is called close: under `margin()` the gain is called small at most. Rare lines get no reason. Test `study/hand-river`.
* `js/flop-notes.js` (no page), `js/flop-notes-view.js`, `js/flop-pair.js`: "Remember from this flop" in the Overview of a stored flop, at most six points with their reasons, and two flops side by side
  (`{pair: [id, id], job: "bet" | "answer", k, choose}`), also the same flop after a raise from another seat (`others()`). `contrast()` finds the flop that looks alike and is bet differently. All bets count as one play and shares go to the nearest 5%.
  A mistake is named only by `grade()`, in pots `sureEntry()` allows, and only if it costs less than a quarter of the pot: dearer ones hardly anybody makes. Every sentence has a rule in `test/study/notes.test.mjs` (`EVERY=4` takes one flop in four); a new one fails until it has one.
* One card higher or lower (`study-walk.js` `stepCard()`): the `-` and `+` beside the turn or river card in the line, and the same two keys. `nextCard()` in `study-parts.js` goes up or down in the same suit past cards on the board
  or in the combination looked at. `carry()` takes the line over (`sameAct()`: the same action, the nearest size) and solves what it needs while the old picture stays; another step, or going anywhere else, stops it. `cardPair()` and `cardSays()` in
  `flop-notes.js` say what changed for the hand, for both ranges and for a kind of hand, on top of `pairSays()`, `changes()` and `handOn()`; a card's hands are named as a reason only where equity and strong hands point the same way. Nothing is graded.
  Every sentence is counted again in `test/study/card-step.test.mjs`; the page: `card-step.test.cjs`.
  Side by side also takes the same flop with ONE thing changed before it (`others()`: the raiser, the caller or the size of the open; never two at once). `{pair: [id, id], job, look: "both" | "gap"}`: both charts with the clearly different hands marked, or one chart of the difference. "No clear difference" stands for less than 10 points for a whole range (`LINE.sure`) and 20 for one hand or kind (`CLEAR`).
* `js/line-notes.js` (no page) and `js/line-pair.js` (Study, stored flops, "The same card after another line"; `{mode: "flops", id, lines: [steps, steps or undefined], k, look}`): one decision on a turn or river after two ways to the same cards. The flop is the stored solution; the streets after it are solved here with the usual menus, one after the other.
  `waysOn()` leaves out what the solver hardly does (`RARE`), and `follow()` takes the later actions over by their share of the pot (`likeAct()`; the pots differ, so chips would not do). A line that turns out rare further on is not compared: `lineSays()` says only that. Figures come from `sideOf()`, sentences from `pairSays()` and `handStep()` in `flop-notes.js`, charts from `flop-pair.js`,
  with their limits: under 10 points for a range or 20 for a hand is no clear difference. Nothing is graded. Every sentence is counted again in `test/study/line-pair.test.mjs`; the page: `line-pair.test.cjs`.
* `js/group-say.js` (no page): under the actions of the walk, one sentence on the hands a filter leaves: how often they bet or stay in next to the others, and why where the figures show it. The filter has a part `holds` (`holdsOf()`, `holder()` in `study-parts.js`: cards of the flush suit, ranks of the board, ranks of the best straight, or "none"); spots kept from before do not have it.
  A card held is compared with hands of the same kind without it, weighted by the kinds of the group. Under `LINE.play` it is "No clear difference"; a filter by action or EV gets no sentence, for it was chosen by the play. Nothing is graded. Only `study-walk.js` asks for it (`blockers: true`), the pages for three and more players do not. Tests: `group-say.test.mjs`, `group-say.test.cjs`.
* `js/study.js` keeps what its pages in the history stand for in `sessionStorage` (`pokey-study-pages`, this tab only), so a reload, and back and forward after it, open the same place. A page whose options are not plain values is left out and opens the front page.
* `js/card-groups.js` (no page): in the Runouts tab of the walk (`study-runouts.js`, two players only) every next card by what it does to the board (`CARDS` and `cardKind()` of `turns.js`), weighted by how often it is dealt, and one sentence. For the equity alone it says which kind of card changes most who is ahead; once ALL cards of the street are solved, which kind changes the plan most and why. Before that it says only how many are missing: the cards solved first are no fair sample.
  A plan changes from `PLAN.bet` on (`PLAN.few` for one or two cards) and only if three of four cards go the same way; else "No clear difference". Nothing is graded. Tests: `test/study/card-groups.test.mjs`, `card-groups.test.cjs`.
* `js/pre-seats.js` (Study, Preflop, "Every seat on one chart"; `{mode: "preflop", seats: "open" | "bb", to, k, only}`): from which of the four seats UTG to BTN (LJ to BTN at 7 and 8) each hand is raised first in, or against whose raise to 2, 2.5 or 3 bb the big blind plays it.
  It sorts by the measured side (`openOf` records on `pf.measured`), else by the chart's commonest play, and by nothing of its own: `test/study/pre-seats.test.mjs` holds every play to `grade()`. A hand that is played against one seat and folded at a later one is "not settled" and stands in no list. A reason that sets two raisers apart needs `LINE`; without one none is given. Every sentence has a rule in that test; the page: `pre-seats.test.cjs`.
* `js/pre-own.js` (Study, Preflop, "My own chart"; `{mode: "preflop", mine: true, what, seat, to, k}`): the player's own chart for the eight decisions of `pre-seats.js`. `meta/ownchart-<what>-<seat>-<to>`: `{kind: "ownchart", what, seat, to, raise, call, t}`, both lists as range text; `seat` 0 to 3 is UTG (LJ at 7 and 8) to BTN.
  A difference to our chart is named only where `grade()` calls the player's play wrong; everywhere else the page says that theirs is as good as far as we know. Nothing is counted, no drill and no grade reads these charts, and the tutor does not get them. Tests: `test/study/pre-own.test.mjs`, `test/study/pre-own.test.cjs`.
* `js/spot-note.js`: a note of the player's own on a decision in Study (stored flops and what follows them, and before the flop). `meta/spotnote-<mark>`: `{kind: "spotnote", key, group?, text, name, sub, opts, t}`, at most `MOST` characters, always shown as text. `key` is the flop's name and the steps, or `pre|players|stack|line`; `group` is the flop. Nothing counts them, and the tutor does not get them.
* `betFindings()` and `betSentences()` in `facing.js`: "What the pattern teaches" over the list of solved flops, with the same strict line as `findings()`. Where nothing stands out it says that.
* **The full test run**: `PW=<playwright>/node_modules node test/run/all.mjs OUT` in `trainer/`: all browser suites, node tests, the server's tests and the WebKit part side by side, longest first (`times.json`,
  renewed with `SAVE=1`), with a table at the end. New `*.test.cjs` and `*.test.mjs` files are found by themselves; a browser suite of the tutor is added in `jobs.mjs`. A suite that fails runs once more alone
  and is then called "passed on second try": look at its first FAIL lines all the same. Long suites run in parts (`SPLIT`, `part.cjs`: `share(list)` around the outer loop). `names.mjs OLD NEW` shows whether a check
  got lost, `timing.cjs` where a suite spends its time, `release.sh` holds the checks of a release. A wait for a number of rounds or seconds must be followed by a check that what it waited for has happened.
  `QUICK=1` runs only what must never break (`quickJobs` in `jobs.mjs`): opening the app in Chromium and WebKit, a graded hand before and after the flop, Study, Tutor, Progress, the grading rules, the hosted copy and its scan. About three minutes.
  The node tests that load `tutor/app.mjs` get an equity that was asked before from memory (`memory` in `core/shim.mjs`, `MEMORY=0` turns it off).
* Tests: `test/range/*.test.mjs` and `test/range/screen.test.cjs`, with `FLOPS=<folder>` on a library that is not in the app yet.

## Pictures and links in the tutor's answers

Claude writes a marker on its own line, `[[kind key="value" ...]]`; the app draws it. Claude names what to show, and every
number comes from the solver, charts or stored trees. Modules: `js/tutor-marks.js` (parsing, and `showHelp`, the text that
teaches Claude), `js/tutor-spot.js` (lookups, no page elements), `js/tutor-pictures.js`, `js/tutor-cards.js` (links, solve,
way back), `js/tutor-show.js` (`render`). Styles: `css/tutor-show.css`.

**Drawing an answer** (any screen that shows tutor text should use this, not `markdown()`):

    render(text, {chat, index, live, into, keep, leave}) -> Element

`chat` a `Chat` from tutor.js and `index` the turn in it; `live: true` while text is still arriving, passing the element from
the last call as `into`; `keep` a Map shared between redraws of one container (never between two containers); `leave()` runs
before a link opens another screen and returns a function that brings the chat back. `render` is safe on any text.
A replacement for `Chat` needs `ctx: {decision}`, `place`, `attempt`, `rebuild()`, `shownIn(index)`, `noteShown(index, marker, x)`.
Outside a decision, a topic context may carry `place`: `{line, stack, players}`, `{flop, steps}` or `{tree, steps, names, title}`.

**Where** (shared by all kinds): nothing = the chat's decision; `then="call; Th; check"` walks on from it; `line="f f f r2.5 f"`
with `stack=40` a preflop spot; `flop="BTN vs BB, Kd8c5h"` a stored flop. `who=` me, them or a seat.
In a chat about a pot with three or more players a marker without a place means that pot (`findSpot` gives a spot with `crowd: true`,
`node`, `live`; ranges go by seat). All pictures but `spots` and `solve` work there, and `tutor-show.js` puts `crowdRough()` under each one and
into what Claude is told; lookups carry the same words as `how_rough`. The words follow the table `DOUBT` in
`multiway-lib.js`, the only place that says what is graded: `null` for a street and a number of players (2, 3, 4 and more) means that nothing there is. So it is on
every flop with three or more players, on stored turns with three or more, and on turns and rivers with four or more that are solved on the device: no grade, no examples, and no word that a play is right or wrong, a fold included.
Graded are stored rivers with three and with four players (the two stored rivers with four were priced mark by mark; `pots.test.mjs` fails when another is added without that check), and turns and rivers with three players solved on the device. `limped` and `facing` can close a part
of a street with three; `faced(acts)` tells a decision facing a bet, also from stored choices. Everything else follows the table: `gradedStreets(plan)` and `deals(drill)`
say what Practice can deal at once (a drill with nothing left is not `available` and leaves the list), `comesUp(drill, street)` also counts what the device solves while the drill runs, re-tests and the lessons' questions go by them, `notGraded()` has the words,
and `noLonger()` in `guessed-answers.js` leaves out the grades given there earlier; what is stored stays. `test/multiway/closed-lines.test.mjs` closes each line in turn. With a place at hand use `roughAt(node)`, which knows the kind of pot and whether a bet is faced. No hand is called a bluff or a value bet there.

**Three-way flops with marks** (made by `three-flops.mjs`, whose `GAIN` names them: AhJd3d, KhJsTd, KcTc7d, Js8s4c, AhTh6s, Qs9c4c, JhTh9c and JcTd4c, all BTN raise and both blinds call; `node.marked`, `d.marks`): only flops that passed the marking test one by one. A play is in
`d.marks` where both of two separate solutions put it far behind the best one: more than 20% of the pot by the solution's own figures and more than 10% by its exact judge, by the judge both with the player's own play on turn and river and with the best play there (the second since 31 December 2026; it only took marks away). 45 marks are out one by one (`OUT` in `three-flops.mjs`): another solver prices those plays under 1% of the pot, or they are the same play. A bet or raise that the range makes under 3% of the time in one of the two solutions has no mark either (`RARE`), except on AhTh6s and AhJd3d (`CLEARED`), where a solve of the other solver's own agreed on just these bets. `DOUBT` stays `null` there and nothing else is graded. `grade()` gives a
play in `d.marks` "mistake" without a price, and any other one `{grade: "unsure", open: true}`, shown as "Not marked". Never call an unmarked play right, good or best, and name no better play: about half of the big mistakes
have no mark (41 to 53% by weight, AhTh6s the fewest and KhJsTd the most), and which play is best was not measured. `d.ev` is null, the files hold no values. `d.rough` is set, so such answers are not kept and count in no score: an average of nothing but mistakes would be unfair. Only cards kept with a chat hold marks (`mk` in `tutor-spotcard.js`); `mv` names the rule they were given by, and without it none of them counts.
The words stand once, in `how-exact.js` (`MARK_SAY`, `NO_MARK`, `MARKED_PLAYS`); the tutor gets them from `markLine()` in `tutor-crowd.js`. They are dealt only by the drill `mw-flop`, only with "Every kind of spot", never as the start of a device's own turn in Practice.
The files are laid out like any other pot, but a street with `marks` in its head has 1 or 0 for "marked" in the place of the values. Another flop, pot, seat or stack needs the test first; As9h3c, KhKd7h, 5c3h2s, 9d4s3c, 8s6s3s, Kh7c3s, JsJh7s and Th8s2s were tried and failed, KsTc2c ran out of time, and none of these may come in. `test/multiway/marked.test.mjs` holds the marks against the counted costs in `test/multiway/counted/`.

**Live multiway solves** (engine requests, `engine/src/crowd.rs`, which describes every field): `multi` sets up a turn or river with three to
eight players, `multiMore` solves on for some time and says how far it is, `multiNode` gives one decision with the worth of every action,
`multiStreet` the whole street in the form of a stored pot. One spot at a time shares the engine with `solve`. Grade an answer only when
`settled` is true: that is the one place where the limit is kept (`crowd::SETTLED`). Multiway flops are refused; use the stored pots.

**Going on after the first answer** (`goOn` in `js/multiway-solve.js`, `js/spare.js`): a settled turn with three or four players gets up to three times the
work while nobody waits: in Study as long as the turn is open, in Practice (drills with three or more players) for the spot on the table, while its hand is
played and the player thinks. The better street replaces the old one at twice and at three times the work. Everything else goes first, and only one
solve runs at a time. An answer that was given keeps its grade: `d.multi.latest()` is called once, just before grading, and swaps in the best
solution so far. The margin keeps the share of the pot of the first answer (`held`): the better figure has not been checked with a browser's memory yet. Study shows the first improvement with quicker values (`draft`), which never grade: `priced()` gives the place to grade by. On a computer Study goes on with a slow street until it is settled (`patient`). A phone rests half a minute after the last tap and
gives a spot 20 s unless it says that it is plugged in, which only Chromium does. A street that something was solved on top of stays as it is.

**Shares of the pot in multiway pots** come from dealt hands in the file, so they can be off by two points. On a river against one or two opponents `PotNode.at(c)` counts them exactly (`hand.exact`).
`side(d)` in `multiway-read.js` (what can be read off a multiway decision without the list of pots; Home needs it without the drills. No module waits for a file while it loads: `flopsIn`, `potsIn` and `listsIn` in `drills.js` and `multiway.js` resolve once the lists of flops and pots are here or are not waited for any longer, `DRILLS` is filled again then, and `isSure()`/`isWide()` go by a flop's name, never by the list) says whether a hand has the price: 1, -1, or 0 where the figure is too near to say, and then no sentence claims a side. `reasons.js` goes by it too: 0 is "Can't tell." `test/multiway/river-share.test.mjs`.

**Multiway decisions** (`multiway-lib.js`, `multiway.js`): a Decision with `multi` comes from a stored pot with three or more
players. It has no `view` and `eq` is null. `limits` gives, per action, the bb by which its value can be off; `grade` never calls a
smaller loss wrong. `multi` answers what screens ask: `why(i)`, `hint()`, `facts()`, `exact()`, `panel()` (all ranges), `flips()`.
Its key is `mw|<pot>|<place>`; `replay` and `similar` in drills.js take it like any other.
Every sentence of `why` has a rule in `test/tutor/multi-claims.mjs`, which deals the equities out again and also solves turns and rivers
(`node trainer/test/tutor/multi-claims.mjs [hands per pot] [seed] [streets to solve]`).

| marker | shows |
|---|---|
| `range` | one 13x13 chart; `hand=` marks a hand or group; `range="22+" label="loose caller"` is Claude's own estimate and marked so |
| `ranges` | two ranges and their difference, equity; `a=` `b=` |
| `makeup`, `plays` | ranges by hand type; what each hand type does |
| `hand` | action mix and EV of one hand, or up to 5 compared |
| `nextcard` | equity by next card; `what=strategy` for stored cards |
| `equity`, `odds`, `line` | equity bar; price and MDF as a sum; the hand by street |
| `example` | real hands: `kind=` opposite, similar, bluff, value, call, fold, close; or `drill=<id>` |
| `study`, `drill`, `lesson`, `past` | the spot in Study; a drill (`id=` or spec fields); a lesson; an old mistake |
| `played` | a hand the player brought: `n=2` their second decision beside the solver's, `n=end` all of them, no `n` a list of saved hands (written by the app, `js/tutor-played.js`) |
| `plan` | the rest of the hand: every turn (or river) card, solved on the device |
| `whatif` | one thing changed, both sides next to each other: `change=` kicker, suit, size, seat, stack, player |
| `against` | the pot against one opponent and against more |
| `solve` | one-tap turn or river solve; `then="call; 2c"`, or `board pot stack oop ip` with estimated ranges |

A marker that is unknown or never finished vanishes; one that cannot be drawn becomes `p.tv-gone`. At most four per answer.
A stored turn keeps its text with markers plus `shown: {<marker>: {say, pick?, past?, then?, done?}}`: `say` is told to
Claude with the next question, the rest redraws the same hands and results.

**Classes**: `.tv-answer` the answer, `.tv-slot` one marker's place, `.tv.is-<kind>` a picture (`.tv-wait` its placeholder,
`.tv-est` an estimate), `.tv-head .tv-title .tv-sub .tv-open` its top, `.tv-acts .tv-row` the action table, `.tv-kinds .tv-kind`
hand types, `.tv-deck` next cards, `.tv.tv-link .tv-go` a link, `.tv-hands` example hands, `.tv-back` the bar that leads back.
A picture's enlarge button (`.tv-more`) moves its figure into `.tv-large` and back.
Placeholder heights live in `HOLES` in tutor-show.js: change one with the matching CSS height; `show.cjs` checks they agree.

`node trainer/test/tutor/gallery.mjs 8135` serves `/gallery.html` (every marker, drawn, waiting, being written) and
`/panel.html` (the app with a pretend Claude: `draw: [[range]]` answers with just that). Tests: `trainer/test/tutor/show.cjs`.

## Stored documents (`store.put(kind, id, doc)`)

* `sessions/<uid>`: `{start, drill, mode, hands: [attempt...]}` one per practice run, written as it goes. At most 100 hands each. A re-test has `mode: "retest"`, `focus` (id of the weakness) and `since` (when that became the focus). One cut short goes on in the same session if it is opened again within half an hour.
  Optional in an attempt: `ac` (how exact its solution was, share of the pot), `cl` 1 (a close decision), `st` 1 to 3 (dealt as a clear hand for that step of beginner mode), `sm` 1 (answered without a size), `late` 1 (time ran out), `hc` 1 (dealt because the player chose Hard, or in the drill `how-much`, where a guess is mostly wrong), `hd` 0 to 2 (how near a change of plan the hand was dealt), `fi` (big blind against an open: which actions are fine by what they are worth, `js/defend.js`; older answers lack it), `tc` (after the flop: what a call costs in bb, while `pot` has the bet in it; older answers lack it), `ms` (time to answer).
  Optional in a session: `asks: [{t, y, k, p, n, a, r, ok, ms}]`, answers to questions about ranges; they are not hands and no average counts them.
* `meta/daily`: `{kind, day, size, todo, done, right, why, repeats, work: {drill, text}, past: [{day, done, right, work}]}`.
* `cards/<key+cards>`: spaced repetition of missed spots: `{attempt, box, due, seen}`.
* `chats/<uid>`: `{title, facts, turns: [{role, text}], attempt?, hand?, variants?, solved?}`. `hand` as in `js/hand.js`; `solved` is a summary for reading, not for grading.
* `meta/range-paint`: `{kind: "range-paint", list: [{t, k, l, r}]}`, the last 60 ranges played: `k` flop and steps, `l` share of the pot given up for each hand, `r` share of hands right. They are not hands and no average counts them.
* `meta/settings`, `meta/profile`, `meta/report-<uid>` (`{text, start, hands}`), `meta/lessons` (`{done: {id: time}, right, step, mastery: {id: {at, right, of, box?, seen?, miss?}}}` (the last three from later checks); `done` is read, `mastery` is proved), `meta/drill-<uid>` (`{kind:"drill", spec, created, by}`),
  `meta/goal` (`{situation, name, start, from, unit, place}`, one situation the player chose in Progress; read it with `next.goal()`. The store overwrites `at` and drops `id`, so no document may use those names), `meta/review` (`{done: [key]}`, costly hands marked as understood); the setting `weekDays` (default 3),
  `meta/coach-notes` (`{kind, list: [{id, t, text, drill}]}`, at most 12, the player can delete them), `meta/coach-answers` (`{kind, list: [{k, t, n}]}`, the last 40 explanations).
* `chats/<uid>`: `{title, facts, turns: [{role, text, shown?}], attempt?, place?}`.
* `meta/settings`, `meta/profile`, `meta/report-<uid>` (`{text, start, hands}`), `meta/lessons` (`{done: {id: time}}`), `meta/drill-<uid>` (`{kind:"drill", spec, created, by}`).
* `meta/warmup`: the warm-up begun last, `{kind: "warm", start, t, size, todo, why}`, `todo` what is left of it, in the form of the plan of the day. `meta/live-<uid>` may have `buys`, the buy-ins one by one, believed only while they add up to `in`.
* `meta/note-<uid>`: a quick note, `{kind: "note", when, cards: [a, b] or hand: "AKs", seat?, did?, players?, won?, text?, session?, done?}`. `seat` is a name ("CO"), `hand` stands in place of `cards` when the suits were not said ("AKs", "AKo", "77"), `did` "raise", "call", "3bet", "limp" or "allin", `players` who saw the flop with the player in it (5 for five or more, 0 for no flop),
  `won` dollars, `session` the id of a live session, `done` the key of the finished hand. `end`? how it ended for the player: "fold", "took" (they folded), "show" or "runout" (all in with cards to come). A field that is missing was not said: ask, never assume.
* `meta/playbook-<uid>`: one plan of the player's, `{kind: "playbook", made, seats, street, facing, pot, players, does: {strong?, top?, draw?, weak?, miss?}, hero?, foe?, role?, side?, before?, flop?: {high?, suits?, shape?}, turn?, name?, note?, check?}`; every word is listed at the top of `js/playbook.js`.
  A field that is missing means "any", a kind of hand missing in `does` means that the plan says nothing about it. `check` is what the app found, with `sign`, the plan it was found for. `meta/plan` is something else: the tutor's plan for the week.
  An attempt from the drill of a plan has `d: "book-<uid>"` and `pf` 1 or 0: was the plan followed? Whether the play was right is `g`, as everywhere.
* `meta/skill-<uid>`: one skill test, `{kind: "skill", v, start, end?, order: [slot], hands: [attempt + {slot, q, ms}], none?: [q], open?, left?: true}`. `q` is the place in `order`, `none` the places no hand was found for, `open` the hand on the
  table (kept, so that leaving does not bring another one), `left` a test that was thrown away. In `meta` and not in `sessions` on purpose: three of four hands are chosen to deceive, so they would pull every average, leak and level down. A missed hand goes to `cards` only when the player asks for it.
* `meta/challenge-<id>`: ten hands of a challenge, `{kind: "challenge", v, code, what, start, end?, made?: true, hands: [attempt + {q, ks: [{kind, name, cost}], did, hard, ms} or {q, out: true}], theirs?}`. The id comes from the hands, so the same ten are played once. `theirs` is a friend's answers out of a code, ten letters of `fxcr-`. In no average, as the skill test.
* `meta/ten-<YYYY-MM-DD>`: the daily challenge of that day, `{kind: "ten", v, day, code, what: "all", start, end?, hands}` with `hands` as in a challenge. In no average.
* `meta/ht-<key of the hand>`: the player's tags on one hand, `{kind: "tags", of: key, tags: [text]}`, at most 8 of 24 letters. A document for each hand, so that two devices do not overwrite each other's; the hands in `meta/hh-<uid>` stay as they are.
  An answer from practice has the key `practice-<t>-<cards>`. It goes with its hand or with the last tag.
* `meta/live-<uid>`: a live session at a real table, `{kind: "live", start, end?, sb, bb, n, in, out?}`, `in` all buy-ins together, in dollars. A hand in `meta/hh-<uid>` may carry `session`, the id of the one it was played in.
  Both are in `meta` and not in `sessions` on purpose: `sessions` are practice, and every one of them counts in Progress, streaks, goals and scores, also in versions of the app that do not know a new `mode`. Readers of `meta` go by `kind` or by the beginning of the id, so older versions pass over these two.
Ids may contain only letters, digits, `-` and `_`. Never rename kinds or fields: people's history must keep loading.

## My playbook

The player's own plans for spots after the flop. `playbook.js` has the words, storage and matching (no page, no solver), `playbook-check.js` the check, `playbook-view.js` the pages (`go("playbook", {plan} | {make})`,
`openBook()` and `openForm(start, done)` over any page), `playbook-link.js` the button and the lines in Practice and Study. Drills: `drill("book-<uid>")`, `planDrill(p, {everything})`, `planReach(p)`, `planFlops(p, keep)`, `wholeFlop(p, one of them)` in `drills.js`.

* `spotOf(d)` reads the spot of any decision after the flop from its history, `studySpot()` from a place in a tree; `plansFor(spot)` gives the plans that speak about it, the most exact first; `says(p, d)` what a plan does with the hand, `followed(p, d, i)` whether the player did.
* A bet of up to 60% of the pot is small (`SMALL`). Where the tree has only one size, only betting itself is judged.
* The check takes whole flops of the plan's kind from the library, picked at random among those `usable()` lets through (`flopsFor(p)`), never one solved on the device, plays every hand of the range the plan's way and grades it with `grade()`. Never build it on what a drill deals: drills lean towards clear and hard hands, so shares from them say nothing about the plan.
* Only spots of `trust.js` are checked, also when the player practises every kind of spot. `cannot(p)` says why not: three or more players, limped and re-raised pots, seats without such a pot. Hands without a grade are left out and counted (`unsure`).
* A plan without a check that fits it (`checkOf`) is "not checked", everywhere, for the tutor too. The words "holds" or "right" need six flops and a grade for a third of the hands; with fewer the page says how many fit and gives no verdict. A check takes 24 flops (`FLOPS`), or all that fit where they are fewer (`only` in the result), and 48 on request. Its flops are then drawn anew 200 times (`sureOf`): where fewer than 80% of the draws, or 90% with fewer than 24 flops, lead to the same verdict, there is none (`how: "unsure"`, "Not enough flops to be sure"). `note` is the player's opinion: show it as theirs, never as checked.
* On flops solved with one river size (`roughSizes`) "bet small" and "bet big" are both checked as "bet" (`coarse` in the result), the page says so (`NO_SIZES`), and a plan with sizes is never said to hold as a whole.
* After an answer two things are said apart: was the plan followed, and was the play right.
* For studying: nothing here reads a table or a poker site.

## Look and voice

* Use the tokens and components in `css/app.css` (`.btn`, `.btn.main`, `.btn.quiet`, `.seg`, `.chip-btn`, `.panel`, `.tag`, `.cols`, `.head`, `.mix`, `.act`, `.grid13`, `.load`, `.bar`). Add only what is missing to your own css file.
* The idea is a precise instrument on black: black ground, neutral grey surfaces with hairlines, near-white text, one accent (teal: where you are, links, progress). Blue, green, orange, red and violet belong to actions. Dark is the default; `settings().theme` is `"light"`, `"dark"` or `"device"`, only a choice somebody made is stored, and `js/theme.js` puts it on `:root[data-theme]` before the first paint. Never use `prefers-color-scheme` for colours: write `light-dark(day, night)` or, better, a token.
* **Tokens, never a raw colour.** `test/theme/contrast.test.mjs` checks them: 4.5:1 for text, 3:1 for the borders of controls.

  | token | for |
  |---|---|
  | `--bg`, `--panel`, `--raise`, `--tint` | the ground; a surface on it; a control on a surface; a quiet fill (chosen row, hover, track of a `.seg`, code) |
  | `--ink`, `--soft` | text; secondary text |
  | `--line`, `--edge` | hairline; border of an input or switch |
  | `--key`, `--onkey` | the one main button of a view: ink by day, white by night |
  | `--brand` | the accent: progress, links and text buttons, the current page, focus |
  | `--mute`, `--track` | quiet bars in a chart; the empty part of a bar or ring |
  | `--sh1`, `--sh2`, `--veil` | shadow of a surface; of what floats or leads; behind a dialog |
  | `--fold` `--call` `--bet1`..`--bet3` `--jam` | actions only, always with white text |
  | `--ok` `--warn` `--bad` | verdicts |
  | `--cloth`, `--onfelt` | petrol, for the one coloured surface a screen may have, and text on it |
  | `--t`, `--t-ink`, `--t-soft`, `--t-line` | the table people sit at (pale by day, near black by night), text and lines on it |
  | `--plate`, `--plate-ink`, `--plate-soft`; `--me`, `--me-ink`, `--me-soft`; `--plate-out` | name plates: other players; the player; folded seats |

* The table is near black (pale by day); cards, the backs of live hands and the player's plate stand out on it. `tableTop()` draws it empty. Inside `.felt`, `.wk-felt`, `.qf-felt`, `.pg-table` and `.hm-art` it takes the pale colours; anywhere else it is artwork for a hero. `pokerTable` fills whatever box it is given (it measures its own container), so set a height, never a scale.
* `.split` with `.split-side` is the full-height desktop layout: a stage on the left, reading matter on the right. `motif(drill)` (`js/motif.js`) is a small drawing of a drill, `.bignums` large figures, `.land` the entrance of an answer.
* Phones: `css/phone.css` is loaded last and holds what only a phone does, upright (to 760px) and on its side (height to 500px). In Practice a hand has the whole screen, so the tabs are hidden until the summary; an answer is one page that scrolls, with the solver's shares (`.told`) and `.pr-on` (Next) fixed at the bottom; `.pr-sheet` is a sheet from below. A swipe to the left after an answer is Next. `test/practice/phone.test.cjs` holds this.
* An explained word (`.term`) is measured by its `::after`: 44 px of touch area around it, the text stays where it is. Where areas overlap, `meant()` in `js/glossary.js` gives the tap to a button under it, else to the nearest word. In Study on a phone the row that shows one action alone and the figures of a picked hand stand under the reason; while one action is shown alone its row is under the chart.
* An answer in Practice has four fixed places, the same for every hand: the verdict right under the table (on a computer at the top of the words), then the reason and the rule, the solver's shares in the dock, and Next. Next has the bottom of the dock on a phone and the foot of the words on a computer, where shares have the size of the buttons they replace and nothing on the table moves. What opens later stands below the rule and never moves the four. Heights of `.act` and `.tell` belong together (css/practice.css, css/phone.css).
* `toldActs()` is how an answer looks: pale tiles in place of the buttons, each with a gauge as long as the solver takes it.
* Headings and text use `--body`, figures, cards and dense labels `--disp`. `.grid13` is a dark board in both themes, so every colour carries the same white label.
* One `.btn.main` in a view. Things to choose from are rows in one white list with hairlines between them (`.hm-list`, `.mo-tiles`), not a grid of boxes. Corners: 20px for large surfaces, `--r` for panels, `--r2` for controls.
* Motion has five lengths, the same everywhere: 0.12 s for a touch, 0.18 s for what appears, turns or moves a little, 0.26 s for what is large (a sheet, the table changing its size), 0.5 s for a chart or a long bar that fills, 1.6 s for one round of a waiting sign. The landing page has its own. It eases out, and says something: a card dealt, a gauge filling, a screen arriving. All of it sits behind `prefers-reduced-motion`. `.load` with only a line of text shows its own moving line.
* Phone first: must work one-handed at 390 px wide (primary buttons reachable at the bottom, 44 px targets, no sideways page scroll at 360 px) and use the width well at 1280 px. Light and dark both. Keyboard shortcuts on desktop.
* No tracked capitals, eyebrows, emoji, accent bars on cards, gradients for decoration, or boxes inside boxes. Sentence case.
* Copy is short, plain and exact, for someone who plays NL2-NL50. Say "solver" or "GTO", never invent statistics, users or testimonials. Empty states say what to do next. No em dashes.
* `alert/confirm/prompt`, `window.open`, downloads and `localStorage` for lasting data do not work in the hosted page: build dialogs in the page and store through `store.js`.
* Text from Claude or from storage is never inserted as HTML: use `h()`/`textContent`/`markdown()`.
* Be honest about limits: EVs postflop come from solved trees with a few bet sizes; preflop frequencies come from self-play training and are noisy for rare lines.

Tests that want light must choose it (`choose` in `test/theme/dark.cjs`): the app is black by default and ignores the browser's `colorScheme`.

## Working rules

* Own only your files. If a shared module has a bug or lacks something, make the smallest compatible change and say so in your report; never restyle or rename.
* `node trainer/dev.mjs 8123` serves `trainer/web` at http://localhost:8123 (no caching; start it if it is not running). Test in a real browser: `NODE_PATH=<folder with playwright>/node_modules node script.cjs` with `require("playwright")`, `chromium.launch()`. Put scripts and screenshots in your own folder under the session's scratch directory, look at screenshots at 390x844 and 1280x800, light and dark, and fix what looks wrong. No console errors.
* The machine may be busy with solver jobs: one browser at a time, close it when done.
* Do not commit, push, publish or start agents. Do not touch `bot/`.

## The tutor's plan, quizzes, look back, comparison and memory

`js/tutor-more.js` is the only file `tutor.js` and `tutor-show.js` call for these: `reply(text, chat)` (answers the app gives
without Claude), `lines(chat)` (memory for the first message), `after(chat)`, `chips(chat, usual, off)`, `MORE_CARDS` (markers).
`js/tutor-front.js` gives `front({off})`, the sections on the Tutor screen. At most three rows stand under them; a walk through a whole hand is under All topics.

* `js/tutor-topics.js`: ideas with their words, lesson and drills. `topicOf(text)`, `topicOfDrill(id)`, `topicOfSpot(attempt | decision)`.
  A new drill or lesson should be added here, otherwise plan and quiz do not know it. A lesson that goes on with an idea stands in its `then`; `lessonsOf(topic)` lists them all and a plan gives the first one not read.
* `js/tutor-quiz.js`: `[[quiz topic="turn-barrel"]]`. Questions come from `drills.js`, `grade()` decides, answers go into
  `sessions/<uid>` with `mode: "quiz"` and `topic`; misses go into `cards`. Claude reacts only as `settings().coach` allows.
* `js/tutor-spotcard.js`: a decision as a card drawn from a stored record alone (`pack`, `unpack`, `spotCard`, `spotSay`).
* `js/tutor-plan.js` (pure) and `js/tutor-plan-view.js`: `meta/plan` = `{kind: "plan", plan}`. This is "This week", the one answer to what to work on, shown on Home, Practice, Progress and Tutor: one idea, chosen by `costFirst()` of `leaks.js` (proven first, then bb per 100 hands dealt, see the next entry; grade points only among those without a price), and 3 to 5 pieces of 10 to 15 minutes. No lessons in it. Pieces are counted from stored results; looks in Study as `ticked["study.0"]`. `verdict()` says how it went, or that there are too few hands, and stays in `past[].end`. Drills about one decision belong in `CLOSER`: one takes the second round as soon as `drill(id)` has it and, with only sure spots, `SURE` names it.
* **What a mistake costs at a table** (`js/table-cost.js`, pure; the rule stands at its top; `js/table-rates.js` is made by `trainer/table-rates.mjs`). Findings are put in order by bb per 100 hands dealt: how often a kind of spot comes up, times what the finding gave up per answer there. Both have to be measured:
  the price is the solver's loss after the flop, and before it the value of `close-opens.json`, `bb-exact.json` and `vs-threebet.json` where that is clear. 3-bets, 4-bets, opens of another size and spots without a list have no price and are left out of mistakes and answers alike (`gave.open`, and `before` of `analyse()` for how much of the preflop play has one).
  Spots are told apart by street, facing a bet or not, kind of pot, and how much hangs on the choice, since Practice deals more close hands than a table does. Pots with three or more players and limped pots have no rate, so findings there stand behind the counted ones. Hard hands are in neither side. Never add a price or a rate by estimate.
* `js/tutor-review.js`: `openReview(attempts, {title, what})`, `judgeImported(hands)`; the marker `[[moment n="1"]]` is the app's own.
* `js/tutor-compare.js`: `[[spots]]`, two spots side by side. It names the largest measured gap, not a cause.
* `js/tutor-memory.js` and `js/tutor-memory-view.js`: `meta/tutor-memory` = `{kind, list: [{id, kind, text, t, n, own}], gone, heard}`,
  written by code rules, never by Claude; `settings().tutorMemory: false` stops both reading and writing.
* `js/tutor-choices.js`: `[[choices]]`, two actions of one decision side by side (`sideBySide(d, i, j)`), also under practice answers
  and with three or more players. A gap the solution cannot tell apart is called too close, never a loss.
  Its height depends on how many figures the solver has, so the place kept for it is only about right (like `[[spots]]` and `[[quiz]]`, it is not in the gallery).
* `js/realise.js`: why folding is normal although equity is above the price (`foldsAnyway(d)`, `notAllWon(d)`). `why()` puts it right behind the two
  figures through `explained()`; cards that show only the first reasons take them with `firstLines()`. Checked by `test/tutor/realise.test.mjs`.
* `js/tutor-played.js`: `[[played n="1"]]`, a saved or brought hand gone through at the player's own decisions. The place is read off the turns and every
  card keeps its data. Estimates are never graded. `openPlayed(hand)` starts it from anywhere, `savedHands()` lists what there is.
* `js/tutor-walk.js`: `[[walk hand="x" n="1"]]`, a whole hand decided street by street, played by `fullHand()` in `drills.js`. The app does all of it.
  After a clear mistake, or a play the solver almost never makes, the hand goes on with the solver's play and says so. Answers are stored
  as a session with `mode: "quiz", topic: "walk"`. The steps are kept with the chat. After a reload the hand is solved again from the last one of them and goes on.
* `js/tutor-ask.js` ("Ask me about a hand"): the tutor puts the questions, three to five on one hand, and judges play and reason. `[[coach hand="x" n="1"]]` is a question, with `told="1"` its verdict, `n="end"` the end; the app writes all of them.
  The hand comes from `sources()`: a plan made from something proven, proven weaknesses, a proven kind of wrong reason (`reasoning.js`), the latest costly mistakes. `nextStep()` goes on with the hand (an answer of the other player's, the next card) or changes one thing (size, suits, side card, a neighbouring hand; before the flop another seat). Before the flop it goes on to a stored flop of the same pot (`toFlop()`).
  Asked is only what `sureStep()` lets through: spots of `isSure()`, also with every kind of spot on, and a graded verdict for each play; a play without one is left out of the question and the card says so: before the flop, and after it at most one play where a choice between two kinds is left. A right bet whose size cannot be judged (`anySize`) counts as a right play, never as the best size (`isRight()`). No sure question: none is asked. Typed answers: `readPlay()` finds the play, `think.js` the reason.
  Answers are stored with `mode: "quiz", topic: "coach"` and `why`. A sentence kept from the end is `meta/rule-<uid>` `{kind: "rule", text, from, made}` (`rules()`, `keepRule()`, `dropRule()` in `playbook.js`), shown in the playbook. Hands noted in a running live session are not dealt. Read some: `node test/tutor/ask-look.mjs 6 1`.
* `js/tutor-lesson.js`: `lessonOf(answers)`, a lesson from the idea that cost most in the latest 200 answers.
* Every answer may end in a line `Follow-ups: a | b`; `followUps()` in `tutor-marks.js` takes it off and `Chat` keeps it as `next`.
* Optional fields of a stored turn: `next` (questions to offer), `cut` (broken off), `loose` (figures the app did not find in the facts or lookups,
  `doubts()` in `tutor-check.js`), `misread` (what the hand really is), `odds` (the grade on screen, when the first answer judges the
  player's choice the other way round: `atOdds()`), `about` (the attempt a quiz or walk answer is about). `note`, what the app added
  to a question, stays in memory so that a talk only grows and can come from the prompt cache; it is not stored.
* `ai.js` sends the standing instructions as a text block of their own; the server marks that block for the cache (`marked()`).
* `roughness(decision)` in `tutor-facts.js`: why 3-bet, 4-bet and limped pots are less sure, in words; "" for a plain raised pot.
* `js/tutor-check.js`: `faults(text, {given, hole, board})`, checks on Claude's words that need no judgement.
* `exactness(decision)` in `tutor-facts.js` adds one "How exact" line to the facts of every decision.
* `js/tutor-lead.js`: what the app itself asks for under a practice answer (`opening`, `SHORT`), without a page. The request follows the grade: right, fine but not
  the solver's play, close, a small slip, a miss, or not graded. It quotes the words on screen in the amounts on screen.
* `js/tutor-units.js`: a decision in the player's own terms: `moneyLine` (sizes in dollars) and `seatLine` (UTG of six is the LJ of eight).
* `js/tutor-crowd.js`: facts for pots with three or more players (`crowdFacts`), and `replies(v, i)`, who folds to a bet, seat by seat.
  `settled(d)`: what is plain in a pot too rough to grade, or null. Only a fold with far more wins than the price asks counts.
  The lookups in `tutor-facts.js` read those pots too. `other_line` gives any other betting on the same street.
* `js/tutor-tools.js`: lookups every chat has: `my_results` (leaks.js) and `work_out_hand` (a hand told in words, through hand-solve.js).
  `chat.toolList(drill)` is the whole list, at most 16.
* `js/tutor-contrast.js`: `neighbour(d, {same})`, the nearest hand the solver clearly plays the other way (or the same). Used by the
  suggested questions and by `js/tutor-understood.js`, "Check that I understood".
* The first message of a chat must not change while it goes on (the prompt cache reads from the front). What is known about the player is
  therefore fixed when the talk begins; news from the page goes into `chat.aside`, which travels with the next question.

**The rest of the hand, one thing changed, one opponent against more.** All of it is worked out on the device, without Claude.

* `js/runout-solver.js`: `solveBook(spot, {signal, read, waited})`, a solver with its own worker that waits while a solve the player asked
  for is running. `js/tutor-ahead.js`: `aheadOf(d)` (null on the river, after a fold, and where the solution is in doubt) with `start`
  (chances on every card), `solve` (every card solved), `at(card)`, `good`, `bad`, `lines()`. A card is good or bad from 5 points
  (`MOVES`) in the chance to win; what is done on it comes from the solved card. Pots with three or more players get the chances
  only, and say why there is no plan for betting.
* `js/tutor-whatif.js`: `offers(d)`, `change(d, id)` → `{sides, verdict, moved, why, exact}`. The kicker, the suits and the size come
  out of one solution; the seat and the stack are solved anew; one more player comes from the stored pot. A gap in worth the
  solution cannot tell apart is never called a change of answer.
* `js/tutor-versus.js`: `versus(d)`, a stored pot beside the same pot with one opponent. Where there is no such pair the nearest one is
  used, and `note` names it.
* `js/tutor-ahead-card.js` draws them (`planStrip` is the coach's), `js/tutor-ahead-facts.js` puts them into what Claude is told and
  into the lookups `rest_of_hand` and `change_one_thing`.
* `test/tutor/ahead.test.mjs` recomputes the figures with the ordinary solver. Every sentence these files can say has a line in
  `ahead-ledger.json` that tells how it is checked: a new sentence needs a new line. `test/tutor/ahead.cjs` is the browser test.

**Evaluation set.** `test/tutor/eval/cases.mjs` holds 25 questions with the lookups they need, what a good answer must and must not say,
and a reference answer. `eval.test.mjs` builds every request and makes every lookup without a model (`SLOW=1` adds the hand that needs a
flop solve). `node trainer/test/tutor/eval/run.mjs` lists them and roughly what a real run would cost; `--requests DIR` writes the
requests as text; `--live --yes DIR` asks the real model, checks its answers and has them judged. Only that last one costs money.
`lookups.test.mjs` holds each lookup against the stored solutions.

Tests: `test/tutor/teach.test.mjs`, `test/tutor/teach.cjs` (browser), `test/tutor/more.test.mjs`, `test/tutor/situations.test.mjs` (44 teaching situations; `situations.mjs --prompts DIR` and
`--answers DIR` check real answers), `test/tutor/more.cjs` (browser).

## Play and size, a verdict each (`js/size-mark.js`, `js/size-view.js`)

A bet or raise after the flop between several sizes is two answers. The play (bet at all) is graded by `grade(d, i, { simple: true })`, the size by `sizeMark(d, i)` -> `{mark: "wrong" | "fine" | "unsure", best, loss}`.
No page says anything about a size that this function does not give. `best` and `loss` are null for "unsure", and then no better size is named. Turn bets: `lateSize()`, by the rule judged in `bot/eval/SIZE-LATE.md`. **Rivers and all raises: always "unsure"**; their rule failed on spots nobody had looked at, so no page marks a river size. `grade()` itself goes by this (`bySize` in `js/model.js`, where `lateSize()` stands): another size than the usual one is `anySize`, neither right nor wrong, wherever the rule says "unsure"; whether to bet at all is judged as before. A size that earns less than the best check, call or fold by more than `margin(d)`, where no size rule calls it wrong, is `under`: "Not graded", and never "right". Stored answers of other pages are read the same way (`sizeOpen` in `noLonger`, `hand-results.js`); nothing stored is rewritten.
Flops: `sizeMark` of `js/menu.js` (`FLOP_SIZES`, `bot/eval/SIZE-FLOP.md`). "fine" is about as good as any size offered, so the screen says "fine" and never "right" or "best". "wrong" is only ever too big. More than half of the sizes are "unsure" and shown as such. Flop sizes do not count for the habit in Progress.

* **What counts** (`gradeAnswer`): a wrong play is graded as before and nothing is said about its size. A right play of a fine size: 100. A right play of a size that cannot be judged: 100, the answer is as good as the play.
* **The words under a right bet** (`rightBet` in plain.js; `why(d, i, {sized: the size mark})`): they begin with the bet being right, say what it does for the hand, and only then what is wrong with the size. No word against betting. `test/practice/right-bet.test.mjs`.
  A right play of a wrong size: half of the points for the play and half by what the size costs, `50 + score / 2`: 80 for a small loss, 63 for a mistake, 50 for a blunder. It is not a right answer in "x of y right", and not a blunder. The loss in bb is counted in full; where the size cannot be judged none is (`gradeStored`).
* **What is kept**: `g` and `l` of an attempt mean what they always did, the exact grade of the whole answer, so old readers go on. The server's tally (`server/src/tally.js`) loads `guessed-answers.js` and `size-mark.js` from the web folder and counts as the app does; after a change of a rule raise `tallied` in `server/src/db.js`, and it counts all again at the next start. New and optional: `sz` "w", "f" or "u" (the mark), `sb` (index of the best size), `sl` (bb behind it), `sn` 1 instead of `sl` (nobody bets this size there, `never`: said without an amount), `pg` (the grade that counts, where a size was marked).
  Read points through `leaks.flatten()` or `scoreOf(a)`, not through `GRADES[a.g]`. Answers from before these fields are judged by the same rule from their own numbers (`markOfStored`), so scores of old and new ones compare. Repeats (`remember`) go by the exact grade: a size that was a mistake comes back.
* **A second look goes one way.** The rules of today may take a grade away from a stored answer; they never give one that was not there when it was played, since why it had none (a line the solver seldom takes, a flop solved on the device) is not kept.
  The one exception is a record that says itself that only the size was open: `sz: "u"` with `pg`, which `attempt()` writes for every page (`openKept` in `model.js`). An old wrong answer that would be right today loses its grade and does not turn right.
  A river of the bot table counts only with `x.tq`, which says that its turn leaves no doubt (`turnDoubt`). `grade()` marks a verdict about the size alone with `wrongSize`, so every page calls it "Wrong size". In My hands `g.lost` stands for "was wrong once, no grade today" and is counted nowhere. `test/core/second-look.test.mjs` reads one answer through Progress, the tally, a run opened again and My hands.
* **Said**: `sizeRows()` the two verdicts; that a size cannot be judged once a visit; `sizesOffer()` once ever to who answers without sizes. The reason is `sizeLine()` in `plain.js` from `sizeWhy()`: the largest of what the bigger bet wins from worse hands, saves or loses against better ones, and
  makes fold; no reason where none makes up most of the difference. Each sentence has a rule under `SIZES` in `test/tutor/plain-claims.mjs`.
* **The drill "How much to bet"** (`how-much` in `late-drills.js`): the bet is given (`d.howMuch`: the indices on the buttons), whatever "Answer with" is set to. It is offered only when at least 40 hands are there and each size is right in 8 of them. Only hands solved ahead, for which `oneSize()` finds one fine size and all others wrong. `node late-pack.mjs sizes` finds them in `data/late/`
  without solving and keeps which size is right (`slot`); Practice draws the slot first, so small, middle and big are right equally often. After a change of the size rule run it again; a hand whose answer no longer holds is passed over when dealt. `node late-pack.mjs habits` measures one-size habits. Only hands are taken where `sizeLine()` can say of every other size what it does worse.
  A missed one comes back as a question of size (`alike`, `replay`).
* **Progress, "Your bet sizes"** (`sizing()` in `js/reasoning.js`): right turn bets whose size could be judged. "Too big" is held against the bets where one could have been too big. A habit needs `HABIT` misses that slips explain with less than `LUCK`;
  an answer from the drill is expected to go wrong as often as a guess, and one direction has to stand out from the other.

## How often one bets (`js/lean.js`)

* With most hands on the flop a bet and a check are both right, so grades hardly notice somebody who always bets or always checks. `leanOf(answers)` counts the bets against the solver's own frequencies
  for the same hands. It needs the answers without a grade too: `flatten(sessions, { all: true })`. No grade, score or stored field depends on it.
* Where a score or praise stands (the run, its summary, the list of drills, Progress, Home, the facts for the tutor), the lean is said as well. New praise has to ask it first.
* Turns are not dealt twice: `opt.turns` holds the flops with a turn (`turnName()`, the same in all suits) of the last 1,500 turn and river answers, and `playTo()` in `drills.js` draws another card while the flop has one. By chance 7.4% of a thousand turn and river questions had a flop and turn that were there before, now none (`bot/eval/later-streets-deal.mjs`, tests `test/practice/turn-again.test.*`). Turns and rivers after a flop that is not stored stay without a grade: `bot/eval/LATER-STREETS.md`.
* `cbet-ip` deals about 3 in 10 spots from hands where a bet, or a check, is graded wrong (`sharpBets` in `hands.js`). So its spots are no fair sample of flops: never use them for an average.
* Tests: `test/practice/lean.test.mjs` and `.cjs`. `test/practice/habits.mjs` measures what blind habits score, `habits-table.mjs` prints it.

## Play against bots

* `js/playbot.js` holds the words of the table as pure functions: `told(h)` (every action), `since(h, hero)`, `outcome(h, hero, name)`, and `worthALook`, `entered`, `lifetime`.
* A play session's `play` note is `{n, kind, hands, won, evLost, ungraded, sq}`. `sq` (sum of squared results, bb) is missing in older ones; `lifetime` then assumes 9 bb a hand.
* Answers may come a hand or two after the decision, and belong to the hand and the table they were made at. The document `play` keeps the hand on the table (`g`) and in `late` the earlier
  ones with an answer still to come, both without their answers but with what is `counted`: after a reload they are looked up again, and each decision counts once (`test/play/odd.test.cjs`).
* `cfg.speed` is `relaxed`, `normal` or `quick`. It changes pauses only, never the solver's thinking time.

What a hand or a session teaches is in `play-review.js` (words and choices, no page); play.js draws it.

- "Look back" after a hand: how many decisions could be judged, what was right, every decision with its grade or why it has none, and one thing to remember from the dearest mistake. A decision that is not graded, or only an estimate, never makes the lesson. What is different against low-stakes players is marked as a judgement.
- The end of a session tells the money and the play apart, shows the two decisions most worth work with their reason and a drill (`drillOf`, only what Practice offers now), and keeps up to ten hands with a mistake in My hands. Their `site` is "Against bots". They are left out of the totals and patterns there (`ownLeaks`), since only hands with a mistake are kept and the answers already count in Progress.
- "Typical low stakes" (`mix`) is mostly calling stations with some tight and some solid players, and `meek()` lets none of them raise a river bet with less than a set. That is our picture of such players and the page says so.
- `typical()` changes the callers of that table after the flop: they bet and raise some good hands and give up more often with nothing. Before it two hands in three were shown down. `test/play/habits.mjs` counts how a table plays; the figures are our picture and never told as facts.
- `play-steer.js` decides which hands are dealt. `cfg.judged` (on for a new table, off for one saved before) keeps the bots to one raise and one caller before the flop and puts a solved flop on the table; `cfg.only` ("bb", "button", "threebet") brings up one situation in every hand: `go("play", {table: "bb"})`. Only unseen cards are changed, never by what the player holds. It loosens no grade. The first raise at the 3-bet table is not graded, since the hand was dealt to raise with. `test/play/judged.mjs` measures the share of decisions that can be judged.
- My hands and a table of seven or eight: with borrowed charts no decision is judged while one of the first seats is in (`unfit` in seats.js, `covers` in hand-solve.js).
- Every stored flop holds bets of 33%, 75% and 130% of the pot, and `walkFlop` follows no size further off than its limit. So on a stored flop the player is offered those sizes (`flopSizes`), and where hands are to be judged a bot bets them (`flopWord`) and leaves out bets the solver hardly ever makes there. Any other size can still be typed; it is told to be not judged, as before.
- `g.retry` ({no, at, did, said}): a hand played again from a decision that went wrong, with the same cards and free bots. It changes no total, no stack, no session and no list of hands.
- `T.aside`: the hand that was going on when another one is played again. It is the one `save()` keeps, and `dealNext()` comes back to it.
- The page after a session (`summary()`, `play-after.js`): the play, the dearest decisions, one drill, then the money. A price that is not known stays null, and nothing is called a habit below HABIT and LUCK of `reasons.js`.
- Pots before the flop, where hands are to be judged: when a bot's play leads to a pot that is not stored (`storedNext`), it takes another one that the chart makes with that very hand at least a quarter of the time, if there is one, and a raise is sized like the stored one where that is near. A hand without such a choice plays on as before and the pot is told to be not judged.
- Speed "fast": no pauses, nothing moves, and a fold leads to the next hand whatever "Fold and on" says.
- Eight seats: while the charts for seven and eight seats are borrowed, nothing is judged in a hand where one of the extra first seats came in or the player sits there (`earlySeat`).
- `T.cfg.money` writes amounts at this table in bb, $1/$2 or $2/$5. It changes no setting and no answer.

## Artwork

* Every picture on the table's cloth takes its colours from the `:is(.felt, ...)` list in `app.css` (`--cloth*`, `--onfelt`) and from `--art-*` (edge, dim, seat, line, alt). Add a new surface to that list; do not colour it by hand.

## On an iPhone

* The app (`ios/`) has no door: `store.gate()` is "" there. What is left of a first sign-in with Google stands on More (`PAGES.google` in `account.js`).
  `google/start` is answered by the app itself, after its sign-in sheet has closed, with the address `/?signin=...` a browser would have come back to.
* The room around the camera and the home bar is in `--safe` (below), `--safe-l` and `--safe-r` (at the sides). The page itself keeps
  clear of the sides; anything `position:fixed` at an edge has to add them.
* Every `:hover` style stands inside `@media(hover:hover)`: a phone keeps the last thing tapped in its hover state, which looks like a choice.
* Text in an input is 16 px or more, or Safari zooms in. `touch-action:manipulation` is on the page; drawing areas set `none`.
* A phone freezes the page, workers too, while another app is in front. Never compare two clock readings to end something: count short
  steps with a limit each (`stopwatch` and `within` in `js/worker.js`, the clock of a question in `practice.js`, `heard` in `ai.js`).
* An IndexedDB connection can be cut meanwhile; `act` in `flop-pool.js` opens it again.
* Tests: `test/phone/*.test.mjs`, and `test/phone/webkit.test.cjs` in WebKit (`ENGINE=chromium` for Chromium), with `TEST_FLOP=1`.
  WebKit on a computer has no keyboard, no camera strip, no bars that come and go and no shortage of memory.

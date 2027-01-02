// Preferences, kept on the account like everything else.
import * as store from "./store.js";
const DEFAULTS = { theme: "dark", marks: false, showEv: true, autoNext: false, timer: 0, askConfidence: false, thinkFirst: false, dailyGoal: 16, stakes: "NL10", seats: 6, money: false, opens: 0, coach: "all", socratic: false, lowStakes: true, words: true, studyExplain: "full", tutorMemory: true, beginner: false };
// game, stakes, seats, money, opens: how the player plays, see setup.js.
// theme: "dark" (black, for whoever has not chosen), "light" or "device" (follows the phone or computer).
// beginner: for somebody new to poker (js/beginner.js). Only ever on by the player's own tap.
// marks: lines on the actions in charts, for players who cannot tell their colours apart (js/grid.js).
// thinkFirst: Practice asks for the player's reason before it shows the answer (js/think.js).
// lowStakes: the part "At low stakes" under an answer (js/low-stakes.js).
// words: poker words in the text explain themselves on a tap (js/word-notes.js).
// studyExplain: reasons in Study without asking (js/study-explain.js). "full": the app's, then Claude's; "short": the app's alone; "off".
// coach: when the tutor speaks up under an answer. "all", "mistakes" or "ask". socratic: it asks a question first.
export const settings = () => {
  const s = { ...DEFAULTS, ...store.get("meta", "settings") };
  return [2, 3, 4, 5, 6, 7, 8].includes(s.seats) ? s : { ...s, seats: DEFAULTS.seats }; // for a table that does not exist Practice would look for a hand for ever
};
export function setSetting(k, v) {
  store.put("meta", "settings", { ...store.get("meta", "settings"), [k]: v });
  if (k === "theme" || k === "marks") applyTheme(); // at once, not when the store gets round to telling everybody
}

/** Put the chosen theme on the page, and note it for js/theme.js so that the next start does not flash. */
export function applyTheme() {
  // Until the documents are read, whatever theme.js found stands.
  if (store.status.state === "starting" && !store.get("meta", "settings")) return;
  const t = settings().theme;
  const root = document.documentElement;
  if (root.dataset.theme !== t) root.dataset.theme = t;
  root.dataset.marks = settings().marks ? "on" : "off";
  try {
    // No note means black, so signing out leaves nothing behind.
    if (t === DEFAULTS.theme) localStorage.removeItem("pokey-theme");
    else if (localStorage.getItem("pokey-theme") !== t) localStorage.setItem("pokey-theme", t);
  } catch { /* storage is blocked */ }
  paintBar();
}
/** The phone's status bar takes the page's own ground. */
function paintBar() {
  document.querySelector('meta[name="color-scheme"]')?.setAttribute("content", getComputedStyle(document.documentElement).colorScheme.replace("light dark", matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", getComputedStyle(document.body).backgroundColor);
}
globalThis.matchMedia?.("(prefers-color-scheme: dark)").addEventListener("change", paintBar);

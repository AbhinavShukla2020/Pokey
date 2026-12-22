// Preferences, kept on the account like everything else.
import * as store from "./store.js";
const DEFAULTS = { showEv: true, autoNext: false, timer: 0, askConfidence: false, dailyGoal: 30, stakes: "NL10", autoExplain: false };
export const settings = () => ({ ...DEFAULTS, ...store.get("meta", "settings") });
export const setSetting = (k, v) => store.put("meta", "settings", { ...store.get("meta", "settings"), [k]: v });

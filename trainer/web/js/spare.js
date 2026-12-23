// Whether this device may work on something nobody waits for: a solution that is good enough already and gets better meanwhile.
//
// What a browser tells: whether a finger is the main way to point (a phone or tablet), and whether the page is in front.
// Whether the device is plugged in only Chromium says (Chrome, Edge and the browsers of Android phones). Safari, so every browser
// on an iPhone, and Firefox do not: there a phone counts as running on its battery. No browser tells how warm the device is.
export const IDLE = 30000; // ms without a tap after which a phone rests
export const SHORT = 20000; // ms of such work for one spot on a phone that is not known to be plugged in

const has = (q) => typeof matchMedia === "function" && matchMedia(q).matches;
export const handheld = () => has("(hover: none) and (pointer: coarse)");
let touched = performance.now();
let battery = null;
globalThis.navigator?.getBattery?.().then((b) => (battery = b), () => {});
for (const t of ["pointerdown", "keydown"]) globalThis.addEventListener?.(t, () => (touched = performance.now()), { capture: true, passive: true });

/** Not now: the page is out of sight, or a phone has not been touched for a while. A tap changes that. */
export const resting = () => !!globalThis.document?.hidden || (handheld() && performance.now() - touched > IDLE);
/** Has a spot had all the extra work this device should give it, after `ms` of it? */
export const spent = (ms) => handheld() && !battery?.charging && ms >= SHORT;

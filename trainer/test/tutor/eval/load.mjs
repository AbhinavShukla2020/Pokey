// The page's surroundings for a chat that really asks: like ../app.mjs, with what ai.js looks at before it sends.
import { registerHooks } from "node:module";
// app.js draws the whole page as soon as it is loaded. Chats need only two small things from it.
const SHELL = "data:text/javascript," + encodeURIComponent("export const icon = () => document.createElement('i'); export const go = () => {}; export const SCREENS = {};");
registerHooks({ resolve: (what, ctx, next) => (/^\.\/app\.js$/.test(what) && /\/web\/js\//.test(ctx.parentURL || "") ? { url: SHELL, shortCircuit: true } : next(what, ctx)) });
globalThis.window ??= globalThis;
window.pokeyApp = { tutor: true };
Object.defineProperty(globalThis, "navigator", { value: { onLine: true, hardwareConcurrency: 5 }, configurable: true });
// The reference answers hold for the flop that never changes (../../flops/sample.mjs). FLOPS would put another solution of it in its place.
delete process.env.FLOPS;
export const app = await import("../app.mjs");
document.createElementNS ??= (_, t) => document.createElement(t);

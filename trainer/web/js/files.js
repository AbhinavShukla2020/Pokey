// How the app fetches its solved files, wherever it was opened: nobody waits for ever, and what did not arrive is told in the same words everywhere.
//   ask(url, how)        fetch(), given up after LONG: a phone between two networks may never answer
//   json(url, what)      a file of figures. `what` ("This page") begins the sentence for the player. Fails with `away: true` when the connection did not
//                        bring it, with "missing" and `status` when the host has no such file
import { connect } from "./menu.js";

export const LONG = 30000;
export const ask = (url, how) => fetch(url, { ...how, signal: globalThis.AbortSignal?.timeout?.(globalThis.pokeyLong ?? LONG) }); // tests wait less
export async function json(url, what) {
  let r;
  try {
    r = await ask(url);
    if (r.ok) return await r.json();
  } catch (e) {
    // A file that arrived and cannot be read is no matter of the connection.
    if (e instanceof SyntaxError) throw e;
    throw Object.assign(new Error(connect(what)), { away: true });
  }
  throw Object.assign(new Error("missing"), { status: r.status });
}

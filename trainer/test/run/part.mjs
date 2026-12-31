// node --import ./test/run/part.mjs FILE   with PART=2/3: every third test of a file, from the second on. The other tests are not even
// registered. For files whose tests do not lean on each other (SPLIT_NODE in jobs.mjs). The file itself is not changed.
import { registerHooks } from "node:module";
const own = new URL("part-test.mjs", import.meta.url).href;
registerHooks({ resolve: (what, ctx, next) => (what === "node:test" && ctx.parentURL !== own ? { url: own, shortCircuit: true } : next(what, ctx)) });

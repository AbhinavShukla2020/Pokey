// Stands in for node:test in part.mjs.
import real from "node:test";
import { createRequire } from "node:module";
const mine = createRequire(import.meta.url)("./part.cjs").steps();
const test = Object.assign((...a) => (mine() ? real(...a) : undefined), real);
for (const k of ["skip", "todo", "only"]) test[k] = (...a) => (mine() ? real[k](...a) : undefined);
test.test = test.it = test;
export default test;
export { test, test as it };
export { after, afterEach, before, beforeEach, describe, mock, suite } from "node:test";

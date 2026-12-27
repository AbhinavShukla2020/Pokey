// Import this first for a library with more than the one sample flop: those kept in claims/, which app.mjs adds.
import { fileURLToPath } from "node:url";
process.env.FLOPS ??= fileURLToPath(new URL("./claims/", import.meta.url));

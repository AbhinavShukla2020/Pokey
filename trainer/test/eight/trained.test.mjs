// The same tests once more, as if the charts had been trained for seven and eight seats.
process.env.TRAINED = "1";
await import("./lines.test.mjs");

// While the container is built:  node src/prepack.js <folder of the app> <folder for the compressed copies>
import { prepack } from "./static.js";

console.log(`${await prepack(process.argv[2], process.argv[3])} files compressed.`);

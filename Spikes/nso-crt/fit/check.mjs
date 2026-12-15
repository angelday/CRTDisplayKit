// Renders evaluate.py's export with renderer.js and compares it with the NumPy model's render of the same
// parameters. Usage: node check.mjs <export directory>
import { readFileSync } from "node:fs";
import { render, CAPTURE_GEOMETRY } from "../renderer.js";

const dir = process.argv[2];
if (!dir) {
  console.error("usage: node check.mjs <directory written by evaluate.py --export>");
  process.exit(2);
}
const { sourceWidth, sourceHeight, params } = JSON.parse(readFileSync(`${dir}/export.json`, "utf8"));
const source = new Uint8Array(readFileSync(`${dir}/source.rgba`));
const numpy = new Uint8Array(readFileSync(`${dir}/numpy.rgb`));

const times = [];
let out;
for (let k = 0; k < 3; k++) {
  const t = performance.now();
  out = render(source, sourceWidth, sourceHeight, CAPTURE_GEOMETRY, params);
  times.push(performance.now() - t);
}
let max = 0, sum = 0, over1 = 0, n = 0;
for (let i = 0, j = 0; i < out.length; i += 4, j += 3) {
  for (let c = 0; c < 3; c++) {
    const d = Math.abs(out[i + c] - numpy[j + c]);
    max = Math.max(max, d);
    sum += d;
    if (d > 1) over1++;
    n++;
  }
}
console.log(`renderer.js: ${times.map((t) => t.toFixed(0)).join(", ")} ms`);
console.log(`renderer.js against NumPy: max ${max}, mean ${(sum / n).toFixed(4)}, channels more than 1 apart: ${over1}`);
process.exitCode = max > 1 ? 1 : 0;

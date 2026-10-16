// Bundle and minify the component and its dependencies into dist/c64-display.js.
// Run with npm run build; --outfile=/absolute/path.js keeps build output elsewhere.
import {build} from "esbuild";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const args = process.argv.slice(2);
if (args.length > 1 || args.some(arg => !arg.startsWith("--outfile="))) {
  throw new Error("Usage: node scripts/build.mjs [--outfile=/absolute/path.js]");
}
await build({
  absWorkingDir: root,
  entryPoints: ["src/component.js"],
  outfile: args.length ? resolve(args[0].slice("--outfile=".length)) : resolve(root, "dist/c64-display.js"),
  bundle: true,
  minify: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  legalComments: "inline",
  banner: {js: (await readFile(new URL("../src/internal/colodore-canvas-core.js", import.meta.url), "utf8")).split("\n\n", 1)[0]}
});

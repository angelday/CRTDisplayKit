// Bundle and minify the component and its dependencies into dist/crt-display.js.
// Run with npm run build. Options:
//   --outfile=/absolute/path.js  keeps build output elsewhere
//   --format=esm|iife            esm (default) is the ES module; iife is a classic
//                                script that registers <crt-display> when it runs
//
// Every bundle starts with a banner. Its first line names the package version
// and the commit it was built from, marked "modified" when the bundled sources
// had uncommitted changes, so a copy can always be traced back to its source.
// The renderers' credits follow it: VICE's, then CRT-Geom Deluxe's.
import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = {outfile: resolve(root, "dist/crt-display.js"), format: "esm"};
for (const argument of process.argv.slice(2)) {
  const [name, value] = argument.split(/=(.*)/s, 2);
  if (name === "--outfile" && value) {
    options.outfile = resolve(value);
  } else if (name === "--format" && ["esm", "iife"].includes(value)) {
    options.format = value;
  } else {
    throw new Error("Usage: node scripts/build.mjs [--outfile=/absolute/path.js] [--format=esm|iife]");
  }
}

const {version} = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
// A renderer's credit is the first paragraph of the module that adapts its source.
const credit = async path => (await readFile(new URL(path, import.meta.url), "utf8")).split("\n\n", 1)[0];
const credits = [
  await credit("../src/internal/vice/engine.js"),
  await credit("../src/internal/crt-geom-deluxe/webgl.js")
].join("\n");

await build({
  absWorkingDir: root,
  entryPoints: ["src/component.js"],
  outfile: options.outfile,
  bundle: true,
  minify: true,
  format: options.format,
  platform: "browser",
  target: "es2022",
  legalComments: "inline",
  define: {__CRT_DISPLAYKIT_VERSION__: JSON.stringify(version)},
  banner: {js: `// CRTDisplayKit ${version}${revisionNote()}\n${credits}`}
});

// " (abc1234)", " (abc1234, modified)", or nothing outside a git checkout.
function revisionNote() {
  const git = args => execFileSync("git", args, {cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"]}).trim();
  try {
    const commit = git(["rev-parse", "--short", "HEAD"]);
    const modified = git(["status", "--porcelain", "--", "src", "package.json", "scripts"]) !== "";
    return modified ? ` (${commit}, modified)` : ` (${commit})`;
  } catch {
    return "";
  }
}

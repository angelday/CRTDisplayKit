// Bundle the engine, src/crtdisplaykit.js, and everything it uses into dist/crtdisplaykit.js, an ES module.
// Run with npm run build. Options:
//   --outfile=/absolute/path.js  keeps build output elsewhere
//
// The bundle is not minified: products bundle it into their own builds, and a product that keeps a copy can read
// what changed between two copies.
//
// Every bundle starts with a banner. Its first line names the package version and the commit it was built from,
// marked "modified" when the bundled sources had uncommitted changes, so a copy can always be traced back to its
// source. The renderers' credits follow it: VICE's, then CRT-Geom Deluxe's.
import {build} from "esbuild";
import {execFileSync} from "node:child_process";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
import {resolve} from "node:path";

const root = fileURLToPath(new URL("../", import.meta.url));
const options = {outfile: resolve(root, "dist/crtdisplaykit.js")};
for (const argument of process.argv.slice(2)) {
  const [name, value] = argument.split(/=(.*)/s, 2);
  if (name === "--outfile" && value) {
    options.outfile = resolve(value);
  } else {
    throw new Error("Usage: node scripts/build.mjs [--outfile=/absolute/path.js]");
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
  entryPoints: ["src/crtdisplaykit.js"],
  outfile: options.outfile,
  bundle: true,
  minify: false,
  format: "esm",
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

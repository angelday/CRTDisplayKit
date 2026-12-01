import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {fileURLToPath} from "node:url";
import vm from "node:vm";

const root = fileURLToPath(new URL("../", import.meta.url));
const {version} = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const banner = new RegExp(`^// C64DisplayKit ${version.replaceAll(".", "\\.")}( \\([0-9a-f]+(, modified)?\\))?$`);

test("the module bundle names its version and commit on its first line, then credits both renderers", async () => {
  const lines = (await readFile(new URL("../dist/c64-display.js", import.meta.url), "utf8")).split("\n");
  assert.match(lines[0], banner);
  assert.match(lines[1], /^\/\/ Renderer based on Pepto's VIC-II display model/);
  assert.match(lines[2], /^\/\/ Renderer reproducing VICE 3\.10's VIC-II PAL CRT emulation, https:\/\/vice-emu\.sourceforge\.io\/$/);
});

test("a classic-script bundle registers the element and reports the package version", async () => {
  const directory = await mkdtemp(join(tmpdir(), "c64displaykit-iife-"));
  try {
    const outfile = join(directory, "c64-display.js");
    execFileSync(process.execPath, ["scripts/build.mjs", "--format=iife", `--outfile=${outfile}`], {cwd: root});
    const source = await readFile(outfile, "utf8");
    assert.match(source.split("\n")[0], banner);
    assert.doesNotMatch(source, /\bexport\s*\{/);
    assert.doesNotMatch(source, /__C64_DISPLAYKIT_VERSION__/);

    const registry = new Map();
    const context = vm.createContext({
      HTMLElement: class {},
      customElements: {get: name => registry.get(name), define: (name, element) => registry.set(name, element)}
    });
    vm.runInContext(source, context);
    assert.equal(registry.get("c64-display")?.version, version);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test("build options are validated", () => {
  for (const argument of ["--format=cjs", "--format", "--outfile=", "--minify"]) {
    assert.throws(() => execFileSync(process.execPath, ["scripts/build.mjs", argument], {cwd: root, stdio: "pipe"}));
  }
});

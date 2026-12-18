import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {mkdtemp, readFile, rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {test} from "node:test";
import {fileURLToPath, pathToFileURL} from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const {version} = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
const banner = new RegExp(`^// CRTDisplayKit ${version.replaceAll(".", "\\.")}( \\([0-9a-f]+(, modified)?\\))?$`);

test("the bundle names its version and commit on its first line, then credits VICE and CRT-Geom Deluxe", async () => {
  const lines = (await readFile(new URL("../dist/crtdisplaykit.js", import.meta.url), "utf8")).split("\n");
  assert.match(lines[0], banner);
  assert.match(lines[1], /^\/\/ Renderer reproducing VICE 3\.10's VIC-II PAL CRT emulation, https:\/\/vice-emu\.sourceforge\.io\/$/);
  assert.match(lines[2], /^\/\/ WebGL 2 adaptation of MAME 0\.289's CRT-Geom Deluxe shaders, GPL-2\.0-or-later, https:\/\/github\.com\/mamedev\/mame$/);
  assert.equal(lines[3], "// Copyright (C) 2010-2012 cgwg, Themaister and DOLLS (vertex shader)");
  assert.equal(lines[4], "// Copyright (C) 2010-2016 cgwg, Themaister and DOLLS (fragment shader)");
  assert.doesNotMatch(lines[5], /^\/\/ /);
});

test("a build written elsewhere is an unminified ES module that reports the package version", async () => {
  const directory = await mkdtemp(join(tmpdir(), "crtdisplaykit-build-"));
  try {
    const outfile = join(directory, "crtdisplaykit.js");
    execFileSync(process.execPath, ["scripts/build.mjs", `--outfile=${outfile}`], {cwd: root});
    const source = await readFile(outfile, "utf8");
    assert.match(source.split("\n")[0], banner);
    assert.match(source, /^export \{$/m);
    assert.match(source, /^function createDisplayController\(/m);
    assert.doesNotMatch(source, /__CRT_DISPLAYKIT_VERSION__/);
    const engine = await import(pathToFileURL(outfile).href);
    assert.equal(engine.version, version);
  } finally {
    await rm(directory, {recursive: true, force: true});
  }
});

test("build options are validated", () => {
  for (const argument of ["--format=esm", "--format=iife", "--outfile=", "--minify"]) {
    assert.throws(() => execFileSync(process.execPath, ["scripts/build.mjs", argument], {cwd: root, stdio: "pipe"}));
  }
});

import assert from "node:assert/strict";
import {test} from "node:test";
import {CANONICAL_PALETTE} from "../src/internal/import.js";
import {readPNGSource,preparePNG} from "../src/internal/png.js";
import {readFileSync} from "node:fs";
const fixture=()=>readFileSync(new URL("../../Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/png/canonical-binary.png",import.meta.url));
test("Blob header limits reject before reading full bytes or needing a DOM",async()=>{
  const png=new Uint8Array(fixture());let readFull=0;
  class Counted extends Blob{async arrayBuffer(){readFull++;return super.arrayBuffer();}}
  await assert.rejects(readPNGSource(new Counted([png]),{limits:{maximumPixelCount:1}}),e=>e.code==="imageTooLarge");assert.equal(readFull,0);
  const src=await readPNGSource(png),width=src.metadata.width;png.fill(0);src.bytes.fill(0);
  assert.equal(src.metadata.width,width);assert.deepEqual(Array.from(src.bytes.subarray(1,4)),[80,78,71]);
  assert.equal(typeof document,"undefined");await assert.rejects(preparePNG(src),e=>e.code==="browserUnavailable");
});
test("metadata preflight, corrupted input and cancellation remain structured",async()=>{
  const bytes=fixture();
  assert.equal((await readPNGSource(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))).metadata.declaresCanonicalC64Palette,false);
  await assert.rejects(readPNGSource(new Uint8Array(20)),e=>e.code==="invalidSignature");
  const controller=new AbortController();controller.abort();await assert.rejects(readPNGSource(new Blob([bytes]),{signal:controller.signal}),e=>e.code==="aborted");
  assert.equal(CANONICAL_PALETTE[2].r,175);
});

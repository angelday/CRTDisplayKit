// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {test} from "node:test";
import {inflateSync} from "node:zlib";
import {prepareImageImport,readPNGMetadata,CANONICAL_PALETTE} from "@c64displaykit/canvas/import";
import {readPNGSource,preparePNG,encodeIndexedPNGBytes,encodeIndexedPNG,encodeRenderedPNG} from "@c64displaykit/canvas/png";
import {readFileSync} from "node:fs";
function samples(bytes){
  const metadata=readPNGMetadata(bytes),parts=[];let offset=8;
  while(offset<bytes.length){const view=new DataView(bytes.buffer,bytes.byteOffset+offset),n=view.getUint32(0),type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));if(type==="IDAT")parts.push(bytes.subarray(offset+8,offset+8+n));offset+=12+n;}
  const raw=inflateSync(Buffer.concat(parts)),rowBytes=metadata.colorType===3?(metadata.bitDepth===4?Math.ceil(metadata.width/2):metadata.width):metadata.width*3;
  const indices=[];for(let y=0;y<metadata.height;y++){assert.equal(raw[y*(rowBytes+1)],0);for(let x=0;x<metadata.width;x++){
    if(metadata.colorType===3){const offset=y*(rowBytes+1)+1+(metadata.bitDepth===4?x>>1:x),v=raw[offset];indices.push(metadata.bitDepth===4?(x%2?v&15:v>>4):v);}
  }}return {metadata,indices,raw};
}
const source=()=>prepareImageImport({width:3,height:2,rgba:Uint8Array.from([129,51,56,255,0,0,0,0,255,255,255,255,129,51,56,255,255,255,255,255,0,0,0,0])}).accept();
test("indexed export preserves canonical samples, odd rows, masks and source ownership",async()=>{
  const accepted=source(),bytes=await encodeIndexedPNGBytes(accepted),{metadata,indices}=samples(bytes);
  assert.equal(metadata.bitDepth,8);assert.equal(metadata.colorType,3);assert.equal(metadata.paletteEntryCount,17);
  assert.equal(metadata.canonicalPaletteLayout,"sixteenColorsAndTransparency");assert.deepEqual(indices,[2,16,1,2,1,16]);
  assert.equal((await encodeIndexedPNG(accepted)).type,"image/png");
  const image=accepted.indexedImage,mask=accepted.transparentPixelMask,operation=encodeIndexedPNGBytes(image,{transparentPixels:mask});image.indices.fill(15);mask.fill(0);
  assert.deepEqual(samples(await operation).indices,[2,16,1,2,1,16]);
});
test("opaque 16-entry export packs four-bit indices with zero odd-tail padding",async()=>{
  const bytes=await encodeIndexedPNGBytes({width:3,height:2,indices:Uint8Array.of(0,1,15,2,3,4)}),r=samples(bytes);
  assert.equal(r.metadata.bitDepth,4);assert.equal(r.metadata.paletteEntryCount,16);assert.equal(r.metadata.transparencyBytes,null);
  assert.deepEqual(r.indices,[0,1,15,2,3,4]);assert.deepEqual(Array.from(r.raw),[0,1,240,0,35,64]);
});
test("stored-block fallback remains a valid zlib PNG across 64K boundaries",async()=>{
  const original=globalThis.CompressionStream;globalThis.CompressionStream=undefined;
  try{const indices=new Uint8Array(70000).fill(6),bytes=await encodeIndexedPNGBytes({width:10000,height:7,indices},{transparentPixels:new Uint8Array(70000).fill(1)});assert.ok(samples(bytes).indices.every(i=>i===16));}
  finally{globalThis.CompressionStream=original;}
});
test("rendered export writes opaque RGB samples and rejects nonopaque frames",async()=>{
  const rgba=Uint8ClampedArray.of(12,34,56,255,78,90,12,255),blob=await encodeRenderedPNG({width:2,height:1,rgba});
  const r=samples(new Uint8Array(await blob.arrayBuffer()));assert.equal(r.metadata.colorType,2);assert.deepEqual(Array.from(r.raw),[0,12,34,56,78,90,12]);
  rgba[3]=0;await assert.rejects(encodeRenderedPNG({width:2,height:1,rgba}),e=>e.code==="nonOpaqueRenderedPixel");
});
test("export validation and abort fail without mutating accepted input",async()=>{
  const accepted=source(),before=accepted.indexedImage.indices;
  await assert.rejects(encodeIndexedPNGBytes({width:1,height:1,indices:Uint8Array.of(16)}),e=>e.code==="invalidColorIndex");
  await assert.rejects(encodeIndexedPNGBytes(accepted,{transparentPixels:[0]}),e=>e.code==="invalidMask");
  const controller=new AbortController();controller.abort();await assert.rejects(encodeIndexedPNGBytes(accepted,{signal:controller.signal}),e=>e.code==="aborted");
  assert.deepEqual(accepted.indexedImage.indices,before);
});
test("Blob header limits reject before reading full bytes or needing a DOM",async()=>{
  const png=await encodeIndexedPNGBytes(source());let readFull=0;
  class Counted extends Blob{async arrayBuffer(){readFull++;return super.arrayBuffer();}}
  await assert.rejects(readPNGSource(new Counted([png]),{limits:{maximumPixelCount:1}}),e=>e.code==="imageTooLarge");assert.equal(readFull,0);
  const src=await readPNGSource(png);png.fill(0);src.bytes.fill(0);assert.equal(src.metadata.paletteEntryCount,17);
  assert.equal(typeof document,"undefined");await assert.rejects(preparePNG(src),e=>e.code==="browserUnavailable");
});
test("metadata preflight, corrupted input and cancellation remain structured",async()=>{
  const bytes=readFileSync(new URL("../../Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/png/canonical-binary.png",import.meta.url));
  assert.equal((await readPNGSource(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength))).metadata.declaresCanonicalC64Palette,true);
  await assert.rejects(readPNGSource(new Uint8Array(20)),e=>e.code==="invalidSignature");
  const controller=new AbortController();controller.abort();await assert.rejects(readPNGSource(new Blob([bytes]),{signal:controller.signal}),e=>e.code==="aborted");
  assert.equal(CANONICAL_PALETTE[2].r,129);
});

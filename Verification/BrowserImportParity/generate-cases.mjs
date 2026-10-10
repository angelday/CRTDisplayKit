// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import {readFile, writeFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const baseline = new URL("../../Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/", import.meta.url);
const read = async name => JSON.parse(await readFile(new URL(name, baseline), "utf8"));
const inputs = await read("cases.json"), frozen = await read("expected.json");
const decoded = JSON.parse(await readFile(process.argv[2], "utf8"));
const cases = [], add = value => cases.push(value);
const expand = p => p.runs.flatMap(([i, n]) => Array.from({length: n}, () => p.colors[i]).flat());
const image = (width, rgba, height = 1, tags = {}) => ({width, height, rgba, ...tags});
for (const c of inputs.rawCases) {
  add({id: `raw/${c.id}`, type: "prepare", image: image(c.width, expand(c.pixels), c.height)});
  add({id: `scan/${c.id}`, type: "scan", rgba: expand(c.pixels), limit: c.scanLimit});
}
for (const c of inputs.pngCases) add({id: `metadata/${c.id}`, type: "metadata", metadataBytes: Array.from(await readFile(new URL(c.path, baseline)))});
for (const c of decoded) add({id: `decoded/${c.id}`, type: "prepare", image: image(c.width, c.rgba, c.height, {colorSpace: c.colorSpace, alphaMode: c.alphaMode}), metadataBytes: c.metadataBytes});
for (const c of inputs.sourceOrderCases) add({id: `ordering/${c.id}`, type: "ordering", colors: c.colors.map(([r,g,b]) => ({r,g,b})), metadataBytes: c.png ? Array.from(await readFile(new URL(c.png, baseline))) : null});
for (const c of inputs.phaseCases) {
  const first = image(c.width, expand(c.first), c.height, {colorSpace: "deviceRGB", alphaMode: "premultiplied"});
  const second = image(c.secondWidth ?? c.width, expand(c.second), c.height, {colorSpace: "deviceRGB", alphaMode: "premultiplied"});
  add({id: `alignment/${c.id}`, type: "alignment", first, second});
  add({id: `phase/${c.id}`, type: "phase", phaseA: first, phaseB: second});
}
const red = [124,45,52,255], white = [248,248,248,255], clear = [17,18,19,0];
for (const c of inputs.phaseMappingCases) add({id: `policy/${c.id}`, type: "phase", phaseA: image(3, [...red,...red,...white]), phaseB: image(3,[...red,...red,...red]), edits: [{op:"assign",sourceIndex:0,targetIndex:c.intentTargetIndices[0]}]});
const source = image(4, [...red,...clear,...white,...red]);
for (const [id, edits] of [
  ["occupied",[{op:"swap",first:0,second:1}]], ["unused",[{op:"assign",sourceIndex:0,targetIndex:6}]],
  ["replace",[{op:"replace",targets:[0,6]}]], ["reset",[{op:"assign",sourceIndex:0,targetIndex:6},{op:"reset"}]],
  ["invalid-target",[{op:"assign",sourceIndex:0,targetIndex:255}]], ["foreign-source",[{op:"assign",color:{r:7,g:8,b:9},targetIndex:6}]],
  ["duplicate-replacement",[{op:"replace",targets:[6,6]}]],
]) add({id:`edits/${id}`,type:"prepare",image:source,edits});
for (const [id,mapping] of [
  ["missing",[]], ["duplicate-source",[{sourceColor:{r:124,g:45,b:52},targetIndex:2},{sourceColor:{r:124,g:45,b:52},targetIndex:6}]],
  ["foreign",[{sourceColor:{r:7,g:8,b:9},targetIndex:2}]], ["duplicate-target",[{sourceColor:{r:124,g:45,b:52},targetIndex:6},{sourceColor:{r:248,g:248,b:248},targetIndex:6}]],
]) add({id:`accept/${id}`,type:"prepare",image:source,explicitMappings:mapping});
for (const [id,options] of [["small-pixel-limit",{limits:{maximumPixelCount:2}}],["small-dimension-limit",{limits:{maximumDimension:2}}],
  ["invalid-limits",{limits:{maximumPixelCount:0}}],["invalid-budget",{diagnosticColorLimit:15}]]) add({id:`limits/${id}`,type:"prepare",image:source,...options});
add({id:"geometry/overflow",type:"prepare",image:image(4294967296, [],4294967296)});
add({id:"alpha/invalid-premultiplied",type:"prepare",image:image(1,[255,0,0,0],1,{alphaMode:"premultiplied"})});
add({id:"phase/empty-intent",type:"phase",phaseA:image(2,[...red,...[0,0,0,0]]),phaseB:image(2,[...[0,0,0,0],...red])});
add({id:"phase/incompatible-format",type:"phase",phaseA:source,phaseB:{...source,colorSpace:"deviceRGB"}});
const palette = frozen.rawCases[0].scan.colors.map(c=>[...c,255]);
add({id:"phase/union-17-intent-2",type:"phase",phaseA:image(32,palette.flatMap(c=>[...c,...palette[0]])),phaseB:image(32,Array.from({length:32},()=>red).flat())});
add({id:"phase/union-17-intent-17",type:"phase",phaseA:image(32,palette.flatMap(c=>[...c,...c])),phaseB:image(32,Array.from({length:32},()=>red).flat())});
const canonicalPNG = decoded.find(c=>c.id==="canonical-indexed").metadataBytes;
const badCRC=[...canonicalPNG];badCRC[29]^=1;
add({id:"metadata/invalid-ihdr-crc",type:"metadata",metadataBytes:badCRC});
add({id:"metadata/missing-end",type:"metadata",metadataBytes:canonicalPNG.slice(0,-12)});
// Deterministic varied palettes, near-canonical neighbors, gray ramps, and masks.
let seed=0xc640007;
const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
for(let i=0;i<256;i++) {
  const n=i%16+1, colors=[];
  for(let j=0;j<n;j++) {
    let c;
    if(i%3===0) c=palette[j].slice(0,3).map(v=>Math.max(0,Math.min(255,v+(next()%9)-4)));
    else if(i%3===1) { const v=next();c=[v,v,v]; }
    else c=[next(),next(),next()];
    colors.push([...c,255]);
  }
  const pixels=[...colors.flat(),...clear,...colors.flat()];
  add({id:`seeded/${i}`,type:"prepare",image:image(n*2+1,pixels),edits:[{op:"assign",sourceIndex:0,targetIndex:i%16}]});
}
const rgb={r:124,g:45,b:52};
for(const [id,sourceColors,mappings] of [
  ["empty",[],[]], ["duplicate-source",[rgb,rgb],[{sourceColor:rgb,targetIndex:2}]],
  ["missing",[rgb],[]], ["invalid-target",[rgb],[{sourceColor:rgb,targetIndex:255}]],
  ["capacity",Array.from({length:17},(_,r)=>({r,g:0,b:0})),[]],
])add({id:`mapping/${id}`,type:"mapping",sourceColors,mappings});
const output={schemaVersion:1,seed:"0x0c640007",cases};
await writeFile(new URL("Fixtures/v1/input.json",import.meta.url),JSON.stringify(output)+"\n");
console.log(`Generated ${cases.length} public import cases.`);

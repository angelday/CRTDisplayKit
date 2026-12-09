import {canonicalExpectations} from "../../Verification/BrowserImportParity/canonical-expectations.js";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import * as api from "../src/internal/import.js";
import * as main from "./api.js";
import {runCases, compareReports} from "../../Verification/BrowserImportParity/protocol.js";
import {hungarianAssignment} from "../src/internal/import/math.js";
const input=JSON.parse(readFileSync(new URL("../../Verification/BrowserImportParity/Fixtures/v1/input.json",import.meta.url)));
const expected=JSON.parse(readFileSync(new URL("../../Verification/BrowserImportParity/Fixtures/v1/native-output.json",import.meta.url)));
const rgba=()=>new Uint8Array([124,45,52,255,255,0,12,0,248,248,248,255,124,45,52,255]);
const prepare=()=>api.prepareImageImport({width:4,height:1,rgba:rgba()});

test("internal DOM-free core exactly matches all current Swift observations",()=>{
  assert.equal(typeof document,"undefined");
  assert.equal(main.prepareImageImport,api.prepareImageImport);
  assert.deepEqual(compareReports(runCases(api,input),canonicalExpectations(expected,api.CANONICAL_PALETTE)),[]);
  assert.equal(input.cases.length,365);
});
test("source bytes, masks, indices, previews, and metadata remain owned",()=>{
  const bytes=rgba(), decoded=api.createDecodedRGBAImage({width:4,height:1,rgba:bytes}), prepared=api.prepareImageImport(decoded), accepted=prepared.accept();
  bytes.fill(0);decoded.rgba.fill(0);accepted.indexedImage.indices.fill(15);accepted.transparentPixelMask.fill(0);accepted.canonicalPreview().rgba.fill(0);
  assert.deepEqual(Array.from(accepted.indexedImage.indices),[2,0,1,2]);
  assert.deepEqual(Array.from(accepted.transparentPixelMask),[0,1,0,0]);
  assert.equal(accepted.sourceImage.rgba[0],124);
  assert.deepEqual(Array.from(accepted.usedCanonicalIndices),[1,2]);
  const png=Uint8Array.from(input.cases.find(c=>c.id==="metadata/canonical-indexed").metadataBytes), meta=api.readPNGMetadata(png);
  png.fill(0);assert.equal(meta.declaresCanonicalC64Palette,false);assert.throws(()=>{meta.palette[0].r=9;},TypeError);
  assert.throws(()=>api.prepareImageImport(decoded,{metadata:{...meta}}),e=>e.code==="invalidPNGMetadata");
});
test("edits preserve unused-row slots and accepted snapshots",()=>{
  const prepared=prepare(), state=prepared.makeMappingState(), initial=prepared.accept(state), row=Array.from(state.targetPaletteIndices);
  const slot=row.indexOf(6);state.assign(state.sourceColors[0],6);
  [row[0],row[slot]]=[row[slot],row[0]];assert.deepEqual(Array.from(state.targetPaletteIndices),row);
  const edited=prepared.accept(state);state.swap(state.sourceColors[0],state.sourceColors[1]);
  assert.deepEqual(Array.from(initial.indexedImage.indices),[2,0,1,2]);
  assert.deepEqual(Array.from(edited.indexedImage.indices),[6,0,1,6]);
  const before=Array.from(state.targetPaletteIndices);
  assert.throws(()=>state.replaceMappings(state.mappings.map(m=>({...m,targetIndex:6}))),e=>e.code==="duplicateTargetIndex");
  assert.deepEqual(Array.from(state.targetPaletteIndices),before);
  state.resetToInitialMappings();assert.deepEqual(Array.from(prepared.accept(state).indexedImage.indices),[2,0,1,2]);
});
test("long assignment sequences keep a complete sixteen-slot partition",()=>{
  const state=prepare().makeMappingState();
  for(let i=0;i<128;i++){
    state.assign(state.sourceColors[i%state.sourceColors.length],(i*7)%16);
    assert.equal(new Set(state.targetPaletteIndices).size,16);
    assert.equal(state.targetPaletteIndices.length,16);
    assert.equal(state.sourceColorAssignedTo(state.targetIndexFor(state.sourceColors[0])),state.sourceColors[0]);
  }
});
test("binary alpha is counted before matte and partial/over-limit input fails",()=>{
  assert.equal(prepare().sourceColorCount,2);
  assert.throws(()=>api.prepareImageImport({width:1,height:1,rgba:new Uint8Array([23,22,78,128])}),e=>e.code==="partiallyTransparentPixel");
  const many=Uint8Array.from(Array.from({length:17},(_,i)=>[i,0,0,255]).flat());
  assert.throws(()=>api.prepareImageImport({width:17,height:1,rgba:many}),e=>e.code==="tooManyColors"&&e.details.count.value===17);
  assert.throws(()=>api.prepareImageImport({width:1,height:1,rgba:new Uint8Array([255,9,12,0])}),e=>e.code==="noVisiblePixels");
});
test("geometry, layout, tags, and budgets fail before import work",()=>{
  for(const limits of [null,0,[],{maximumDimension:0}]) assert.throws(()=>api.prepareImageImport({width:4,height:1,rgba:rgba()},{limits}),e=>e.code==="invalidLimits");
  assert.throws(()=>api.createDecodedRGBAImage({width:1,height:1,rgba:[0,0,0,255]}),e=>e.code==="invalidByteBuffer");
  assert.throws(()=>api.createDecodedRGBAImage({width:1,height:1,rgba:new Uint8Array(4),colorSpace:"unknown"}),e=>e.code==="invalidColorSpace");
  assert.throws(()=>api.createDecodedRGBAImage({width:1,height:1,rgba:new Uint8Array(4),alphaMode:"unknown"}),e=>e.code==="invalidAlphaMode");
});
test("canonical constants and native strict assignment ties remain stable",()=>{
  assert.equal(api.CANONICAL_PALETTE.length,16);assert.equal(api.CANONICAL_COLOR_NAMES[15],"light gray");
  const baseline=JSON.parse(readFileSync(new URL("../../Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/cases.json",import.meta.url)));
  const frozen=JSON.parse(readFileSync(new URL("../../Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/expected.json",import.meta.url)));
  for(const c of baseline.assignmentTieCases)assert.deepEqual(hungarianAssignment(c.costs),frozen.assignmentTieCases.find(x=>x.id===c.id).assignment);
});
test("PNG declarations never replace decoded alpha validation",()=>{
  const bytes=Uint8Array.from(input.cases.find(c=>c.id==="metadata/canonical-partial-trns").metadataBytes), metadata=api.readPNGMetadata(bytes);
  assert.equal(metadata.declaresCanonicalC64Palette,false);assert.equal(metadata.hasPartialPaletteTransparency,true);
  assert.throws(()=>api.prepareImageImport({width:1,height:1,rgba:new Uint8Array([23,22,78,128])},{metadata}),e=>e.code==="partiallyTransparentPixel");
});
test("phase-only targets stay shared and distinct after intent edits",()=>{
  const red=[124,45,52,255], white=[248,248,248,255];
  const a=api.prepareImageImport({width:3,height:1,rgba:Uint8Array.from([...red,...red,...white])}), b=api.prepareImageImport({width:3,height:1,rgba:Uint8Array.from([...red,...red,...red])});
  const pair=api.prepareRelatedPhases({phaseA:a,phaseB:b}), state=pair.intent.makeMappingState();state.assign(state.sourceColors[0],1);
  const accepted=pair.accept(state);assert.deepEqual(Array.from(accepted.phaseA.indexedImage.indices),[1,1,15]);
  const reverse=api.prepareRelatedPhases({phaseA:b,phaseB:a,evenColumnPhase:"phaseA"}).accept(state);
  assert.deepEqual(reverse.sharedMappings,accepted.sharedMappings);assert.deepEqual(reverse.phaseB.indexedImage,accepted.phaseA.indexedImage);
  state.assign(state.sourceColors[0],6);assert.deepEqual(Array.from(pair.accept(state).phaseA.indexedImage.indices),[6,6,1]);
  assert.deepEqual(Array.from(accepted.phaseA.indexedImage.indices),[1,1,15]);
});

test("the cross-runtime corpus keeps its pinned hashes and complete coverage",()=>{
  const root=new URL("../../Verification/BrowserImportParity/Fixtures/v1/",import.meta.url);
  const manifest=JSON.parse(readFileSync(new URL("manifest.json",root)));
  assert.equal(manifest.cases,input.cases.length);
  for(const file of manifest.files){const bytes=readFileSync(new URL(file.path,root));assert.equal(bytes.length,file.bytes);assert.equal(createHash("sha256").update(bytes).digest("hex"),file.sha256);}
  assert.deepEqual(compareReports({schemaVersion:1,cases:[]},expected),["$case-count"]);
});

import test from "node:test";
import assert from "node:assert/strict";
import {renderPixelFrame} from "../src/internal/renderer.js";
import {createRGBPalette} from "../src/internal/colodore-canvas-core.js";
import {KNOWN_PALETTE_DATA} from "../src/internal/import/known-palette-data.js";

const colors = {A: [129, 51, 56, 255], B: [117, 206, 200, 255], C: [0, 0, 0, 0], D: [255, 255, 255, 255]};
const samples = grid => Uint8ClampedArray.from([...grid.join("")].flatMap(key => colors[key]));
const image = () => ({width: 2, height: 2, indices: Uint8Array.of(2, 3, 0, 1)});
const transparentPixels = Uint8Array.of(0, 0, 1, 0);

test("pixel rendering repeats exact colors and transparency at each scale", () => {
  for (const [output, grid] of [
    ["signal-rgb", ["AB", "CD"]],
    ["2x", ["AABB", "AABB", "CCDD", "CCDD"]],
    ["3x", ["AAABBB", "AAABBB", "AAABBB", "CCCDDD", "CCCDDD", "CCCDDD"]],
  ]) {
    assert.deepEqual(renderPixelFrame(image(), {output, transparentPixels, aspectCorrection:false}), {width: grid[0].length, height: grid.length, rgba: samples(grid)});
  }
});

test("pixel rendering defaults to corrected 3x and owns its output bytes", () => {
  const source = image(), frame = renderPixelFrame(source, {transparentPixels});
  assert.equal(frame.width, 6);
  assert.equal(frame.height, 4);
  source.indices.fill(0);
  assert.deepEqual([...frame.rgba.slice(0, 4)], colors.A);
  const unscaled = image(), copy = renderPixelFrame(unscaled, {output:"signal-rgb", transparentPixels});
  copy.rgba.fill(0);
  assert.deepEqual(unscaled, image());
});

test("Colodore pixel palette retains Pepto colors; each palette control affects its colors", () => {
  const baseline = createRGBPalette();
  assert.deepEqual(baseline.map(rgb => [...rgb]), [...KNOWN_PALETTE_DATA.find(p => p.id === "pepto-default").entries].sort((a,b) => a[1]-b[1]).map(([rgb]) => [rgb >> 16, (rgb >> 8) & 255, rgb & 255]));
  for (const settings of [{brightness:67}, {contrast:73}, {saturation:25}, {chipRevision:"vicii-first"}]) {
    assert.notDeepEqual(createRGBPalette(settings), baseline);
  }
  for (const color of createRGBPalette({saturation:0})) assert.ok(color[0] === color[1] && color[1] === color[2]);
  assert.deepEqual(createRGBPalette({scanLines:false,hanoverBars:true,chromaSubsampling:false,delayLine:false,delayType:"u-only-1084"}), baseline);
});

test("pixel colors follow picture controls while geometry, transparency, and indices stay intact", () => {
  const source=image(), frame=renderPixelFrame(source, {output:"2x",aspectCorrection:false,settings:{brightness:0,contrast:0,saturation:0},transparentPixels});
  assert.equal(frame.width, 4); assert.equal(frame.height, 4);
  assert.ok(frame.rgba.every((value, index) => index % 4 === 3 || value === 0));
  assert.deepEqual([...frame.rgba.filter((value, index) => index % 4 === 3)], [255,255,255,255,255,255,255,255,0,0,255,255,0,0,255,255]);
  assert.deepEqual(source, image());
  assert.throws(() => renderPixelFrame(source, {settings:{brightness:101}}), RangeError);
});

test("corrected pixel output uses nearest samples without mixing colors or transparency", () => {
  assert.deepEqual(renderPixelFrame(image(), {output:"2x",transparentPixels}), {
    width:4, height:3, rgba:samples(["AABB", "CCDD", "CCDD"]),
  });
  assert.deepEqual(renderPixelFrame(image(), {output:"3x",transparentPixels}), {
    width:6, height:4, rgba:samples(["AAABBB", "AAABBB", "CCCDDD", "CCCDDD"]),
  });
  const columns={width:16,height:1,indices:Uint8Array.from({length:16},(_,i)=>i)};
  const actual=renderPixelFrame(columns,{output:"2x"});
  assert.equal(actual.width,30); assert.equal(actual.height,1);
  const expectedIndices=[0,0,1,1,2,2,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,12,12,13,13,14,14,15,15];
  assert.deepEqual(Array.from(actual.rgba),expectedIndices.flatMap(i=>[...createRGBPalette()[i],255]));
  assert.throws(()=>renderPixelFrame(image(),{aspectCorrection:"false"}),TypeError);
});

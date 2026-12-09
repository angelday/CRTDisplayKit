import test from "node:test";
import assert from "node:assert/strict";
import {createDisplayController,C64ImportError} from "./api.js";
import {createDisplayController as direct} from "../src/internal/controller.js";
const failure = code => e => e instanceof C64ImportError && e.domain === "controller" && e.code === code;
test("controller imports are DOM-free and share the same factory", () => {
  assert.equal(createDisplayController,direct);assert.equal(typeof document,"undefined");
  assert.throws(()=>createDisplayController(),failure("browserUnavailable"));
});
test("controller initial options reject invalid settings/mode/timing before allocation", () => {
  for (const [options,code] of [[null,"invalidOptions"],[{unknown:true},"invalidOptions"],
    [{settings:{brightness:201}},"invalidSettings"],[{output:null},"invalidOutput"],[{mode:"filter"},"invalidMode"],
    [{aspectCorrection:"false"},"invalidAspectCorrection"],[{playing:1},"invalidPlaying"],[{phaseDurationMilliseconds:0},"invalidPhaseDuration"],
    [{phaseDurationMilliseconds:Infinity},"invalidPhaseDuration"],[{settings:{gamma:5}},"invalidSettings"],
    [{settings:{model:"8565"}},"invalidSettings"],[{settings:{chipRevision:"vicii-other"}},"invalidSettings"],
    [{settings:{scanLines:false}},"invalidSettings"],[{output:"signal-rgb"},"invalidOutput"],
    [{renderer:"colodore"},"invalidRenderer"],[{renderer:"VICE"},"invalidRenderer"],[{pixelAspect:"pal"},"invalidPixelAspect"],
    [{pixelAspect:5},"invalidPixelAspect"],[{settings:{crtGeomDeluxeHalation:0.5}},"invalidSettings"],
    [{viceSettings:{}},"invalidOptions"],[{webgl:"true"},"invalidOptions"]]) assert.throws(()=>createDisplayController(options),failure(code));
});

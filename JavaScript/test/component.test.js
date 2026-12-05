import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_COMPONENT_SETTINGS,normalizeComponentSettings,controllerSettings} from "../src/internal/component/settings.js";
import {ATTRIBUTE_PROPERTIES,SETTING_ATTRIBUTES,parseAttribute} from "../src/internal/component/attributes.js";
import {C64DisplayElement,registerC64Display} from "../src/component.js";

test("component import is SSR-safe; actual registration requires a browser",()=>{
  assert.equal(typeof document,"undefined");assert.equal(C64DisplayElement,null);
  assert.throws(registerC64Display,e=>e.domain==="component"&&e.code==="browserUnavailable");
});
test("missing display attributes restore the public defaults",()=>{
  for(const [name,property] of Object.entries(SETTING_ATTRIBUTES))assert.equal(parseAttribute(name,null),DEFAULT_COMPONENT_SETTINGS[property]);
  assert.equal(parseAttribute("chip-revision",null),"vicii-normal");
  assert.equal(parseAttribute("vice-contrast",null),125);assert.equal(parseAttribute("vice-odd-line-offset",null),-12.5);
  assert.equal(parseAttribute("output",null),"3x");assert.equal(parseAttribute("aspect-correction",null),true);assert.equal(parseAttribute("phase-duration",null),20);
});
test("output attributes accept 2x and 3x only",()=>{
  for(const value of ["2x","3x"])assert.equal(parseAttribute("output",value),value);
  for(const value of ["signal-rgb","4x","presentation-2x","presentation-3x"]){
    assert.throws(()=>parseAttribute("output",value),e=>e.domain==="component"&&e.code==="invalidAttribute"&&e.details.attribute==="output");
  }
});
test("boolean attributes distinguish bare/true/false values",()=>{
  for(const name of ["vice-u-only-delay-line","playing","aspect-correction"]){
    assert.equal(parseAttribute(name,""),true);assert.equal(parseAttribute(name,"true"),true);
    assert.equal(parseAttribute(name," FALSE "),false);
    assert.throws(()=>parseAttribute(name,"yes"),e=>e.code==="invalidAttribute"&&e.details.attribute===name);
  }
});
test("numeric/enum display attributes reject invalid values with named diagnostics",()=>{
  for(const [name,value] of [["phase-duration","0"],["phase-duration","Infinity"],["chip-revision","other"],["output","other"],["mode","other"],
    ["vice-brightness","200.1"],["vice-brightness",""],["vice-tint","-26"],["vice-gamma","Infinity"],["vice-blur",""]]){
    assert.throws(()=>parseAttribute(name,value),e=>e.domain==="component"&&e.code==="invalidAttribute"&&e.details.attribute===name);
  }
  assert.equal(parseAttribute("vice-brightness","0"),0);assert.equal(parseAttribute("vice-contrast","200"),200);
  assert.equal(parseAttribute("vice-tint","-2.3"),-2.3);assert.equal(parseAttribute("vice-gamma","2.2"),2.2);
  assert.equal(parseAttribute("chip-revision","vicii-first"),"vicii-first");assert.equal(parseAttribute("mode","pixels"),"pixels");
  assert.equal(ATTRIBUTE_PROPERTIES["vice-u-only-delay-line"],"viceUOnlyDelayLine");
});
test("the renderer choice and Colodore's settings are gone, as are the unprefixed setting names",()=>{
  for(const name of ["renderer","colodore-brightness","colodore-contrast","colodore-saturation","colodore-scanlines","colodore-hanover-bars",
    "colodore-chroma-subsampling","colodore-delay-line","colodore-delay-type",
    "brightness","contrast","saturation","scanlines","hanover-bars","chroma-subsampling","delay-line","delay-type"]){
    assert.equal(Object.hasOwn(ATTRIBUTE_PROPERTIES,name),false,name);
    assert.throws(()=>parseAttribute(name,"1"),e=>e.domain==="component"&&e.code==="invalidAttribute");
  }
});
test("component settings map to VICE's own names, with the chip revision",()=>{
  const settings=normalizeComponentSettings({chipRevision:"vicii-first",viceTint:2.5,viceUOnlyDelayLine:true});
  assert.ok(Object.isFrozen(settings));assert.equal(Object.keys(settings).length,Object.keys(SETTING_ATTRIBUTES).length);
  const controller=controllerSettings(settings);
  assert.equal(controller.chipRevision,"vicii-first");assert.equal(controller.tint,2.5);assert.equal(controller.uOnlyDelayLine,true);
  assert.equal(controller.contrast,125);assert.equal(Object.keys(controller).length,Object.keys(settings).length);
  for(const overrides of [{brightness:50},{viceModel:"8565"},{viceGamma:5},{colodoreBrightness:50},{chipRevision:"VIC"},null,[]]){
    assert.throws(()=>normalizeComponentSettings(overrides),JSON.stringify(overrides));
  }
});

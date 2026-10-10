// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_SETTINGS} from "../src/contract.js";
import {ATTRIBUTE_PROPERTIES,SETTING_ATTRIBUTES,parseAttribute} from "../src/component/attributes.js";
import {C64DisplayElement,registerC64Display} from "../src/component.js";

test("component import is SSR-safe; actual registration requires a browser",()=>{
  assert.equal(typeof document,"undefined");assert.equal(C64DisplayElement,null);
  assert.throws(registerC64Display,e=>e.domain==="component"&&e.code==="browserUnavailable");
});
test("missing display attributes retain the native public setting defaults",()=>{
  for(const [name,property] of Object.entries(SETTING_ATTRIBUTES))assert.equal(parseAttribute(name,null),DEFAULT_SETTINGS[property]);
  assert.equal(parseAttribute("output",null),"presentation-3x");assert.equal(parseAttribute("phase-duration",null),20);
});
test("boolean attributes distinguish bare/true/false values",()=>{
  for(const name of ["scanlines","hanover-bars","chroma-subsampling","delay-line","playing"]){
    assert.equal(parseAttribute(name,""),true);assert.equal(parseAttribute(name,"true"),true);
    assert.equal(parseAttribute(name," FALSE "),false);
    assert.throws(()=>parseAttribute(name,"yes"),e=>e.code==="invalidAttribute"&&e.details.attribute===name);
  }
});
test("numeric/enum display attributes reject invalid values with named diagnostics",()=>{
  for(const [name,value] of [["brightness",""],["contrast","101"],["saturation","NaN"],["phase-duration","0"],
    ["phase-duration","Infinity"],["chip-revision","other"],["delay-type","other"],["output","other"],["mode","other"]]){
    assert.throws(()=>parseAttribute(name,value),e=>e.domain==="component"&&e.code==="invalidAttribute"&&e.details.attribute===name);
  }
  assert.equal(parseAttribute("brightness","0"),0);assert.equal(parseAttribute("contrast","100"),100);
  assert.equal(parseAttribute("mode","pixels"),"pixels");assert.equal(ATTRIBUTE_PROPERTIES["scanlines"],"scanLines");
});

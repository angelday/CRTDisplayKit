import test from "node:test";
import assert from "node:assert/strict";
import {DEFAULT_COMPONENT_SETTINGS,normalizeComponentSettings,controllerSettings} from "../src/internal/component/settings.js";
import {ATTRIBUTE_PROPERTIES,SETTING_ATTRIBUTES,parseAttribute} from "../src/internal/component/attributes.js";
import {CRTDisplayElement,registerCRTDisplay} from "../src/component.js";

test("component import is SSR-safe; actual registration requires a browser",()=>{
  assert.equal(typeof document,"undefined");assert.equal(CRTDisplayElement,null);
  assert.throws(registerCRTDisplay,e=>e.domain==="component"&&e.code==="browserUnavailable");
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
test("Colodore's settings are gone, as are the unprefixed setting names",()=>{
  for(const name of ["colodore-brightness","colodore-contrast","colodore-saturation","colodore-scanlines","colodore-hanover-bars",
    "colodore-chroma-subsampling","colodore-delay-line","colodore-delay-type",
    "brightness","contrast","saturation","scanlines","hanover-bars","chroma-subsampling","delay-line","delay-type"]){
    assert.equal(Object.hasOwn(ATTRIBUTE_PROPERTIES,name),false,name);
    assert.throws(()=>parseAttribute(name,"1"),e=>e.domain==="component"&&e.code==="invalidAttribute");
  }
});
test("the renderer attribute chooses VICE, CRT-Geom Deluxe, or the picture's default, and no other renderer",()=>{
  assert.equal(parseAttribute("renderer",null),"auto");
  for(const value of ["auto","vice","crt-geom-deluxe"])assert.equal(parseAttribute("renderer",value),value);
  for(const value of ["colodore","VICE","crt-geom","","mame"]){
    assert.throws(()=>parseAttribute("renderer",value),e=>e.code==="invalidAttribute"&&e.details.attribute==="renderer");
  }
});
test("the pixel aspect attribute takes a preset's name or a number from 0.25 through 4",()=>{
  assert.equal(parseAttribute("pixel-aspect",null),"square");
  for(const value of ["square","c64","amiga-pal","amiga-ntsc","snes","mega-drive","neo-geo","vga"])assert.equal(parseAttribute("pixel-aspect",value),value);
  assert.equal(parseAttribute("pixel-aspect"," 1.25 "),1.25);assert.equal(parseAttribute("pixel-aspect","0.25"),0.25);assert.equal(parseAttribute("pixel-aspect","4"),4);
  for(const value of ["","pal","SNES","0.2","4.5","Infinity","-1","8/7"]){
    assert.throws(()=>parseAttribute("pixel-aspect",value),e=>e.code==="invalidAttribute"&&e.details.attribute==="pixel-aspect");
  }
});
test("CRT-Geom Deluxe's attributes take MAME's slider ranges and the curvature switch",()=>{
  const deluxe=Object.keys(SETTING_ATTRIBUTES).filter(name=>name.startsWith("crt-geom-deluxe-"));
  assert.deepEqual(deluxe,["crt-geom-deluxe-curvature","crt-geom-deluxe-brightness","crt-geom-deluxe-contrast","crt-geom-deluxe-saturation",
    "crt-geom-deluxe-mask-strength","crt-geom-deluxe-mask-bright-boost","crt-geom-deluxe-spot-size","crt-geom-deluxe-spot-growth",
    "crt-geom-deluxe-raster-bloom","crt-geom-deluxe-halation","crt-geom-deluxe-blur-width","crt-geom-deluxe-radius","crt-geom-deluxe-crt-gamma"]);
  assert.equal(parseAttribute("crt-geom-deluxe-curvature",null),false);assert.equal(parseAttribute("crt-geom-deluxe-curvature",""),true);
  assert.equal(parseAttribute("crt-geom-deluxe-curvature","true"),true);assert.equal(parseAttribute("crt-geom-deluxe-curvature","false"),false);
  assert.equal(parseAttribute("crt-geom-deluxe-mask-strength",null),0.4);assert.equal(parseAttribute("crt-geom-deluxe-crt-gamma",null),2.4);
  assert.equal(parseAttribute("crt-geom-deluxe-saturation","4"),4);assert.equal(parseAttribute("crt-geom-deluxe-brightness","0.1"),0.1);
  for(const [name,value] of [["crt-geom-deluxe-brightness","0.05"],["crt-geom-deluxe-saturation","4.01"],["crt-geom-deluxe-spot-size","0.6"],
    ["crt-geom-deluxe-raster-bloom","0.2"],["crt-geom-deluxe-radius",""],["crt-geom-deluxe-crt-gamma","NaN"],["crt-geom-deluxe-curvature","no"]]){
    assert.throws(()=>parseAttribute(name,value),e=>e.code==="invalidAttribute"&&e.details.attribute===name,name);
  }
});
test("component settings map to VICE's own names, with the chip revision",()=>{
  const settings=normalizeComponentSettings({chipRevision:"vicii-first",viceTint:2.5,viceUOnlyDelayLine:true});
  assert.ok(Object.isFrozen(settings));assert.equal(Object.keys(settings).length,Object.keys(SETTING_ATTRIBUTES).length);
  const controller=controllerSettings(settings);
  assert.equal(controller.chipRevision,"vicii-first");assert.equal(controller.tint,2.5);assert.equal(controller.uOnlyDelayLine,true);
  assert.equal(controller.contrast,125);assert.equal(Object.keys(controller).length,Object.keys(settings).length);
  assert.equal(controller.crtGeomDeluxeHalation,0.1);assert.equal(controller.crtGeomDeluxeCurvature,false);
  for(const overrides of [{brightness:50},{viceModel:"8565"},{viceGamma:5},{colodoreBrightness:50},{chipRevision:"VIC"},null,[],
    {crtGeomDeluxeRadius:11},{crtGeomDeluxeCurvature:1},{crtGeomDeluxeScanlines:0.5},{halation:0.2}]){
    assert.throws(()=>normalizeComponentSettings(overrides),JSON.stringify(overrides));
  }
});

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../../",import.meta.url)),output=resolve(process.argv[2]??"/tmp/c64displaykit-png-adapters");
await mkdir(output,{recursive:true});
const base=resolve(root,"Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1");
const fixtures=JSON.parse(await readFile(resolve(base,"cases.json"))),native=JSON.parse(await readFile(resolve(root,"Verification/BrowserImportParity/Fixtures/v1/input.json")));
const payload=await Promise.all(fixtures.pngCases.map(async c=>({id:c.id,bytes:Array.from(await readFile(resolve(base,c.path))),native:native.cases.find(x=>x.id===`decoded/${c.id}`)?.image??null})));
const server=createVerificationServer({onReport(){}});await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin=`http://127.0.0.1:${server.address().port}`,report={status:"running",engines:[]};let failed=false;
try{for(const name of ["chromium","webkit"]){let browser;const run={engine:name,status:"running"};report.engines.push(run);
  try{
    browser=await ({chromium,webkit}[name]).launch(name==="chromium"?{headless:true,channel:"chromium"}:{headless:true});run.version=browser.version();
    const page=await browser.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
    await page.route("**/*",r=>(r.request().url().startsWith(origin+"/")||r.request().url().startsWith("blob:"))?r.continue():r.abort());await page.goto(origin+"/Verification/Browser/png-adapters.html");
    Object.assign(run,await page.evaluate(async fixtures=>{
      const api=await import("/Browser/src/index.js"),checks=[],observations=[],nativeDifferences=[];
      const require=(ok,message)=>{if(!ok)throw Error(message);checks.push(message);};
      const equal=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
      const active=new Set(),create=URL.createObjectURL.bind(URL),revoke=URL.revokeObjectURL.bind(URL);
      URL.createObjectURL=b=>{const u=create(b);active.add(u);return u;};URL.revokeObjectURL=u=>{active.delete(u);revoke(u);};
      try{
        for(const fixture of fixtures){
          const before=active.size;let prepared;
          try{prepared=await api.preparePNG(new Blob([Uint8Array.from(fixture.bytes)],{type:"image/png"}));}
          catch(error){observations.push({id:fixture.id,status:"rejected",domain:error.domain,code:error.code});require(!fixture.native,`expected rejection ${fixture.id}: ${error.domain}/${error.code} ${error.message}`);require(active.size===before,`URL cleanup ${fixture.id}`);continue;}
          require(Boolean(fixture.native),`expected acceptance ${fixture.id}`);
          const accepted=prepared.accept(),preview=Array.from(accepted.canonicalPreview().rgba);
          observations.push({id:fixture.id,status:"accepted",width:prepared.sourceImage.width,height:prepared.sourceImage.height,colorCount:prepared.sourceColorCount,sourceColors:prepared.sourceColors,metadata:prepared.pngMetadata});
          const own=api.prepareImageImport(prepared.sourceImage,{metadata:prepared.pngMetadata}).accept();require(equal(Array.from(accepted.indexedImage.indices),Array.from(own.indexedImage.indices)),`explicit-core agreement ${fixture.id}`);
          const n=fixture.native,b=prepared.sourceImage.rgba;let maxRGB=0,alphaMismatches=0;
          const sameDimensions=n.width===prepared.sourceImage.width&&n.height===prepared.sourceImage.height;
          if(sameDimensions)for(let i=0;i<b.length;i++){if(i%4===3)alphaMismatches+=b[i]!==n.rgba[i]?1:0;else maxRGB=Math.max(maxRGB,Math.abs(b[i]-n.rgba[i]));}
          nativeDifferences.push({id:fixture.id,sameDimensions,maxRGB,alphaMismatches});
          const exported=await api.encodeIndexedPNG(accepted),metadata=api.readPNGMetadata(new Uint8Array(await exported.arrayBuffer()));
          require(metadata.declaresCanonicalC64Palette,`canonical export palette ${fixture.id}`);
          require(metadata.paletteEntryCount===(accepted.hasTransparency?17:16),`export transparency shape ${fixture.id}`);
          const reopened=await api.decodePNG(exported);require(equal(Array.from(reopened.image.rgba),preview),`indexed PNG decoded pixels ${fixture.id}`);
          require(reopened.image.width===prepared.sourceImage.width&&reopened.image.height===prepared.sourceImage.height,`original dimensions ${fixture.id}`);
          const renderer=api.createColodoreRenderer();try{renderer.render(accepted.indexedImage,{output:"signal-rgb"});const frame=renderer.readback(),blob=await api.encodeRenderedPNG(frame),back=await api.decodePNG(blob);require(equal(Array.from(back.image.rgba),Array.from(frame.rgba)),`rendered export pixels ${fixture.id}`);}finally{renderer.dispose();}
          require(active.size===before,`URL cleanup ${fixture.id}`);
        }
        require(observations.filter(x=>x.status==="accepted").length===9,"nine valid PNGs accepted");
        require(observations.some(x=>x.id==="canonical-partial-trns"&&x.code==="partiallyTransparentPixel"),"canonical metadata does not bypass partial alpha");
        const good=Uint8Array.from(fixtures.find(f=>f.id==="canonical-binary").bytes);
        const broken=new Uint8Array(good);let position=8;while(position<broken.length){const length=new DataView(broken.buffer).getUint32(position),type=String.fromCharCode(...broken.subarray(position+4,position+8));if(type==="IDAT"){broken.fill(0,position+8,position+8+length);break;}position+=12+length;}
        let badDecode;try{await api.preparePNG(broken);}catch(e){badDecode=e;}
        require(["unreadableImage","noVisiblePixels"].includes(badDecode?.code),`corrupt image data rejects without an accepted result: ${badDecode?.domain}/${badDecode?.code}`);require(active.size===0,"failed decode URL cleanup");
        const saved=Image.prototype.decode,controller=new AbortController();Image.prototype.decode=function(){queueMicrotask(()=>controller.abort());return new Promise(()=>{});};
        try{let problem;try{await api.preparePNG(good,{signal:controller.signal});}catch(e){problem=e;}require(problem?.code==="aborted","in-flight decode cancellation");require(active.size===0,"cancelled decode URL cleanup");}finally{Image.prototype.decode=saved;}
        let fullReads=0;class Counted extends Blob{async arrayBuffer(){fullReads++;return super.arrayBuffer();}}
        try{await api.preparePNG(new Counted([good]),{limits:{maximumPixelCount:1}});throw Error("size check did not reject");}catch(e){require(e.code==="imageTooLarge","limits before full Blob/decode allocation");}
        require(fullReads===0,"oversized Blob never read fully");
        // Odd widths and clear samples export correctly with the uncompressed fallback.
        const compression=globalThis.CompressionStream;globalThis.CompressionStream=undefined;
        try{const blob=await api.encodeIndexedPNG({width:3,height:2,indices:Uint8Array.of(2,1,6,7,8,9)},{transparentPixels:Uint8Array.of(0,1,0,0,0,1)}),back=await api.decodePNG(blob);require(equal(Array.from(back.image.rgba),[129,51,56,255,0,0,0,0,46,44,155,255,237,241,113,255,142,80,41,255,0,0,0,0]),"stored fallback and odd-row alpha pixels");}finally{globalThis.CompressionStream=compression;}
        require(active.size===0,"all temporary decode URLs released");
      }finally{URL.createObjectURL=create;URL.revokeObjectURL=revoke;}
      return {status:"passed",checks,observations,nativeDifferences};
    },payload));assert.deepEqual(errors,[]);console.log(`${name}: ${run.checks.length} PNG adapter checks passed`);
  }catch(error){failed=true;run.status="failed";run.error=String(error.stack??error);console.log(`${name}: failed ${error.message}`);}finally{await browser?.close();}
}}finally{await new Promise(r=>server.close(r));}
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");process.exitCode=failed?1:0;

// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createDemoServer} from "../../../Examples/Browser/serve.mjs";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir,copyFile,readdir} from "node:fs/promises";
import {resolve,dirname,extname} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
const root=fileURLToPath(new URL("../../../",import.meta.url)),output=resolve(process.argv[2]??"/tmp/c64displaykit-readiness");
await mkdir(output,{recursive:true});
function command(name,args,cwd){const result=spawnSync(name,args,{cwd,encoding:"utf8"});if(result.status!==0)throw Error(result.stdout+result.stderr);return result.stdout;}
const archive=JSON.parse(command("npm",["pack","--json","--pack-destination",output],resolve(root,"Browser")))[0];
assert.deepEqual(archive.files.map(f=>f.path).sort(),["LICENSE","NOTICE.md","VICE-NOTICE.md","README.md","package.json","src/index.js","src/contract.js","src/import.js","src/import/math.js","src/import/shared.js","src/import/png-metadata.js", "src/import/known-palettes.js", "src/import/known-palette-data.js","src/png.js","src/png/encode.js","src/renderer.js","src/internal/colodore-canvas-core.js","src/convenience.js","src/controller.js","src/component.js","src/component/attributes.js"].sort());
const consumer=resolve(output,"consumer-"+archive.shasum.slice(0,12));await mkdir(consumer,{recursive:true});
await writeFile(resolve(consumer,"package.json"),JSON.stringify({name:"three-layer-consumer",private:true,type:"module",dependencies:{"@c64displaykit/canvas":"file:"+resolve(output,archive.filename)}}));
command("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund"],consumer);
const packed=resolve(consumer,"node_modules/@c64displaykit/canvas"),pkg=JSON.parse(await readFile(resolve(packed,"package.json")));
assert.equal(pkg.private,true);assert.equal(pkg.license,"SEE LICENSE IN NOTICE.md");assert.deepEqual(pkg.dependencies??{},{});
assert.deepEqual(Object.keys(pkg.exports).sort(),[".","./contract","./import","./png","./convenience","./controller","./component"].sort());
const nodeImport=command(process.execPath,["--input-type=module","-e",`
 import assert from 'node:assert/strict';
 import {prepareImageImport} from '@c64displaykit/canvas/import';
 import {renderColodore} from '@c64displaykit/canvas/convenience';
 import {C64DisplayElement} from '@c64displaykit/canvas/component';
 const accepted=prepareImageImport({width:2,height:1,rgba:Uint8Array.of(0,0,0,255,255,255,255,255)}).accept();
 assert.deepEqual([...accepted.indexedImage.indices],[0,1]);assert.equal(typeof renderColodore,'function');assert.equal(C64DisplayElement,null);
 console.log('Installed core/convenience/component entries verified without DOM');`],consumer).trim();
// Copy only example runtime files. This server never reads the checkout's
// browser package or native/reference/test files for installed-page execution.
async function copyExamples(path="") {
 for(const entry of await readdir(resolve(root,"Examples/Browser",path),{withFileTypes:true})) {
  const relative=path?path+"/"+entry.name:entry.name;
  if(entry.isDirectory())await copyExamples(relative);
  else if([".js",".html",".css",".png"].includes(extname(entry.name))) {
   const destination=resolve(consumer,"Examples/Browser",relative);await mkdir(dirname(destination),{recursive:true});
   await copyFile(resolve(root,"Examples/Browser",relative),destination);
  }
 }
}
await copyExamples();
const installed=createServer(async(req,res)=>{try{
 const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(req.method!=="GET"||path.includes(".."))throw Error("invalid path");
 let file;if(path.startsWith("/Browser/src/"))file=resolve(packed,path.slice(9));
 else if(path.startsWith("/Examples/Browser/"))file=resolve(consumer,"."+path+(path.endsWith("/")?"index.html":""));else throw Error("unavailable");
 const body=await readFile(file),type={".html":"text/html",".js":"text/javascript",".css":"text/css",".png":"image/png"}[extname(file)];
 res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);
}catch{res.writeHead(404);res.end("Not found");}});
const servers=[createDemoServer(),installed],origins=[];for(const s of servers){await new Promise(r=>s.listen(0,"127.0.0.1",r));origins.push(`http://127.0.0.1:${s.address().port}`);}
const base=resolve(root,"Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1"),cases=JSON.parse(await readFile(resolve(base,"cases.json")));
const bad=await readFile(resolve(base,cases.pngCases.find(c=>c.id==="seventeen-colors").path));
const uploaded=await readFile(resolve(base,cases.pngCases.find(c=>c.id==="canonical-indexed").path));
const phaseA=await readFile(resolve(base,cases.pngCases.find(c=>c.id==="gamma-tagged").path));
const phaseB=await readFile(resolve(base,cases.pngCases.find(c=>c.id==="canonical-indexed").path));
const report={status:"running",archive:archive.filename,packageFiles:archive.files.map(f=>f.path),exports:pkg.exports,nodeImport,engines:[]};let failed=false;
try{for(const name of ["chromium","webkit"]){let browser;const run={engine:name,status:"running",runs:[]};report.engines.push(run);
 try{browser=await({chromium,webkit}[name]).launch(name==="chromium"?{headless:true,channel:"chromium"}:{headless:true});run.version=browser.version();
 for(const density of [1,2]){const variants=[];
 for(const [index,origin] of origins.entries()){
  const context=await browser.newContext({deviceScaleFactor:density,acceptDownloads:true}),page=await context.newPage(),errors=[],checks=[],frames=[];page.on("pageerror",e=>errors.push(String(e)));
  await context.route("**/*",r=>(r.request().url().startsWith(origin+"/")||r.request().url().startsWith("blob:"))?r.continue():r.abort());
  const check=(value,label)=>{assert.ok(value,label);checks.push(label);};
  async function capture(kind,label){return page.evaluate(async({kind,label})=>{
   const canvas=kind==="Core"?document.getElementById("rendered"):kind==="Convenience"?document.querySelector("#result canvas"):document.querySelector("c64-display").canvas;
   const pixels=canvas.getContext("2d").getImageData(0,0,canvas.width,canvas.height);
   const sha256=[...new Uint8Array(await crypto.subtle.digest("SHA-256",pixels.data))].map(v=>v.toString(16).padStart(2,"0")).join("");
   return {label,width:canvas.width,height:canvas.height,sha256};
  },{kind,label});}
  try{
   for(const kind of ["Core","Convenience","Component"]){
    await page.goto(origin+"/Examples/Browser/"+kind+"/");
    await page.waitForFunction(()=>document.getElementById("status").textContent.includes("900")&&document.getElementById("error").hidden);
    const initial=await capture(kind,kind+"/default");frames.push(initial);check(initial.width===900&&initial.height===598,kind+" default geometry");
    const decisions=await page.evaluate(async()=>{const {preparePNG}=await import("/Browser/src/png.js");const p=await preparePNG(await(await fetch("../sample.png")).blob());const a=p.accept();return {sourceColors:p.sourceColors,mappings:a.acceptedMappings,indices:[...a.indexedImage.indices]};});
    if(kind==="Core")variants.push({default:initial,decisions});else{check(initial.sha256===variants.at(-1).default.sha256,kind+" exact default core pixels");assert.deepEqual(decisions,variants.at(-1).decisions);checks.push(kind+" identical import decisions");}
    if(kind==="Core"){
     const edited=await page.evaluate(async()=>{
      const api=await import("/Browser/src/index.js"),p=await api.preparePNG(await(await fetch("../sample.png")).blob()),state=p.makeMappingState(),target=(state.targetIndexFor(state.sourceColors[0])+1)%16;
      state.assign(state.sourceColors[0],target);const a=p.accept(state),renderer=api.createColodoreRenderer();
      try{renderer.render(a.indexedImage);const bytes=renderer.readback().rgba;return {target,hash:[...new Uint8Array(await crypto.subtle.digest("SHA-256",bytes))].map(v=>v.toString(16).padStart(2,"0")).join("")};}finally{renderer.dispose();}
     });
     await page.locator('select[data-row="0"]').selectOption(String(edited.target));const changed=await capture(kind,kind+"/edited");check(changed.sha256===edited.hash,"mapping edit renders accepted core decisions");frames.push(changed);
     await page.locator("#reset").click();check((await capture(kind,"reset")).sha256===initial.sha256,"reset restores initial mapping/pixels");
     const downloadPromise=page.waitForEvent("download");await page.locator("#indexed").click();const download=await downloadPromise,bytes=[...await readFile(await download.path())];
     check(await page.evaluate(async bytes=>{const api=await import("/Browser/src/index.js"),p=await api.preparePNG(await(await fetch("../sample.png")).blob()),decoded=await api.decodePNG(Uint8Array.from(bytes));return JSON.stringify([...decoded.image.rgba])===JSON.stringify([...p.accept().canonicalPreview().rgba]);},bytes),"edited/reset indexed export reopens exactly");
    }else if(kind==="Convenience"){
     const oldPixels=await page.evaluate(()=>document.querySelector("#result canvas").toDataURL());
     await page.locator("#brightness").fill("63");await page.locator("#render").click();await page.waitForFunction(old=>document.querySelector("#result canvas").toDataURL()!==old,oldPixels);
     const adjusted=await capture(kind,kind+"/brightness63");frames.push(adjusted);check(adjusted.sha256!==initial.sha256,"convenience parameter rerender changes frame");
     const downloadPromise=page.waitForEvent("download");await page.locator("#save").click();const download=await downloadPromise,bytes=[...await readFile(await download.path())];
     check(await page.evaluate(async bytes=>{const {decodePNG}=await import("/Browser/src/png.js"),decoded=(await decodePNG(Uint8Array.from(bytes))).image,c=document.querySelector("#result canvas"),p=c.getContext("2d").getImageData(0,0,c.width,c.height);return JSON.stringify([...decoded.rgba])===JSON.stringify([...p.data]);},bytes),"convenience rendered export reopens exactly");
    }else{
     check(await page.evaluate(()=>{const d=document.querySelector("c64-display");return d.brightness===50&&d.output==="presentation-3x"&&d.mode==="display"&&!d.hasAttribute("brightness");}),"component sample uses src alone and defaults");
     await page.evaluate(()=>{const i=document.getElementById("brightness");i.value="63";i.dispatchEvent(new Event("input",{bubbles:true}));});
     const adjusted=await capture(kind,kind+"/brightness63");frames.push(adjusted);check(adjusted.sha256===frames.find(f=>f.label==="Convenience/brightness63").sha256,"component/convenience adjusted pixels converge");
     await page.locator("#mode").selectOption("pixels");check((await capture(kind,"pixels")).width===320,"component Pixels keeps original intent dimensions");await page.locator("#mode").selectOption("display");
    }
    const before=await capture(kind,"before-failure");await page.locator("#file").setInputFiles({name:"seventeen.png",mimeType:"image/png",buffer:bad});await page.waitForFunction(()=>!document.getElementById("error").hidden);
    check((await capture(kind,"after-failure")).sha256===before.sha256,kind+" invalid PNG preserves valid output");
    if(kind==="Component"){
     await page.locator("#pause").click();
     await page.locator("details summary").click();
     await page.locator("#phase-a").setInputFiles({name:"phase-a.png",mimeType:"image/png",buffer:phaseA});
     await page.locator("#phase-b").setInputFiles({name:"phase-b.png",mimeType:"image/png",buffer:phaseB});
     await page.locator("#pair").click();
     await page.waitForFunction(()=>document.querySelector("c64-display").state.display.sourceKind==="related"&&document.querySelector("c64-display").state.status==="ready");
     check(await page.evaluate(()=>!document.querySelector("c64-display").state.display.animating),"component example phase files load paused");
     await page.locator("#mode").selectOption("pixels");check((await capture(kind,"pair-intent")).width>0,"component example exposes reconstructed phase intent");
    }
   }
   for(const kind of ["Core","Convenience"]){
    let release,started;const requested=new Promise(resolve=>started=resolve);
    await page.route("**/sample.png",async route=>{await new Promise(resolve=>{release=resolve;started();});await route.continue();});
    await page.goto(origin+"/Examples/Browser/"+kind+"/",{waitUntil:"commit"});await requested;
    await page.locator("#file").setInputFiles({name:"selected-before-sample.png",mimeType:"image/png",buffer:uploaded});
    await page.waitForFunction(kind=>{const c=kind==="Core"?document.getElementById("rendered"):document.querySelector("#result canvas");return c?.width===11&&document.getElementById("error").hidden;},kind);
    const selected=await capture(kind,kind+"/startup-selection");
    const responsePromise=page.waitForResponse(response=>response.url().endsWith("/sample.png"));release();await(await responsePromise).finished();
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    check((await capture(kind,"after-startup")).sha256===selected.sha256,kind+" delayed startup sample cannot supersede user PNG");frames.push(selected);
    await page.unroute("**/sample.png");
   }
   assert.deepEqual(errors,[]);run.runs.push({density,package:index===0?"checkout":"installed",checks,frames});
   console.log(`${name} DPR ${density} ${index===0?"checkout":"installed"}: ${checks.length} checks, ${frames.length} frames`);
  }finally{await context.close();}
 }
 const matching=run.runs.filter(r=>r.density===density);assert.deepEqual(matching[0].frames,matching[1].frames,"Installed examples differ from checkout");
 }run.status="passed";
 }catch(error){failed=true;run.status="failed";run.error=String(error.stack??error);console.log(`${name}: failed ${error.message}`);}finally{await browser?.close();}
}}finally{for(const s of servers)await new Promise(r=>s.close(r));}
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");process.exitCode=failed?1:0;

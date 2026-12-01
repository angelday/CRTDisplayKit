import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";

const root=fileURLToPath(new URL("../../../",import.meta.url));
const output=resolve(process.argv[2] ?? "/tmp/c64displaykit-component");
await mkdir(output,{recursive:true});
function command(name,args,cwd) {
  const result=spawnSync(name,args,{cwd,encoding:"utf8"});
  if(result.status!==0)throw Error(result.stdout+result.stderr);
  return result.stdout;
}
const archive=JSON.parse(command("npm",["pack","--json","--pack-destination",output],resolve(root,"JavaScript")))[0];
assert.deepEqual(archive.files.map(file=>file.path).sort(),["LICENSE","README.md","dist/c64-display.js","package.json"]);
const consumer=resolve(output,"consumer-"+archive.shasum.slice(0,12));
await mkdir(consumer,{recursive:true});
await writeFile(resolve(consumer,"package.json"),JSON.stringify({name:"component-consumer",private:true,type:"module",
  dependencies:{"@c64displaykit/canvas":"file:"+resolve(output,archive.filename)}}));
command("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund"],consumer);
const packed=resolve(consumer,"node_modules/@c64displaykit/canvas");
const nodeImport=command(process.execPath,["--input-type=module","-e",`
  import assert from 'node:assert/strict';
  import * as component from '@c64displaykit/canvas';
  assert.equal(typeof document,'undefined');assert.equal(component.C64DisplayElement,null);
  assert.deepEqual(Object.keys(component),['C64DisplayElement','registerC64Display']);
  assert.throws(component.registerC64Display,e=>e.domain==='component'&&e.code==='browserUnavailable');
  for (const entry of ['component','contract','import','png','convenience','controller','src/internal/controller.js']) {
    await assert.rejects(import('@c64displaykit/canvas/'+entry),{code:'ERR_PACKAGE_PATH_NOT_EXPORTED'});
  }
  console.log('Installed component imports without DOM; internal package paths are closed');
`],consumer).trim();
const base=resolve(root,"Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1");
const cases=JSON.parse(await readFile(resolve(base,"cases.json")));
const fixtures=await Promise.all(cases.pngCases.map(async item=>({id:item.id,bytes:Array.from(await readFile(resolve(base,item.path)))})));
function serverFor(library) {
  return createServer(async(request,response)=>{
    try {
      const path=decodeURIComponent(new URL(request.url,"http://localhost").pathname);
      if(request.method!=="GET"||path.includes(".."))throw Error("invalid path");
      let body,type;
      if(path.startsWith("/fixtures/") || path === "/alt/fixtures/canonical-indexed.png") {
        const name=path === "/alt/fixtures/canonical-indexed.png" ? "canonical-truecolor" : path.slice(10,-4);
        const fixture=fixtures.find(item=>item.id===(name==="slow"?"canonical-indexed":name));
        if(!fixture){response.writeHead(404);response.end("Missing fixture");return;}
        if(name==="slow")await new Promise(resolve=>setTimeout(resolve,150));
        if(response.destroyed)return;
        body=Uint8Array.from(fixture.bytes);type="image/png";
      } else if(path === "/JavaScript/src/component.js") {
        body=await readFile(resolve(library,library===resolve(root,"JavaScript")?"src/component.js":"dist/c64-display.js"));type="text/javascript";
      } else if(path.startsWith("/JavaScript/src/internal/") || path === "/JavaScript/test/api.js") {
        body=await readFile(resolve(root,path.slice(1)));type="text/javascript";
      } else if(["/Verification/Browser/component.html","/Verification/Browser/component-checks.js","/Verification/Browser/comparison-support.js","/Verification/Browser/original-oracle.js","/Verification/Browser/reference.json","/ReferenceFixtures/Colodore/colodore.html",
        "/Tests/C64DisplayKitTests/Resources/VICE/renderer-vectors.json","/Tests/C64DisplayKitTests/Resources/VICE/TestImages/strikeforce.png",
        "/Tests/C64DisplayKitTests/Resources/Goldens/strikeforce-canonical-display-input-320x200.png"].includes(path)) {
        body=await readFile(resolve(root,path.slice(1)));type=path.endsWith(".html")?"text/html":path.endsWith(".json")?"application/json":path.endsWith(".png")?"image/png":"text/javascript";
      } else throw Error("unavailable");
      response.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});response.end(body);
    } catch {response.writeHead(404);response.end("Not found");}
  });
}
const servers=[serverFor(resolve(root,"JavaScript")),serverFor(packed),serverFor(packed)],origins=[];
for(const server of servers){await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));origins.push(`http://127.0.0.1:${server.address().port}`);}
const report={status:"running",archive:archive.filename,packageFiles:archive.files.map(file=>file.path),nodeImport,engines:[]};
let failed=false;
try {
  for(const name of ["chromium","webkit"]) {
    let browser;const run={engine:name,status:"running",runs:[]};report.engines.push(run);
    try {
      browser=await ({chromium,webkit}[name]).launch(name==="chromium"?{headless:true,channel:"chromium"}:{headless:true});
      run.version=browser.version();
      for(const density of [1,2]) {
        const variants=[];
        for(const [index,origin] of origins.slice(0,2).entries()) {
          const context=await browser.newContext({deviceScaleFactor:density});
          const page=await context.newPage(),errors=[];
          page.on("pageerror",error=>errors.push(String(error)));
          try {
            await page.route("**/*",route=>{
              const url=route.request().url();
              return origins.some(origin=>url.startsWith(origin+"/"))||url.startsWith("blob:")?route.continue():route.abort();
            });
            await page.goto(origin+"/Verification/Browser/component.html");
            const result=await page.evaluate(async({fixtures,origin,corsOrigin})=>{
              const api=await import("/JavaScript/test/api.js");
              if(customElements.get("c64-display"))throw Error("Default entry registered component");
              const preUpgrade=document.createElement("c64-display");preUpgrade.setAttribute("renderer","colodore");
              preUpgrade.image={width:7,height:5,rgba:Uint8Array.from(Array.from({length:35},(_,i)=>{
                const c=api.CANONICAL_PALETTE[(i*7)%16];return[c.r,c.g,c.b,255];
              }).flat())};
              preUpgrade.settings={colodoreBrightness:61};document.body.append(preUpgrade);
              const component=await import("/JavaScript/src/component.js");
              const {runComponentChecks}=await import("/Verification/Browser/component-checks.js");
              return runComponentChecks(api,component,fixtures,origin,corsOrigin,preUpgrade);
            },{fixtures,origin,corsOrigin:origins[2]});
            const corsHost=new URL(origins[2]).host;
            const expectedDiagnostics=errors.filter(message=>message.startsWith("Fetch API cannot load ")&&
              message.includes(corsHost+"/fixtures/canonical-indexed.png")&&message.endsWith("due to access control checks."));
            assert.deepEqual(errors.filter(message=>!expectedDiagnostics.includes(message)),[]);
            assert.ok(expectedDiagnostics.length<=1,"Unexpected repeated CORS diagnostics");
            result.expectedBrowserDiagnostics=expectedDiagnostics;
            variants.push(result);
            run.runs.push({density,package:index===0?"checkout":"installed",...result});
            console.log(`${name} DPR ${density} ${index===0?"checkout":"installed"}: ${result.checks.length} checks, ${result.comparisons.length} exact frames`);
          } finally {await context.close();}
        }
        assert.deepEqual(variants[0].comparisons,variants[1].comparisons,"Installed/checkout component frame hashes differ");
      }
      // An unrelated existing custom element must not be overwritten.
      const conflict=await browser.newPage();
      try {
        await conflict.goto(origins[0]+"/Verification/Browser/component.html");
        const code=await conflict.evaluate(async()=>{
          customElements.define("c64-display",class extends HTMLElement {});
          try {await import("/JavaScript/src/component.js");}catch(error){return error.domain+"/"+error.code;}
        });
        assert.equal(code,"component/registrationConflict");run.registrationConflict="passed";
      } finally {await conflict.close();}
      run.status="passed";
    } catch(error) {failed=true;run.status="failed";run.error=String(error.stack??error);console.log(`${name}: failed ${error.message}`);}
    finally {await browser?.close();}
  }
} finally {for(const server of servers)await new Promise(resolve=>server.close(resolve));}
report.status=failed?"failed":"passed";
await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");
process.exitCode=failed?1:0;

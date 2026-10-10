// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {createServer} from "node:http";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
const root=fileURLToPath(new URL("../../../",import.meta.url)),output=resolve(process.argv[2]??"/tmp/c64displaykit-controller");
await mkdir(output,{recursive:true});
function command(cmd,args,cwd){const r=spawnSync(cmd,args,{cwd,encoding:"utf8"});if(r.status!==0)throw Error(r.stdout+r.stderr);return r.stdout;}
const archive=JSON.parse(command("npm",["pack","--json","--pack-destination",output],resolve(root,"Browser")))[0];
const consumer=resolve(output,"consumer-"+archive.shasum.slice(0,12));await mkdir(consumer,{recursive:true});
await writeFile(resolve(consumer,"package.json"),JSON.stringify({name:"managed-display-consumer",private:true,type:"module",dependencies:{"@c64displaykit/canvas":"file:"+resolve(output,archive.filename)}}));
command("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund"],consumer);
const packed=resolve(consumer,"node_modules/@c64displaykit/canvas");
const nodeImport=command(process.execPath,["--input-type=module","-e",`import assert from 'node:assert/strict';import {createColodoreDisplay} from '@c64displaykit/canvas';import {createColodoreDisplay as direct} from '@c64displaykit/canvas/controller';assert.equal(createColodoreDisplay,direct);assert.equal(typeof document,'undefined');assert.throws(()=>createColodoreDisplay(),e=>e.domain==='controller'&&e.code==='browserUnavailable');console.log('Installed default/controller entries import without DOM');`],consumer).trim();
const input=JSON.parse(await readFile(resolve(root,"Verification/BrowserImportParity/Fixtures/v1/input.json")));
const base=resolve(root,"Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1");
const cases=JSON.parse(await readFile(resolve(base,"cases.json")));
const fixtures=await Promise.all(cases.pngCases.filter(c=>input.cases.some(n=>n.id===`decoded/${c.id}`&&n.image)).map(async c=>({id:c.id,bytes:Array.from(await readFile(resolve(base,c.path)))})));
const server=createVerificationServer({onReport(){}});
const installed=createServer(async(req,res)=>{try{const path=decodeURIComponent(new URL(req.url,"http://localhost").pathname);if(req.method!=="GET"||path.includes(".."))throw Error("invalid path");let body,type;
 if(path==="/Verification/Browser/controller.html"){body=await readFile(resolve(root,"Verification/Browser/controller.html"));type="text/html";}
 else if(path==="/Verification/Browser/controller-checks.js"){body=await readFile(resolve(root,"Verification/Browser/controller-checks.js"));type="text/javascript";}
 else if(path.startsWith("/Browser/src/")){body=await readFile(resolve(packed,path.slice(9)));type="text/javascript";}
 else throw Error("unavailable");res.writeHead(200,{"Content-Type":type,"Cache-Control":"no-store"});res.end(body);
}catch{res.writeHead(404);res.end("Not found");}});
const servers=[server,installed],origins=[];
for(const s of servers){await new Promise(r=>s.listen(0,"127.0.0.1",r));origins.push(`http://127.0.0.1:${s.address().port}`);}
const report={status:"running",archive:archive.filename,packageFiles:archive.files.map(f=>f.path),nodeImport,fixtureCount:fixtures.length,engines:[]};let failed=false;
try{for(const name of ["chromium","webkit"]){let browser;const run={engine:name,status:"running",runs:[]};report.engines.push(run);
 try{browser=await ({chromium,webkit}[name]).launch(name==="chromium"?{headless:true,channel:"chromium"}:{headless:true});run.version=browser.version();
 for(const density of [1,2]){const variants=[];
 for(const [i,origin] of origins.entries()){const context=await browser.newContext({deviceScaleFactor:density}),page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 try{await page.route("**/*",r=>(r.request().url().startsWith(origin+"/")||r.request().url().startsWith("blob:"))?r.continue():r.abort());await page.goto(origin+"/Verification/Browser/controller.html");
 const result=await page.evaluate(async fixtures=>{const api=await import("/Browser/src/index.js"),direct=await import("/Browser/src/controller.js");if(api.createColodoreDisplay!==direct.createColodoreDisplay)throw Error("Entry functions differ");const {runControllerChecks}=await import("/Verification/Browser/controller-checks.js");return runControllerChecks(api,fixtures);},fixtures);assert.deepEqual(errors,[]);variants.push(result);
 run.runs.push({density,package:i===0?"checkout":"installed",...result});console.log(`${name} DPR ${density} ${i===0?"checkout":"installed"}: ${result.checks.length} checks, ${result.comparisons.length} exact frames`);
 }finally{await context.close();}}
 assert.deepEqual(variants[0].comparisons,variants[1].comparisons,"Packed and checkout frames must match exactly");
 }run.status="passed";
 }catch(error){failed=true;run.status="failed";run.error=String(error.stack??error);console.log(`${name}: failed ${error.message}`);}finally{await browser?.close();}
}}finally{for(const s of servers)await new Promise(r=>s.close(r));}
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");process.exitCode=failed?1:0;

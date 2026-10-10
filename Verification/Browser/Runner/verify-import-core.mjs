// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {mkdir,writeFile,readFile} from "node:fs/promises";
import {resolve} from "node:path";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const output=resolve(process.argv[2]??"/tmp/c64displaykit-browser-import-core"), root=fileURLToPath(new URL("../../../",import.meta.url));
await mkdir(output,{recursive:true});
const server=createVerificationServer({onReport(){}});await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin=`http://127.0.0.1:${server.address().port}`, report={status:"running",engines:[]};
let failed=false;
try {
  for(const engine of ["chromium","webkit"]){
    let browser;
    try {
      browser=await ({chromium,webkit}[engine]).launch(engine==="chromium"?{headless:true,channel:"chromium"}:{headless:true});
      const page=await browser.newPage(), errors=[];page.on("pageerror",e=>errors.push(String(e)));
      await page.route("**/*",route=>route.request().url().startsWith(origin+"/")?route.continue():route.abort());
      await page.goto(origin+"/Verification/Browser/import-core.html");await page.waitForFunction(()=>window.importReport,{timeout:60000});
      const result=await page.evaluate(()=>window.importReport);report.engines.push({engine,version:browser.version(),errors,...result});
      assert.equal(result.status,"passed",JSON.stringify(result));assert.deepEqual(errors,[]);
      console.log(`${engine}: exact Swift core parity passed ${result.cases} cases`);
    }catch(error){failed=true;report.engines.push({engine,status:"failed",error:String(error.stack??error)});}
    finally{await browser?.close();}
  }
}finally{await new Promise(resolve=>server.close(resolve));}
function command(cmd,args,cwd){const r=spawnSync(cmd,args,{cwd,encoding:"utf8"});assert.equal(r.status,0,r.stdout+r.stderr);return r.stdout;}
try {
  const archive=JSON.parse(command("npm",["pack","--json","--pack-destination",output],resolve(root,"Browser")))[0];
  const consumer=resolve(output,`consumer-${archive.shasum.slice(0,12)}`);await mkdir(consumer,{recursive:true});
  await writeFile(resolve(consumer,"package.json"),JSON.stringify({name:"import-core-consumer",type:"module",private:true,dependencies:{"@c64displaykit/canvas":"file:"+resolve(output,archive.filename)}}));
  command("npm",["install","--offline","--ignore-scripts","--no-audit","--no-fund"],consumer);
  const input=JSON.parse(await readFile(resolve(root,"Verification/BrowserImportParity/Fixtures/v1/input.json"))), expected=JSON.parse(await readFile(resolve(root,"Verification/BrowserImportParity/Fixtures/v1/native-output.json")));
  await writeFile(resolve(consumer,"input.json"),JSON.stringify(input));await writeFile(resolve(consumer,"expected.json"),JSON.stringify(expected));
  await writeFile(resolve(consumer,"protocol.js"),await readFile(resolve(root,"Verification/BrowserImportParity/protocol.js")));
  await writeFile(resolve(consumer,"check.mjs"),`import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import * as api from '@c64displaykit/canvas/import';import * as main from '@c64displaykit/canvas';import * as png from '@c64displaykit/canvas/png';import {runCases,compareReports} from './protocol.js';const input=JSON.parse(readFileSync('input.json')),expected=JSON.parse(readFileSync('expected.json'));assert.equal(typeof document,'undefined');assert.equal(api.prepareImageImport,main.prepareImageImport);assert.deepEqual(compareReports(runCases(api,input),expected),[]);const encoded=await png.encodeIndexedPNGBytes({width:3,height:1,indices:Uint8Array.of(2,6,1)});assert.equal(api.readPNGMetadata(encoded).declaresCanonicalC64Palette,true);assert.equal(typeof document,'undefined');console.log('Installed package PNG export and '+input.cases.length+' exact core cases without a DOM.');`);
  report.packedConsumer={status:"passed",archive:archive.filename,files:archive.files.map(f=>f.path),output:command(process.execPath,["check.mjs"],consumer).trim()};
}catch(error){failed=true;report.packedConsumer={status:"failed",error:String(error.stack??error)};}
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");
console.log(`Import core verification ${report.status}: ${output}`);process.exitCode=failed?1:0;

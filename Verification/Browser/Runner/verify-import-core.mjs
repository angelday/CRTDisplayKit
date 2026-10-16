import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const output=resolve(process.argv[2]??"/tmp/c64displaykit-browser-import-core");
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
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");
console.log(`Import core verification ${report.status}: ${output}`);process.exitCode=failed?1:0;

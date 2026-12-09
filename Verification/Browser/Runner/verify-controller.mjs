import assert from "node:assert/strict";
import {chromium,webkit} from "playwright";
import {createVerificationServer} from "../serve.mjs";
import {readFile,writeFile,mkdir} from "node:fs/promises";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../../",import.meta.url)),output=resolve(process.argv[2]??"/tmp/crtdisplaykit-controller");
await mkdir(output,{recursive:true});
const input=JSON.parse(await readFile(resolve(root,"Verification/BrowserImportParity/Fixtures/v1/input.json")));
const base=resolve(root,"Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1");
const cases=JSON.parse(await readFile(resolve(base,"cases.json")));
const fixtures=await Promise.all(cases.pngCases.filter(c=>input.cases.some(n=>n.id===`decoded/${c.id}`&&n.image)).map(async c=>({id:c.id,bytes:Array.from(await readFile(resolve(base,c.path)))})));
const server=createVerificationServer({onReport(){}});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const origin=`http://127.0.0.1:${server.address().port}`;
const report={status:"running",fixtureCount:fixtures.length,engines:[]};let failed=false;
try{for(const name of ["chromium","webkit"]){let browser;const run={engine:name,status:"running",runs:[]};report.engines.push(run);
 try{browser=await ({chromium,webkit}[name]).launch(name==="chromium"?{headless:true,channel:"chromium"}:{headless:true});run.version=browser.version();
 for(const density of [1,2]){const context=await browser.newContext({deviceScaleFactor:density}),page=await context.newPage(),errors=[];page.on("pageerror",e=>errors.push(String(e)));
 try{await page.route("**/*",r=>(r.request().url().startsWith(origin+"/")||r.request().url().startsWith("blob:"))?r.continue():r.abort());await page.goto(origin+"/Verification/Browser/controller.html");
 const result=await page.evaluate(async fixtures=>{const api=await import("/JavaScript/test/api.js"),direct=await import("/JavaScript/src/internal/controller.js");if(api.createDisplayController!==direct.createDisplayController)throw Error("Entry functions differ");const {runControllerChecks}=await import("/Verification/Browser/controller-checks.js");return runControllerChecks(api,fixtures);},fixtures);assert.deepEqual(errors,[]);
 run.runs.push({density,package:"internal",...result});console.log(`${name} DPR ${density} internal: ${result.checks.length} checks, ${result.comparisons.length} exact frames`);
 const vice=result.webgl.vice,deluxe=result.webgl.crtGeomDeluxe;
 console.log(`  VICE WebGL: ${vice.error??vice.results.map(r=>`${r.picture} ${r.scale}x ${r.aspectMode} @${r.deviceScale}: ${r.differences} differing`).join("; ")}`);
 console.log(`  CRT-Geom Deluxe WebGL: ${deluxe.error??deluxe.results.map(r=>`${r.width}x${r.height} ${r.curvature?"curved":"flat"}: ${r.passes?"passes":"fails"} (largest ${r.difference?.maximum}, ${((r.difference?.shareOverOne??0)*100).toFixed(4)}% over 1, mean ${r.difference?.mean.toFixed(4)})`).join("; ")}`);
 }finally{await context.close();}
 }run.status="passed";
 }catch(error){failed=true;run.status="failed";run.error=String(error.stack??error);console.log(`${name}: failed ${error.message}`);}finally{await browser?.close();}
}}finally{await new Promise(resolve=>server.close(resolve));}
report.status=failed?"failed":"passed";await writeFile(resolve(output,"report.json"),JSON.stringify(report,null,2)+"\n");process.exitCode=failed?1:0;

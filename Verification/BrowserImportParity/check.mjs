import {canonicalExpectations} from "./canonical-expectations.js";
import {readFile, writeFile} from "node:fs/promises";
import assert from "node:assert/strict";
import * as api from "../../JavaScript/src/internal/import.js";
import {runCases, compareReports} from "./protocol.js";
const input=JSON.parse(await readFile(new URL("Fixtures/v1/input.json",import.meta.url))), expected=JSON.parse(await readFile(new URL("Fixtures/v1/native-output.json",import.meta.url)));
const actual=runCases(api,input), differences=compareReports(actual,canonicalExpectations(expected,api.CANONICAL_PALETTE));
if(process.argv[2]) await writeFile(process.argv[2],JSON.stringify(actual)+"\n");
for(const id of differences.slice(0,8)) {
  const a=actual.cases.find(c=>c.id===id), e=expected.cases.find(c=>c.id===id);
  console.error(id);
  if(a.error||e.error) console.error(JSON.stringify({actual:a,expected:e}));
  else console.error(JSON.stringify({actual:a.result?.accepted?.acceptedMappings??a.result,expected:e.result?.accepted?.acceptedMappings??e.result}));
}
assert.deepEqual(differences,[],`Swift/browser import differences: ${differences.join(", ")}`);
console.log(`Exact Swift/Node core parity passed: ${input.cases.length} cases.`);

import {createColodoreRenderer} from "/JavaScript/test/api.js";
import {createOriginalOracle} from "./original-oracle.js";
import {require, readback, difference, canonicalIndices} from "./comparison-support.js";

const status = document.getElementById("status");
const result = document.getElementById("result");
const report = {suite: "goldens", startedAt: new Date().toISOString(), userAgent: navigator.userAgent,
  devicePixelRatio, contextMode: "willReadFrequently=false", status: "running", comparisons: [],
  captureComparisons: [], diagnostics: []};
const resources = [];
async function digest(bytes) {
  return [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))]
    .map((value) => value.toString(16).padStart(2, "0")).join("");
}
async function pinnedPNG(entry) {
  const response = await fetch("/" + entry.path);
  require(response.ok, `missing fixture: ${entry.path}`);
  const bytes = await response.arrayBuffer();
  require(bytes.byteLength === entry.byteCount && await digest(bytes) === entry.sha256, `fixture hash mismatch: ${entry.path}`);
  const url = URL.createObjectURL(new Blob([bytes], {type: "image/png"}));
  try {
    const image = new Image(); image.src = url; await image.decode();
    require(image.naturalWidth === entry.width && image.naturalHeight === entry.height, `fixture dimensions differ: ${entry.path}`);
    const canvas = document.createElement("canvas"); canvas.width = entry.width; canvas.height = entry.height;
    canvas.getContext("2d").drawImage(image, 0, 0);
    return readback(canvas);
  } finally { URL.revokeObjectURL(url); }
}
function within(metrics, limits) {
  return metrics.maximumRGB <= limits.maximumRGB && metrics.meanRGB <= limits.meanRGB && metrics.maximumAlpha <= limits.maximumAlpha;
}
try {
  const manifestResponse = await fetch("./golden-fixtures.json");
  require(manifestResponse.ok, "browser fixture manifest unavailable");
  const manifestBytes = await manifestResponse.arrayBuffer();
  const manifest = JSON.parse(new TextDecoder().decode(manifestBytes));
  report.fixtureManifestSHA256 = await digest(manifestBytes);
  report.historicalLimits = manifest.historicalLimits;
  const original = await createOriginalOracle({willReadFrequently: false}); resources.push(original);
  report.sourceSHA256 = original.sourceSHA256;
  const api = createColodoreRenderer(); resources.push(api);
  const diagnostic = [];
  for (const [name, willReadFrequently] of [["original-default", null], ["readback", true]]) {
    const oracle = await createOriginalOracle({willReadFrequently}); resources.push(oracle);
    diagnostic.push({name, oracle});
  }
  for (const fixture of manifest.fixtures) {
    const image = canonicalIndices(await pinnedPNG(fixture.input));
    for (const [output, capture] of Object.entries(fixture.captures)) {
      const reference = await pinnedPNG(capture);
      const expected = original.render(image, manifest.referenceSettings, output);
      // Frozen capture keys retain their historical names.
      api.render(image, {settings: manifest.referenceSettings, output: output === "presentation-3x" ? "3x" : output});
      const actual = api.readback();
      const metrics = difference(actual, expected);
      report.comparisons.push({name: fixture.name, output, ...metrics});
      require(metrics.differingPixels === 0, `original/port mismatch: ${fixture.name}/${output}`);
      const originalMetrics = difference(expected, reference);
      const publicMetrics = difference(actual, reference);
      report.captureComparisons.push({name: fixture.name, output, referencePath: capture.path,
        original: {...originalMetrics, withinLimits: within(originalMetrics, manifest.historicalLimits)},
        public: {...publicMetrics, withinLimits: within(publicMetrics, manifest.historicalLimits)},
        originalRGBA_SHA256: await digest(expected.rgba), publicRGBA_SHA256: await digest(actual.rgba), referenceRGBA_SHA256: await digest(reference.rgba)});
      for (const {name, oracle} of diagnostic) {
        const sample = oracle.render(image, manifest.referenceSettings, output);
        const metrics = difference(sample, reference);
        report.diagnostics.push({fixture: fixture.name, output, mode: name, ...metrics,
          withinLimits: within(metrics, manifest.historicalLimits)});
      }
    }
  }
  require(report.comparisons.length === 6 && report.captureComparisons.length === 6 && report.diagnostics.length === 12, "golden coverage is incomplete");
  report.sourceParity = "passed";
  report.historicalCompatibility = report.captureComparisons.every((comparison) => comparison.public.withinLimits) ? "passed" : "failed";
  report.status = report.historicalCompatibility === "passed" ? "passed" : "failed";
  status.textContent = `Source parity passed; historical PNG compatibility ${report.historicalCompatibility}.`;
} catch (error) {
  report.status = "failed"; report.error = String(error.stack ?? error);
  status.textContent = "Browser golden verification failed.";
} finally {
  for (const resource of resources) resource.dispose();
  report.finishedAt = new Date().toISOString();
  result.textContent = JSON.stringify(report, null, 2);
  const response = await fetch("/report", {method: "POST", body: JSON.stringify(report)});
  if (!response.ok) status.textContent += " Report could not be saved.";
}

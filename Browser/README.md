# C64DisplayKit Canvas Port

This private ES-module package is the browser portion of C64DisplayKit. Story 1 establishes the data contract and source-audit tests. A Canvas renderer is not available yet; the renderer and browser execution tests follow [the five-story plan](../docs/CANVAS_PORT_PLAN.md).

Requirements for contract tests: Node.js 22 or later. Runtime contract code uses standard JavaScript and has no dependencies or DOM access. The Node minimum is a test-tool requirement, not a claim about browser compatibility.

```sh
cd Browser
npm test
```

No npm install is needed: there are no dependencies. No package is published and the package remains private. Its initial 0.1.0 manifest version is independent of the native library or a consuming app's version.

## Current Data Contract

```js
import {
  createIndexedImage,
  normalizeSettings,
  settingsFromConfiguration,
  outputDimensions,
  COLODORE_REFERENCE_SETTINGS,
} from "./src/contract.js";

const image = createIndexedImage({
  width: 320,
  height: 200,
  indices: new Uint8Array(320 * 200),
});
const settings = normalizeSettings({brightness: 55});
const referenceSettings = normalizeSettings(COLODORE_REFERENCE_SETTINGS);
const outputSize = outputDimensions("presentation-3x");
// These are prepared inputs/settings only. No renderer exists in Story 1.
```

Input contains exactly 64,000 canonical indices 0...15 in row-major order. createIndexedImage snapshots the caller's bytes. Its returned indices remain a mutable typed array; a future renderer will snapshot inputs at its boundary. The first port accepts expanded 320x200 opaque display input; 160x200 cell expansion, arbitrary geometry, and RGB mapping are separate concerns.

normalizeSettings accepts partial camelCase settings, rejects unknown keys and invalid types/ranges, and returns a frozen settings object. Public defaults match native DisplayKit: Hanover bars off and full-chroma delay. COLODORE_REFERENCE_SETTINGS enables Hanover bars and U-only 1084 delay to match the original page/captures. Other public settings are brightness/contrast/saturation 0...100, scanLines, chromaSubsampling, delayLine, and chipRevision vicii-normal|vicii-first.

settingsFromConfiguration accepts the complete version-1 native JSON schema; configurationFromSettings exports it. Unknown/missing keys, unsupported versions, and wrong values fail explicitly. Output selection is independent: signal-rgb → 320x200, presentation-2x → 600x399, presentation-3x → 900x598. Square-pixel output and expert source sliders are not supported by this first contract.

## Source And License

The contract and tests are new GPL-2.0-or-later project code. Pepto's original HTML has separate provenance and is outside the package's files list. Its terms are unresolved; the project license does not grant permission for the original JavaScript. [The source audit](../docs/COLODORE_CANVAS_SOURCE_AUDIT.md) records the extraction boundary and browser-specific behavior to preserve.

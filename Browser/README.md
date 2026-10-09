# C64DisplayKit Canvas Port

This private ES-module package is the browser portion of C64DisplayKit. Story 1 established the data contract. Story 2 adds an internal VIC-II Canvas core and real-browser comparisons with the pinned original. The reusable public renderer API follows in Story 3 of [the five-story plan](../docs/CANVAS_PORT_PLAN.md); only the contract is currently exported.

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
// These are prepared inputs/settings only. The public renderer API follows in Story 3.
```

Input contains exactly 64,000 canonical indices 0...15 in row-major order. createIndexedImage snapshots the caller's bytes. Its returned indices remain a mutable typed array; a future renderer will snapshot inputs at its boundary. The first port accepts expanded 320x200 opaque display input; 160x200 cell expansion, arbitrary geometry, and RGB mapping are separate concerns.

normalizeSettings accepts partial camelCase settings, rejects unknown keys and invalid types/ranges, and returns a frozen settings object. Public defaults match native DisplayKit: Hanover bars off and full-chroma delay. COLODORE_REFERENCE_SETTINGS enables Hanover bars and U-only 1084 delay to match the original page/captures. Other public settings are brightness/contrast/saturation 0...100, scanLines, chromaSubsampling, delayLine, and chipRevision vicii-normal|vicii-first.

settingsFromConfiguration accepts the complete version-1 native JSON schema; configurationFromSettings exports it. Unknown/missing keys, unsupported versions, and wrong values fail explicitly. Output selection is independent: signal-rgb → 320x200, presentation-2x → 600x399, presentation-3x → 900x598. Square-pixel output and expert source sliders are not supported by this first contract.

## Source And License

The contract and tests are new GPL-2.0-or-later project code. The internal renderer adapts Pepto's original VIC-II code and retains its separate attribution and unresolved source terms. [NOTICE.md](NOTICE.md) distinguishes those terms from the project grant; package metadata points to that notice. The pinned HTML and artwork stay outside the package's files list. [The source audit](../docs/COLODORE_CANVAS_SOURCE_AUDIT.md) records the extraction boundary and browser-specific behavior to preserve.

## Internal Canvas Verification

The verification page runs numerical tests automatically when opened in a real browser. It is a test harness, not the public example or manual UI acceptance.

From the repository root:

```sh
node Verification/Browser/serve.mjs /tmp/c64displaykit-canvas-story2-report.json 8765
```

Open http://127.0.0.1:8765/Verification/Browser/story2.html, wait for its pass/fail result, then check the saved report in another terminal:

```sh
node Verification/Browser/check-report.mjs /tmp/c64displaykit-canvas-story2-report.json
```

The server binds only to loopback and serves verification code, the pinned reference, its manifest, and existing package-owned golden PNGs. It does not fetch the live site or install browser dependencies. Stop it with Ctrl+C after checking. The page requires a real browser's Canvas 2D and a local secure context for source hashing; Node contract tests do not replace it.

Default execution preserves the original context attributes, pipeline, and RGB-stage/display topology. Optional diagnostic pages use ?mode=cpu (willReadFrequently=true) or ?mode=drawing (willReadFrequently=false) identically in the original and port. These are internal test settings, not public display configuration keys. Canvas allocation hints can change sampling/compositing results, so comparisons are exact within an engine/mode and historical capture metrics are reported separately.

The 729-comparison suite covers four synthetic inputs, 58 setting profiles, three output modes, three existing artwork inputs, and consecutive renders with scanlines/settings/size changes. Its primary gate requires exact RGBA against the original. The six original → historical PNG comparisons are baseline measurements; discrepancies stay explicit for the later browser-golden story and do not broaden its thresholds. [The Story 2 record](../docs/CANVAS_STORY_2_VERIFICATION.md) records tested engine versions and limits.

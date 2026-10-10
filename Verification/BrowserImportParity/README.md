# Native And Browser Import Core Parity

Version-1 inputs contain 365 cases: the shared raw/bounded-scan/PNG-metadata/source-order/phase baseline, nine native-decoded synthetic PNG rasters, occupied/unused/replacement/reset/invalid edits, explicit acceptance and standalone mapping errors, geometry/limits/alpha errors, joint phase capacity/policy cases, corrupt metadata, and 256 deterministic varied/near-canonical/gray palettes with masks. Source fixture bytes are unchanged. No external artwork is introduced.

Native/Sources/ImportParity calls the actual public Swift APIs to write each expected observation, including structured error payloads. protocol.js calls the public browser API and serializes the same data; it contains no matcher, parser, or reconstruction implementation. Node and real Chromium/WebKit use it. Native-decoded RGBA is shared as input so browser decoder/color-management differences cannot be mistaken for data-core errors. The separate browser PNG adapter story will exercise actual PNG decoding.

```sh
swift run --package-path Verification/BrowserImportParity/Native --scratch-path /tmp/c64displaykit-browser-import-oracle -c release native-import-parity Verification/BrowserImportParity/Fixtures/v1/input.json /tmp/c64displaykit-native-import-current.json
node Verification/BrowserImportParity/check.mjs /tmp/c64displaykit-browser-import-current.json
PLAYWRIGHT_BROWSERS_PATH=/tmp/c64displaykit-playwright-browsers node Verification/Browser/Runner/verify-import-core.mjs /tmp/c64displaykit-browser-import-core
```

The pinned native output is compared exactly; no channel, index, mask, ordering, or structured-error tolerance is allowed. compareReports rejects missing/extra cases as well as changed values. Assignment costs retain native operation order; ascending columns and strict '<' comparisons preserve solver ties. The original two arbitrary-cost tie fixtures are tested independently. Cross-engine/core results are distinct from renderer Canvas/source/history gates.

Recreate inputs only when deliberately updating this version's records: run the oracle's decode mode against Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1, pass its temporary JSON to generate-cases.mjs, then generate native-output.json through the oracle. Recheck and update the manifest rather than replacing expected output to excuse mismatches. Future behavior changes should retain historical records. Existing source matrices and original reference files remain pinned.

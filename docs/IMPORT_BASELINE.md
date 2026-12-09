# Import Baselines And Frozen Data

`Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1` stores project-owned synthetic inputs and reviewed observations from the original native analyzer and verification-only helper snapshot. It is test data, excluded from runtime packages.

## Files And Independence

| File | Purpose |
|---|---|
| `cases.json` | Inputs |
| `expected.json` | Frozen observed results; tests never generate their own answers |
| `schema.json` | Versioned envelopes and lossless run encoding |
| `manifest.json` | SHA-256/size inventory, PNG dimensions, and native capture environment |
| `png/` | 17 synthetic or deliberately invalid PNG inputs |

Native tests call production APIs against frozen observations. The separate capture tool checks supplied helper behavior; Node audits the data independently. Current Swift/browser API parity uses its own corpus under `Verification/BrowserImportParity/Fixtures/v1`.

## Cases And Encoding

| Group | Count | Coverage |
|---|---:|---|
| `rawCases` | 19 | RGBA geometry/counts, scan budgets, mappings, transparency, export/errors |
| `pngCases` | 17 | Decoding, metadata, indexed/truecolor, profiles/gamma/orientation, invalid bytes |
| `sourceOrderCases` | 5 | PLTE association, encounter order, threshold boundaries |
| `assignmentTieCases` | 2 | Deterministic equal-cost Hungarian assignments |
| `editCases` | 6 | Occupied/unused slot changes, selection, cancellation |
| `phaseCases` | 5 | Alignment, reversal, ambiguity, dimensions, alpha |
| `phaseMappingCases` | 2 | Intent inheritance, phase-only fallback, historical collision |

Stable IDs and input/observation order are part of the format. Invalid raw geometry/counts are deliberate characterization inputs, not permitted production values.

RGBA uses four-byte `colors` and `[colorIndex, repeatCount]` runs, expanded top-row-first without resampling. Hidden RGB in clear pixels proves it does not affect counting/mapping; native decoding may zero it. Large observations can use `rgbaBytes`. Index runs use `[canonicalIndex, repeatCount]`; `transparentMaskRuns` uses 1 for clear. Runs preserve every pixel, including the 384x272 case.

Observations record scans/errors, status, ordered proposals, accepted indices/masks, revised mappings, and indexed PNG hashes. PNG records also retain metadata, decoded pixels, historical shortcuts/routes, preview results, and legacy helper output. Near-limit errors retain exact counts; exceeded diagnostic budgets use null. Route/edit records characterize data decisions without executing windows, gestures, camera, rendering, or alerts.

## Compatibility And Updates

Raw RGBA is the portable algorithm baseline. PNG observations depend on the manifest's native environment and NSImage → TIFF → Core Image decoder path; rounding, profiles, and orientation are measured. Decoder changes require investigation, not wider thresholds or silent replacement of version 1.

Historical empty-image shortcuts, partial-alpha behavior, and phase collisions document prior behavior; they are not requirements to reproduce defects in new APIs. Preserve the evidence and cover intentional corrections separately. Two partial-alpha captures can emit ImageIO TIFF-finalization diagnostics while verification succeeds; they do not represent successful indexed export.

Use [Testing](TESTING.md#import-baselines-and-cross-language-parity) for checks. The structural checker covers this format, not arbitrary JSON Schema. New observations require review and an updated fixture inventory. Capture candidates only outside the fixture tree:

```sh
swift run --package-path Verification/ImageImportBaseline --scratch-path /tmp/crtdisplaykit-image-import-baseline image-import-baseline capture Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1 /tmp/crtdisplaykit-image-import-candidate.json
```

The current parity corpus compares public APIs, includes native-decoded pixels, and preserves solver ties/operation order. Replacing its inputs or `native-output.json` likewise requires an intentional reviewed baseline update.

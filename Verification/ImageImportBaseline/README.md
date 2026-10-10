# Native Image Import Baseline Capture

A standalone, verification-only Swift package for the first [image import story](../../docs/IMAGE_IMPORT_AND_BROWSER_DISPLAY_PLAN.md). It depends on the public native C64DisplayKit product and contains a pinned snapshot of supplied native import helpers. It does not replace production code, open windows, launch an application, require another checkout at runtime, or publish anything.

## Verify The Frozen Observations

From the C64DisplayKit repository root:

```sh
swift run --package-path Verification/ImageImportBaseline \
  --scratch-path /tmp/c64displaykit-image-import-baseline \
  image-import-baseline verify \
  Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 \
  Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1/expected.json
node Verification/ImageImportBaseline/check-fixtures.mjs
swift test --scratch-path /tmp/c64displaykit-agent-build
```

verify compares all 56 observation cases with expected.json and never rewrites it. The dependency-free Node command checks 20 pinned fixture files and the input/observation structure, without claiming browser import/mapping parity. Package tests separately exercise current production import/encoding APIs against frozen raw expectations. [The format guide](../../docs/IMAGE_IMPORT_BASELINE_FORMAT.md) describes the groups and lossless run encoding.

## Capture For Inspection

An explicit capture command writes candidate observations to a temporary file:

```sh
swift run --package-path Verification/ImageImportBaseline \
  --scratch-path /tmp/c64displaykit-image-import-baseline \
  image-import-baseline capture \
  Tests/C64DisplayKitTests/Resources/ImageImportBaseline/v1 \
  /tmp/c64displaykit-image-import-candidate.json
```

Use capture to inspect the pinned current behavior or diagnose a difference, not to overwrite expectations automatically. The first-story data was reviewed before freezing. Future intended corrections require an explicit policy decision and verification record. Decoder observations are environment-specific; algorithm expectations use the same decoded RGBA/metadata in both languages.

## Scope And Provenance

SuppliedImageProcessing.swift, SuppliedColorScience.swift, SuppliedHungarianAlgorithm.swift, and SuppliedPreparation.swift preserve the audited native helper bodies. Preparation adds fileprivate visibility for three observation accesses plus test-only adapters. main.swift adds observation serialization, a legacy helper sequence, integer-slot edit semantics, route classification, and phase mapping inheritance. It does not execute the editor or SwiftUI gesture handling. The [source manifest](../../docs/IMAGE_IMPORT_BASELINE_SOURCE_MANIFEST.json) records original revision, full-source/span hashes, adaptations, notices, and captured-file hashes.

The original project-owned source headings are retained where captured. New verification code has GPL-2.0-or-later headers and Copyright (C) 2026 Jozsef Schaffer. The PNGs are newly generated synthetic data with standard PNG chunks, zlib payloads, and CRCs; no artwork collection or third-party image is included.

Two current partial-alpha preview cases cause ImageIO to log CGImageDestinationFinalize failure for TIFF while the verifier exits successfully. Those diagnostics reproduce the supplied preview path; they are not suppressed or treated as successful indexed export. The frozen data records partial-alpha rejection and missing legacy indexed output. Core Image/PNG helper execution verifies data processing, not application interaction.

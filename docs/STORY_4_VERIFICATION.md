# Story 4 Verification

Date: October 9, 2026. Status: implementation and automated gates passed; user confirmation of the native lab preview, controls, and export remains pending. No native app or browser capture workflow was launched by the agent for manual testing.

## Starting State

- Repository: `C64DisplayKit`, clean at commit `3820cc0`, the independent golden-suite story.
- Supplied tool/example source: revision `bfa4860bea1d739fed7fdf4ef5b7732c56b331ea`.
- Toolchain: Apple Swift 6.4, Xcode 27.0 (27A266a), Apple M1 GPU, Python 3, and Node.js for capture-helper syntax checks.
- Existing changes in the authorized consumer checkout were preserved.

## Delivered

The root package now exports the `c64displaykit` executable product as well as the library. The CLI imports the public library and preserves its PNG mapping, indexed export, 2x/3x/square rendering, palette export, configuration overrides, and raw preview entry point. Its version-1 JSON schema, validation, diagnostics, and enum string mappings now belong to the public `C64DisplayConfiguration` library API rather than private executable code.

The separate package in Examples/ColodoreLab depends only on the public library product. Three supplied SwiftUI/Metal lab files retain their existing controls/rendering behavior; input and reference images now resolve through the example's Bundle.module. The example owns nine golden PNG copies, each byte-identical to the test fixture recorded in the existing manifest.

The [tools source manifest](TOOLS_SOURCE_MANIFEST.json) records supplied source hashes and changes. New project-owned files include the example manifest/resource loader, app-bundle builder, eight configuration tests, and CLI checker. The two capture helpers retain their JavaScript behavior and use the package's fixture-selection path. No website renderer code or consuming application code was added.

All established renderer/shader files remain unchanged. The only library implementation addition is the shared configuration API. No consumer source/project/version settings changed, and nothing was staged, committed, or pushed by the agent.

## Package And CLI Build

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

The final build succeeded and produced the library and CLI. The CLI sources use `Sources/C64DisplayKitCLI` so their directory is distinct from `Sources/C64DisplayKit` on case-insensitive macOS filesystems. An initial case-only folder name was corrected after SwiftPM detected it as a library/executable collision.

The inherited generic Metal byte-upload warning remains as recorded in Story 2. No compile errors remain.

## Golden And Configuration Tests

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build
```

All 31 XCTest tests passed in Debug: the existing 23 golden/import/PNG cases and eight new configuration cases. No tests were skipped. The new cases protect the original emitted JSON contract, non-default round trips, unknown fields, missing fields, unsupported versions, enum values, calibration bounds, and non-finite direct settings.

An isolated copy containing Package.swift, Sources, Tests, Examples, Verification, and Scripts was built and tested in Release from an unrelated working directory:

```sh
swift test --package-path <isolated-copy>/C64DisplayKit \
  --scratch-path /tmp/c64displaykit-story4-isolated-build -c release
```

That run also passed all 31 XCTest tests with zero skips, including actual Metal comparisons. The auxiliary Swift Testing runner's zero-test line is not the XCTest result. Configuration extraction did not change renderer settings defaults or golden comparison limits.

## Non-UI CLI Checks

The reproducible checker is Verification/CLI/verify_cli.py and uses only Python's standard library. It parses PNG structure, verifies CRCs, decodes PNG pixel data, checks dimensions/palette/alpha, and exercises the executable's success and rejection paths. It never invokes --preview.

```sh
cli_bin="$(swift build --scratch-path /tmp/c64displaykit-agent-build -c release --show-bin-path)/c64displaykit"
python3 Verification/CLI/verify_cli.py "$cli_bin" \
  --output-directory /tmp/c64displaykit-story4-cli
```

The actual run also supplied --reference-executable with a separately built reference CLI. All 23 checks passed. Default JSON matched the reference, and all twelve image comparisons matched decoded RGBA pixels exactly: canonical indexed output, 2x/3x/square rendering, configuration/default equivalence, override precedence, combined calibration/effects/revision, palette output, and three import samples.

The checks also exercised transparent indexed output, transparent CRT rejection, partial-alpha rejection, over-sixteen-color rejection, invalid configuration versions/keys/ranges/delay values, configuration without rendering, and non-finite command-line calibration. PNG CRC and structure checks were performed. The checker does not claim exhaustive CLI parser coverage.

The same 23 checks passed for the isolated Release executable using only its own fixture files, from an unrelated working directory. Reports remain at `/tmp/c64displaykit-story4-cli/verification.json` and `/tmp/c64displaykit-story4-isolated-cli/verification.json`, with per-image pixel hashes.

## Native Lab Build And Packaging

```sh
Scripts/build-colodore-lab.sh
```

The example compiled in Release. The builder created `/tmp/c64displaykit-lab-app/Colodore Lab.app`, copied the library and example resource bundles into Contents/Resources, and signed the app ad hoc with the supplied sandbox/user-selected read-write entitlements. Signature verification and Info.plist validation passed. All nine packaged PNGs and the shader resource matched their package bytes.

The isolated copy's same script also compiled and packaged the lab using separate build/output directories. It did not depend on another checkout. The generated bundle supports local user testing; it is not a notarized release, and its fixed development bundle version is separate from library versioning.

The example's resource placement follows the generated package accessors' Bundle.main.resourceURL candidate. These structural checks establish source and resource packaging, not that the app's window, previews, controls, or file exporter behave correctly at runtime.

## Helpers And Consumer Build

Both capture helpers passed `node --check`, and the bundle builder passed `bash -n`. The CLI checker passed Python AST parsing without generating repository cache files. The live colodore.com DevTools workflow was not executed.

A consuming application's signed Release build succeeded with isolated derived data. The consumer still uses its existing implementation; its package dependency switch remains Story 5. Its prior working-tree changes were preserved.

Temporary build/test outputs are retained under `/tmp/c64displaykit-story4-*.log`. Source, example-image, fixture, naming, documentation-link, and whitespace checks were performed. No source or image publication occurred.

## Pending User Acceptance

Launch the built Colodore Lab app and exercise the checklist in [USAGE.md](../USAGE.md): startup and all three fixtures; Space between original input and CPU preview; signal/presentation and AR Correction; calibration and Reset; scanlines, Hanover bars, chroma/delay settings; Metal preview and CPU/Pepto differences under supported settings; rendered and diff PNG export.

The CLI's --preview mode also remains a user-owned interactive check. No native app was launched by the agent, and compile success is not an interaction verdict. Story 4's manual acceptance gate remains open until the user confirms these paths.

## Next Gate

Story 5 connects a consuming application to the local package and removes duplicate library ownership after integration checks. Browser rendering and VICE remain deferred.

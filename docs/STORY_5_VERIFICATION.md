# Story 5 Verification

Date: October 9, 2026. Status: consumer integration implementation and automated gates passed; manual consumer and native lab acceptance remain with the user. No app was launched for manual testing by the agent.

## Starting State

C64DisplayKit was clean at commit `deab966`, the tools/example story. The authorized consumer had prior support-manifest and untracked handoff-document work, which was inspected before migration. Its existing handoff document was retained unchanged. The obsolete manifest exclusion became unnecessary when its local library target was retired.

## Delivered

A consuming application now links the local C64DisplayKit Swift package product. Its duplicate library framework, lab, golden test target, and obsolete framework embedding are retired. Application adapters, UI, compositing, input decoding, camera, and playback logic remain consumer-owned. The adapter's comment was updated to describe current ownership; its behavior code was unchanged.

Eighteen retired source/tool/scheme files were verified against the supplied hashes or their replacement before removal, with temporary recovery copies retained during this session. Historical reference PNGs, the archived Colodore page, and the existing handoff document were kept deliberately. The consumer's helper tooling now builds through package dependencies rather than compiling renderer sources directly.

The consumer includes linked-distribution license notices while retaining its original source-component permission notice. Its release helper build script now uses the independent CLI package and includes helper resources and matching production source/build material, excluding separately licensed artwork test assets. No release, signing for publication, extension installation, or remote operation was performed.

No C64DisplayKit production source, default, shader, or comparison limit changed. This repository adds only integration documentation and this verification record.

## Fresh Consumer Build And Packaging

The consumer's signed Release build succeeded in a new isolated derived data directory before duplicate sources were removed, showing the build graph already used the package. Its final build after removal and license-resource additions also succeeded.

The log compiles library sources from the independent package checkout. The app bundle contains the package-owned resource bundle and shader bytes matching this repository, with no old C64DisplayKit.framework embedded or dynamically required. License notices are present. Development-signature verification passed with keychain trust access; the first sandbox-only verification could not read that trust state.

App Debug/Release build settings remained identical. The consumer's marketing version was not changed, and its existing offline build-number flow ran normally. Detailed application paths, build commands, version values, and runtime checklist stay in the consumer's documentation rather than this project.

## Renderer And Support Tests

```sh
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
```

All 31 package XCTest tests passed in Release with zero skips, including actual Metal comparisons and shared-configuration compatibility. The auxiliary zero-test Swift Testing line is not the XCTest result. The consumer's 36 existing support tests also passed.

The migrated gallery-preview wrapper compiled against the package and generated a JPEG from a temporary artwork-folder copy. No gallery files were changed. The release helper's fixture-free production source-bundle layout was prepared separately and successfully built as the c64displaykit product. The release script was syntax-checked, not executed for publication or cross-architecture signing.

## Ownership And Review Checks

The consumer project parses successfully, keeps only application/support targets, and references the local package product. Obsolete renderer framework file references, dependencies, embedding, and retired lab/test metadata are absent. Public consumer calls retain their existing settings/output/session APIs.

The source audit checked unchanged renderer/adapter behavior, retained reference assets, the preserved handoff document, package shader hashes, script syntax, and unchanged app build/version settings. No content in either repository was staged, committed, or pushed by the agent.

The [integration guide](CONSUMER_INTEGRATION.md) explains the reusable local-package/resource arrangement. Temporary command logs are under /tmp/c64displaykit-story5-*.log and are session evidence, not library resources.

## Pending User Acceptance

The consuming application's startup and display/raw-pixel switching, scale/aspect changes, calibration and revision selection, animation/interlaced playback, import/review, indexed PNG export, and rendered PNG/GIF export remain user checks. The native lab's Story 4 checklist also remains open. These gates are not marked complete from build success or numerical tests.

All five native stories now have their implementation and automated checks recorded. Browser Colodore work and VICE remain deferred; runtime acceptance and a later versioned dependency/release are separate user-controlled steps.

## Checkout Capitalization Follow-Up

The checkout directory was renamed to `C64DisplayKit`, preserving its Git directory and all uncommitted work. Local checkout paths and consumer package references now use that spelling. The executable remains `c64displaykit`; SwiftPM's dependency identity is also normalized to lowercase, so `.product(package: "c64displaykit")` remains correct. Original source-path provenance, reverse-DNS identifiers, and recorded temporary log names keep their actual spellings.

After the rename, a fresh Release build/test in `/tmp/c64displaykit-case-build` passed all 31 XCTest cases with no skips. The separate native lab compiled from the renamed checkout, and a fresh signed consumer Release build succeeded against the capitalized local dependency path. No app was launched, and the existing manual acceptance gates remain pending.

## Compiler Warning Follow-Up

Immutable `C64RGBColor`, `C64SourceColorMapping`, and `C64PaletteMappingProposal` now have checked `Sendable` conformance for background import preparation. No unchecked conformance was added. The private Metal constant-upload helper now requires `BitwiseCopyable`, matching its existing UInt32 and Float arguments without changing layout, shader input, or rendering math. The native source manifest records both changes.

`swift test --scratch-path /tmp/c64displaykit-case-build -c release` passed all 31 XCTest cases with zero failures and no skips after these changes, including the five GPU-execution tests. No package compiler warnings were emitted. A consuming application's signed Release compilation passed, with its detailed source-warning and project-setting verification retained in that consumer's repository. No app was launched for manual testing; the existing runtime gates remain user-owned.

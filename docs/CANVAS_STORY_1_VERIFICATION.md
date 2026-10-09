# Canvas Story 1 Verification

Date: October 9, 2026. Status: source-baseline and browser-contract acceptance gates passed. Browser renderer extraction has not started; no Canvas pixels or browser UI interactions are claimed verified by this story.

## Starting State

The independent repository was clean at 91daf43. Its native library, CLI, examples, and 31 XCTest cases were already present. No browser implementation, package manifest, or archived HTML belonged to this checkout. The native source, fixture PNGs, calibration defaults, build-number ownership, and renderer comparison limits remain unchanged.

## Delivered

[The Canvas plan](CANVAS_PORT_PLAN.md) defines five stories: source/contract, original Canvas extraction/oracle, public renderer, browser goldens, and example/local packaging. Each has explicit verification gates and separate pending manual/engine checks. WebGPU and other renderers remain deferred.

ReferenceFixtures/Colodore/colodore.html is a byte-identical copy of the supplied archived page. It retains its July 24 archive header and Pepto attribution. The source manifest pins 58,001 bytes and SHA-256 3897d8a1ff1cf86b987f352c4ddd6915f76f9b052432741b0780ee7b961613e3, inventories five external script dependencies and ten canvases, and records original function locations and constants. No dependency, remote gallery, or live page was copied. The local original source remains separately attributed reference material with unresolved reuse terms, outside runtime resources and browser package files.

Browser contains a private ES-module package with a contract export and no dependencies. It validates and snapshots expanded 320x200 canonical indexed input, validates partial public settings, reads/writes the complete native version-1 JSON schema, exposes the explicit Pepto reference profile, and defines signal/2x/3x output dimensions. Importing the contract requires no DOM. This is a real data interface with tests, not an advertised renderer stub.

The source audit records the preservation-sensitive boundaries: byte-buffered luma, Canvas chroma sampling and delay compositing, gamma/clamp order, vertical presentation crop/stretch, and the separately generated scanline mask. The source page's Hanover-on/U-only defaults are explicit reference settings; native/browser public defaults remain Hanover-off/full-chroma. Other chips, source-cell expansion, RGB import, broader geometry, and scheduling are outside this first interface.

README, USAGE, CHANGELOG, AGENTS, the native plan's next-work pointer, and provenance now describe the current browser foundation accurately. No native production or application files were changed, and no Git content was staged, committed, pushed, or published.

## Verification Commands And Results

Toolchain: Node.js v26.11.0, npm 11.20.0, Apple Swift 6.4 on arm64 macOS. Node 22 or later is the declared contract-test requirement; this story tests the available Node version and does not claim a browser compatibility matrix.

```sh
npm --prefix Browser test
```

All 14 Node tests passed, with zero failures and zero skips. They check actual input bytes and ownership, malformed dimensions/indices, output geometry, defaults/profile distinction, setting coercion/range failures, unknown options, full configuration round-trip/rejection, package export import without document, reference hash/attribution, inline-script syntax, and source dependency/default inventory. Source syntax parsing does not execute its Canvas renderer.

```sh
swift build --scratch-path /tmp/c64displaykit-agent-build -c release --product c64displaykit
cli_path="$(swift build --scratch-path /tmp/c64displaykit-agent-build -c release --show-bin-path)/c64displaykit"
"$cli_path" config > /tmp/c64displaykit-canvas-story1-native-config.json
node Verification/Browser/verify-native-configuration.mjs /tmp/c64displaykit-canvas-story1-native-config.json
swift test --scratch-path /tmp/c64displaykit-agent-build -c release
```

The CLI Release build succeeded without compiler warnings. Its actual JSON matches browser-exported default configuration and decodes back to browser defaults. All 31 native XCTest cases passed, including the five actual GPU-execution comparisons, with zero failures and no skips. The auxiliary zero-test Swift Testing line is separate from the XCTest result. Build/test storage is isolated under /tmp.

```sh
cd Browser
npm pack --dry-run --json
```

The dry-run file inventory contains README.md, package.json, and src/contract.js only. It excludes the original HTML, artwork, tests, and verification tools. No archive was published or installed. Consumer packaging/notices are a later story, so this is an exclusion check rather than release readiness.

Temporary evidence: /tmp/c64displaykit-canvas-story1-native-build.log, /tmp/c64displaykit-canvas-story1-native-tests.log, /tmp/c64displaykit-canvas-story1-browser-tests.log, /tmp/c64displaykit-canvas-story1-native-config.json, and /tmp/c64displaykit-canvas-story1-package-files.json.

## Remaining Gates

Story 2 must execute the original and extracted renderers in a real Canvas browser and compare actual RGBA; none of those gates is replaced by these Node tests. Story 4 establishes engine/capture coverage. Story 5 supplies the visible example and user-owned interaction checks. There is no new browser UI to test in Story 1. Original-code publication terms and the existing native manual acceptance gates remain separately recorded.

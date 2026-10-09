# Native C64DisplayKit Plan

Agreed October 9, 2026. C64DisplayKit is an independent project, with its own public contract, licensing, verification, and releases. No remote repository or publication is required for these stories. The user handles commits; the agent proposes a message after each completed work item.

## Objective

Establish an independently buildable and testable native Swift package, then verify integration from a consuming application. Preserve established Colodore behavior when incorporating the native implementations. Pepto's JavaScript canvas library is a later objective.

## Story 1: Repository Foundation

Create a valid Swift package manifest with a `C64DisplayKit` library product and an empty source module, the working agreement, README, changelog, GPL-2.0-or-later license, provenance inventory, and this plan.

Acceptance:

- The manifest parses and the empty library compiles independently.
- The license text is the official GPL version 2 text, with the version-2-or-later grant recorded in README and source headers.
- Third-party provenance gaps are documented without copying those materials into the new package.
- Consuming applications are unaffected by the package foundation.
- No Git content is staged, committed, or pushed by the agent.

Evidence belongs in STORY_1_VERIFICATION.md. There are no renderer tests or integration tests in the empty package.

## Story 2: Native Library

Bring the established public contract, Colodore palette/signal/CPU implementation, import analysis/mapping, and indexed PNG encoder into the package. Include the Metal renderer and shaders through package-owned resource handling. Retain the `C64DisplayKit` import and public API; keep AppKit-dependent compatibility helpers available while avoiding a platform rewrite.

Acceptance:

- The package compiles with its public CPU and Metal APIs available to a consumer.
- Metal shader functions are found and a minimal rendering probe executes through the package-owned resources without another checkout. This is a packaging execution check, not manual app UI testing; numerical coverage follows in Story 3.
- Existing code notices and source origins are preserved and documented.
- Consuming applications continue compiling while their dependency switch is pending.

Prepare the package before changing a consumer's source ownership in Story 5. Do not change signal math or calibration defaults as part of packaging.

Story 2 is complete; see [its verification record](STORY_2_VERIFICATION.md) and [the source manifest](NATIVE_SOURCE_MANIFEST.json).

## Story 3: Independent Renderer Verification

Bring the established golden tests and required fixture data into the package after recording their individual provenance. Use package-owned test resources. Add a reproducible reference-data export only where needed for independent comparisons.

Acceptance:

- Tests run without a consuming application's checkout.
- All established renderer, import, PNG, geometry, session, and settings-update tests remain covered. Metal tests execute on the available hardware.
- CPU/Pepto and Metal/CPU comparisons retain the current bounds: CPU/Pepto maximum channel difference <= 4 and mean <= 0.600; Metal signal exact; Metal presentation maximum <= 1 and mean <= 0.020; Metal scanline presentation maximum <= 2 and mean <= 0.020.
- Defaults and Pepto fixture settings remain distinct and explicit. Reference and package verification results are recorded before consumer integration.

The test/reference data inventory must distinguish copyright in artwork from the license of the renderer source. Unresolved redistribution terms are recorded before any published release.

Story 3 is complete; see [its verification record](STORY_3_VERIFICATION.md), [fixture notes](FIXTURES.md), and [fixture manifest](FIXTURE_MANIFEST.json).

## Story 4: Tools And Examples

Add the `c64displaykit` CLI and the Colodore lab as package consumers, together with renderer-owned usage documentation and capture helpers. Application camera systems, document models, and gallery-specific scripts stay outside this project. The Colodore lab may use a small Xcode example project if its macOS resource needs make that the simplest arrangement.

Acceptance:

- The CLI builds and executes non-UI palette, configuration, import/indexed export, and rendered export examples from the package checkout using fixture inputs.
- The native lab compiles and uses package-owned sources/resources without depending on a consumer project.
- The user confirms native lab preview and controls when exercising this story; agent build success alone is not a runtime verdict.
- Public configuration and documentation belong to this package, while preserving established CLI behavior.

Story 4 implementation and automated checks are ready; [its verification record](STORY_4_VERIFICATION.md) lists the native lab interactions awaiting user confirmation.

## Story 5: Consumer Integration

Connect a consuming application through a local Swift package dependency. Link the package product and remove any duplicate library target, source ownership, or obsolete framework embedding from that consumer. Its integration adapter and presentation/playback code remain consumer-owned. Update its dependency/distribution notices to reflect the GPL library dependency.

Acceptance:

- The consumer compiles using the local package in Release with isolated derived data, following its own repository agreement.
- Renderer tests remain green, and the consumer uses package-owned Metal resources rather than a leftover build product.
- The user runs the consumer and checks display/raw-pixel switching, output scale and aspect correction, calibration, both chip revisions, same-sized animation updates, interlaced playback, import/review, indexed PNG export, and rendered PNG/GIF export where supported.
- Duplicate implementation ownership is removed only after the package is the consumer dependency. Fixture/reference material is retained or relocated deliberately.
- Consumer versioning and build-number handling remain unchanged.

Story 5 implementation and automated checks are ready; [its verification record](STORY_5_VERIFICATION.md) keeps consumer runtime acceptance explicit. All native implementation stories are in place; Story 4 and Story 5 manual gates remain open.

A remote/versioned package dependency follows when explicitly requested. Until then, local package development is sufficient.

## Verification Records

For each story, record the date, relevant starting state, concrete changes, exact package commands and results, any limits, and specific user checks still needed. A story with a failed acceptance gate remains incomplete. Do not substitute a compiler success for rendering parity or a user runtime confirmation. Detailed consumer build commands and application-specific checks belong in the consumer's repository.

## Deferred Work

The next work is [the five-story Colodore Canvas port](CANVAS_PORT_PLAN.md), starting with an independently owned source baseline and browser data contract, then original-renderer comparisons, a reusable interface, browser goldens, and a local example. WebGPU and VICE implementation remain deferred. Native manual acceptance remains tracked separately.

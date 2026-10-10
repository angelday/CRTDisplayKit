# Related Phase Mapping Policy

Chosen in native import Story 6, October 10, 2026. This policy is the browser parity contract for related phases as well as the native data contract. Filename order, role naming, user overrides, document layers, and playback clocks are outside the core engine.

## Reconstruction

Equal-size, equally tagged RGBA8 phases supply alternating whole pixel columns. Even columns, including an odd-width final column, come from the specified even owner; odd columns come from the other. Byte values, alpha, dimensions, and tags are preserved. The helper carries partial alpha unchanged, while import preparation rejects partial alpha. An intent with no visible pixels is rejected even if each source phase has visible pixels in discarded columns. Native preparation uses owned decoded bytes directly, with no intermediate PNG.

Alignment compares adjacent RGBA pixels across all rows, counting equal pairs starting at even versus odd columns. The difference between phase biases must reach 0.02 to identify an even owner. Small widths, inconclusive scores, incompatible tags, or differing dimensions return no alignment decision; reconstruction reports incompatible geometry/tags. Raw hidden RGB bytes participate in the low-level equality score, just as in the characterized helper.

## Mapping

The intent's reviewed one-to-one assignments are fixed. The source-color union of both phases is limited to sixteen visible RGB identities. Transparent locations do not add identities. Phase-only identities are the union minus the intent colors, sorted lexicographically by RGB so role/input order does not break ties differently.

On acceptance, reserve the intent's targets. Recognize an exact known palette subset for phase-only colors when all confirmed targets are still available. Otherwise match every phase-only color jointly to the remaining canonical targets using the same CIEDE2000 costs and Hungarian solver as ordinary imports, with remaining targets listed in ascending canonical index order. [Known palettes](KNOWN_PALETTES.md) specifies complete coverage and ambiguity handling. Apply that single mapping to intent and both phases exactly by RGB identity. Phase proposals are not fallback authorities. Editing an intent target can move a phase-only assignment, but cannot change another reviewed intent choice. Shared assignments remain one-to-one across the union; a pair beyond that capacity fails explicitly. No color reduction or nearest-source fallback is performed.

The frozen noncolliding example keeps intent red → blue 6 and phase-only near-white → white 1. The frozen collision example previously inherited intent red → white 1 while near-white independently proposed white 1, giving [1,1]. It now keeps the reviewed white 1 and assigns near-white to light gray 15, giving [1,15]. The old fixture stays unchanged; the new policy is tested separately as an intentional correction. This policy also prevents the same phase-only RGB identity receiving different assignments from separate phase proposals.

## Accepted Outputs

Intent and phases each own validated indices and their binary masks; preview, indexed PNG, and renderer input come from those snapshots. Clear renderer locations use index 0, while preview/export retains the mask and reserved PNG transparency entry. Consumers must use accepted phase outputs for playback instead of remapping the raw phases through an intent-only palette. Native consumers own scheduling; the browser controller now owns scheduling for embedding pages, with c64-display providing its connection and source lifecycle wrapper. Layered document extraction is deferred.

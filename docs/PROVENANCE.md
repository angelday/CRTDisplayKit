# License And Provenance Record

Recorded October 9, 2026 for Story 1. This is a source inventory, not a claim that third-party redistribution permissions have been established.

## Repository License

The user selected GNU GPL version 2 or, at the recipient's option, any later version (`GPL-2.0-or-later`) for C64DisplayKit's own code, anticipating a possible future VICE backend. LICENSE contains the official version 2 text downloaded from https://www.gnu.org/licenses/old-licenses/gpl-2.0.txt. The version-2-or-later grant is explicit in README and SPDX source headers.

Copyright for the foundation is recorded as Copyright (C) 2026 Jozsef Schaffer. Existing source copyright and license notices must be retained when copied; third-party files remain subject to their own terms.

Incoming native implementation materials must retain their original notices. The supplied implementation snapshot is revision `bfa4860bea1d739fed7fdf4ef5b7732c56b331ea`; its accompanying documentation identifies MIT, but no LICENSE, COPYING, or NOTICE file was supplied. Record file-level authorship and terms when incorporating that material. Do not silently relabel third-party material as GPL.

## Planned Material Inventory

The paths below identify supplied implementation and reference materials planned for the native stories. None has been incorporated into this repository in Story 1. Record exact package destinations as materials are added.

| Material | Origin and current role | Treatment when incorporated |
|---|---|---|
| C64DisplayKit/C64DisplayCore/C64DisplayCore.swift | Established indexed image/settings/output contract | Preserve public API and record existing authors/notices in Story 2 |
| C64DisplayKit/C64DisplayRenderer.swift, ColodoreIndexedImage.swift, ColodorePaletteReference.swift | Existing Swift CPU renderer and Colodore-derived model | Record implementation provenance; preserve math, byte boundaries, and notices |
| C64DisplayKit/C64DisplayMetal/ | Existing Metal renderer and shaders | Preserve source notices and package shader resources in Story 2 |
| C64DisplayKit/C64ImportMapping.swift, C64IndexedPNGEncoder.swift | Existing import/mapping and PNG code | Record origin and preserve existing notices in Story 2 |
| Sources/c64displaykit/ | Existing macOS CLI | Record origin and move as a package consumer in Story 4 |
| ColodoreLabTests/ | Existing renderer/import/PNG tests | Record origin and migrate resource handling in Story 3 |
| ColodoreLab/ | Existing native renderer lab | Move as an example in Story 4; retain UI/source notices |
| ColodoreLab/Resources/*strikeforce* | Artwork by Prowler and Pepto-captured stage/presentation references | Record artwork credit, capture origin, and applicable redistribution terms separately from code licensing |
| ColodoreLab/Resources/*deus-ex-machina* | Existing canonical artwork inputs and Pepto captures | Identify artwork author/terms and capture provenance before publication |
| ColodoreLab/Resources/*chroma-stress* | Existing synthetic input and Pepto-rendered captures | Record generator/capture source and exact fixture settings |
| C64DisplayKit/ReferenceFixtures/ImportPNGs/ | Existing imported PNG samples | Record each sample's source, artwork author, and applicable terms |
| C64DisplayKit/ReferenceFixtures/colodore.html | Archived https://www.colodore.com/ page, captured July 24, 2026; authored by Pepto | Preserve exactly if retained as reference; no explicit license was found in the archived file. Establish applicable reuse terms before distributing extracted JavaScript |
| Scripts/pepto-colodore-capture-selected.js, Scripts/colodore-inject-chroma-stress.js | Existing reference capture helpers | Record origin and preserve notices when moving renderer tooling |

Pepto's website renderer is a later extraction. It is not included in the foundation, and the repository's GPL grant does not supply permissions for it. No VICE source is included either.

## Consumer Licensing

Consumers are responsible for their dependency/distribution notices when using this GPL-2.0-or-later library. Preserve the notices of independently licensed source files and document linked distributions deliberately. The GNU project's linking guidance is at https://www.gnu.org/licenses/gpl-faq.en.html#IfLibraryIsGPL.

## Publication Readiness

Before a release, complete the material inventory with the exact copied paths, source revisions, copyright/license notices, fixture credits, and any required permissions. Keep test-only artwork out of library runtime resources. Do not contact authors or publish packages without an explicit user request.

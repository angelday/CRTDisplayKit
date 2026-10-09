# C64DisplayKit

C64DisplayKit is an independent library for rendering canonical Commodore 64 color indices through the Colodore display model.

The intended contract is:

```text
canonical C64 indices + display settings + output mode → rendered image
```

## Current Status

Story 1 establishes a buildable Swift package foundation, the repository working agreement, the native implementation plan, and the license/provenance record. The package currently contains an empty library module; rendering APIs, Metal, CLI tools, examples, and tests arrive in later stories.

The first objective is a native library with independently verified CPU and Metal implementations. Pepto's JavaScript canvas renderer follows the native work. No VICE implementation is included.

## Ownership

| Concern | Owner |
|---|---|
| Canonical indexed images, settings, output geometry, and renderer errors | C64DisplayKit |
| Colodore CPU reference and Metal rendering, including shader resources | C64DisplayKit |
| Non-visual import analysis, palette mapping, and indexed PNG encoding | C64DisplayKit |
| Renderer configuration, CLI, golden tests, and renderer examples | C64DisplayKit |
| Application UI, documents, import review, and playback scheduling | Consuming applications |
| Future browser package and Colodore canvas renderer | C64DisplayKit |

The dependency direction is consuming application → C64DisplayKit. The library builds and tests independently; a consuming application can use a local Swift package dependency during development. The public interface and releases belong to this project.

## Build The Foundation

Requirements: macOS 15 or later and a Swift 6.0-compatible toolchain. The initial manifest uses Swift 5 language mode. Additional platforms are not promised by this foundation.

```sh
swift package --scratch-path /tmp/c64displaykit-agent-build dump-package
swift build --scratch-path /tmp/c64displaykit-agent-build -c release
```

These checks confirm manifest validity and compilation of the empty module. They do not verify rendering or shader loading. Renderer tests arrive in Story 3.

## Repository Layout

```text
Package.swift                       Swift package foundation
Sources/C64DisplayKit/              Empty module; native implementation arrives in Story 2
AGENTS.md                           Repository working agreement
CHANGELOG.md                        Library changes
LICENSE                             Official GNU GPL version 2 text
docs/EXTRACTION_PLAN.md              Five native stories and their acceptance gates
docs/PROVENANCE.md                   Licensing scope and source/fixture inventory
docs/STORY_1_VERIFICATION.md         Recorded foundation checks
```

## License

C64DisplayKit's own code is licensed under the GNU General Public License, version 2 or, at your option, any later version (`GPL-2.0-or-later`). Copyright (C) 2026 Jozsef Schaffer.

This program is distributed in the hope that it will be useful, but WITHOUT ANY WARRANTY; without even the implied warranty of MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See [LICENSE](LICENSE) for the full terms.

Third-party code and artwork retain their own terms. The repository license does not grant permissions for Pepto's JavaScript or captured artwork. See [the provenance record](docs/PROVENANCE.md) before copying or distributing those materials.

## Project Documents

- [Native implementation plan](docs/EXTRACTION_PLAN.md)
- [Provenance and licensing](docs/PROVENANCE.md)
- [Story 1 verification](docs/STORY_1_VERIFICATION.md)

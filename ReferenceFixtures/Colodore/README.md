# Archived Colodore Reference

colodore.html is Pepto's supplied archived https://www.colodore.com/ page, captured July 24, 2026. It is preserved byte-for-byte, including its existing archive header, spelling, comments, and markup. No external gallery or page dependency is included.

The file is test/reference material, not a native runtime resource or browser package file. No explicit license grant was found in the supplied HTML; the project GPL grant does not relabel it. [Provenance](../../docs/PROVENANCE.md#original-colodore-material) and [the source manifest](../../docs/COLODORE_SOURCE_MANIFEST.json) record its role, source spans, and hash.

Verification/Browser/original-oracle.js runs the unchanged inline renderer in an isolated realm, supplies its Canvas elements/ready shim, and bypasses page startup. The page is not standalone because relative jQuery/slider/Bootstrap/FileSaver/images.js files are absent. Do not edit the fixture to make it behave like the new library. [Testing](../../docs/TESTING.md#canvas-source-and-historical-checks) documents the oracle gates.

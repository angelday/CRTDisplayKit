# Browser Source Notices

The public entry/lifecycle wrapper (src/index.js and src/renderer.js), contract, decoded-RGBA import/mapping/phase core and metadata reader, PNG preparation/encoding adapters, one-shot image-to-Canvas convenience orchestration, managed controller/laced playback, optional web component/attribute/source lifecycle, verification harness, and integration code authored for C64DisplayKit are GPL-2.0-or-later, Copyright (C) 2026 Jozsef Schaffer. The repository's LICENSE contains the GNU GPL version 2 text; recipients may use a later version under the project grant.

Browser/src/internal/colodore-canvas-core.js adapts the VIC-II rendering functions from Pepto's https://www.colodore.com/ page, using the pinned July 24, 2026 HTML. No source-code license was found in the supplied HTML. The GPL grant for project-owned code does not grant rights to the original material, and original-code distribution terms remain unresolved.

The package remains private for local development; original-code distribution terms are not cleared and no registry publication is claimed. Third-party reference HTML and artwork are excluded from browser runtime files.

The generated known-palette catalog additionally includes numerical RGB tables from the pinned VICE 3.10 C64 palette files under VICE's GPL-2.0-or-later release grant. [VICE-NOTICE.md](VICE-NOTICE.md) retains the release grant, original palette files, headers, and credits. This adds exact table recognition, including aliases and explicit repeated-color ambiguity; it includes no VICE renderer or calibration fitter.

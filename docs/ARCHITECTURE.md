# Architecture

## Public Layers And Ownership

Native consumers use C64ImageImportPreparation and accepted image results, then the CPU or Metal renderer. Browser consumers can choose decoded-RGBA import/mapping, PNG adapters, indexed rendering, one-shot renderColodore, the createColodoreDisplay controller, or the optional c64-display component. The underlying renderer always consumes canonical C64 indices rather than inferring colors from RGB.

Core preparation/rendering has no UI, network loading, or scheduling. Native applications own review, file selection, document composition, cameras, and frame loops. Browser PNG adapters own decoder scratch/URLs; the one-shot API commits a complete frame; the controller retains accepted indices and owns source replacement/playback. The component adds URL loading, declarative parameters, readiness/events, and connection cleanup. Pages still own controls and downloads.

## Display Pipeline

```text
canonical indices → VIC-II luma/chroma palette → byte-buffered signal planes
→ chroma resampling and delay → gamma/RGB reconstruction
→ presentation scaling and separately scaled scanline mask
```

Preserve these numerical boundaries when modifying the model:

- Luma is quantized into byte storage before RGB reconstruction. The scanline mask uses separate raw palette luma.
- Chroma filtering/delay retains sampling order, edge behavior, and compositing/rounding. Canvas uses real drawImage resampling and self-copy blending; a pure arithmetic replacement is not proof of equivalence.
- Gamma/clamp order and internal source constants stay model-specific. Public defaults and the explicit Pepto reference profile are different: defaults disable Hanover bars and use full-chroma delay; references enable Hanover bars and U-only 1084 delay.
- Aspect-correct output at scale s is round(width * s * 15 / 16) by (height - 1) * s + 1. The standard 2x/3x Canvas presentation retains its vertical crop/stretch, rather than simply enlarging a final pixel buffer.

The browser core adapts Pepto's VIC-II functions from the pinned HTML. It excludes page globals, gallery input, jQuery/slider/download/bootstrap wiring, and other-chip branches. Variable geometry is a project extension; odd-width chroma uses max(1, floor(width / 2)). The original function spans and transformations are recorded in [the source manifest](COLODORE_SOURCE_MANIFEST.json).

## Canvas Allocation And Readback

Public rendering requests drawing-oriented contexts with willReadFrequently=false. Real WebKit comparisons showed that readback-oriented allocation changes interpolation. Original and port comparisons must use the same context hint and readback history; repeated reads can change a browser's backing path. Capture the chosen stage once per render and return owned cached snapshots, so caller readback does not alter internal history.

The controller uses fresh renderer cores when generating changed settings/output, then caches one still frame or two phase frames for stable playback. Reusing a core across long parameter sequences produced a one-level Chromium difference. Scratch reuse is an optimization requiring the same pixel/lifecycle checks, not an assumed equivalent refactor. The stable output canvas remains caller-owned and survives disposal with its last pixels.

The original oracle verifies the archived hash, evaluates its unchanged inline script in an isolated realm, supplies canvases and a minimal ready/selector shim, and bypasses page startup. It does not fetch the original page dependencies. Even-width geometry experiments supply alternate globals without changing archived function bodies. The port and oracle must retain independent rendering paths.

## Preparation, Recognition, And Acceptance

PNG metadata records declarations; it is not proof of valid decoded pixels. Preparation owns decoded RGBA, validates geometry/alpha/color capacity, orders source colors, and proposes one-to-one canonical assignments. Indexed ordering uses declared PLTE association under squared RGB distance 48; truecolor uses encounter order. Exact canonical RGB retains its indices, verified palettes supply known identities, and unknown/ambiguous palettes use CIEDE2000/Hungarian assignment. No quantization, fitting, or black matte is performed to make input valid.

Only sixteen visible colors and binary alpha are supported. Clear pixels are excluded from color counts, partial alpha and an empty visible image fail, and invalid limits/counts/dimensions fail explicitly. Native compatibility decoding is NSImage → TIFF → Core Image → DeviceRGB; the browser uses its own PNG decoder and sRGB Canvas. Equivalent raw data must match through the core, but actual decoder color management can differ.

Accepted results own explicit mappings, indices, and binary masks. Canonical previews and indexed PNGs use the same accepted data. Renderer storage uses index 0 for clear locations; PNG export alone may reserve entry 16 for transparency. Recognition describes the validated source match and remains separate from custom accepted assignments or a consumer's Reviewed UI state. Retained preparations allow review without decoding again. [API guides](../README.md#documentation) describe current-mapping seeding and ownership.

## Related Phases

Two equally tagged, equal-size rasters supply alternating complete pixel columns. The explicit even-column owner also supplies an odd-width final column. Alignment uses adjacent RGBA equality; a phase-bias difference of at least 0.02 identifies the even owner, otherwise the caller keeps its order. PNG interlace metadata is unrelated to temporal C64 phases. An empty reconstructed intent fails even if discarded source columns contain visible pixels.

The general native prepare and browser prepareRelatedPhases APIs allow different phase color sets up to sixteen combined visible identities. Reviewed intent assignments are fixed; phase-only identities use distinct remaining targets, recognized where possible and otherwise jointly matched in stable RGB/canonical-target order. Both phases use the shared result, never independent fallback proposals.

Native prepareMatchingPalettes and browser prepareMatchingRelatedPhases additionally require exactly equal visible decoded RGB sets. They reject missing colors and even one-level changes, including different subsets of the same known palette; order, occurrence counts, and clear pixels are irrelevant. A proposal from the complete shared palette seeds intent and phase-only targets. Intent edits remain authoritative; displaced phase-only targets use remaining distinct slots. The general APIs keep their union policy; strict matching is an explicit choice.

Native consumers own filename roles, overrides, document assembly, and timing. The browser controller/component owns laced presentation: Pixels shows intent, Display alternates accepted phases, and disposal/disconnection stops callbacks. [The browser guide](../Browser/README.md#managed-colodore-display) defines timing, missed slots, pause/resume, and failure behavior.

## Resources And Distribution

The native package owns its shader source bundle; initialization compiles it once and renderer/session reuse avoids repeated pipeline work. Xcode copies C64DisplayKit_C64DisplayKit.bundle into the consuming app. Test artwork is test-target material, with separate optional native-lab copies; the library and CLI do not require it at runtime.

The browser runtime package includes only its intended source, README, license, and notice files. Catalog tables are generated source; runtime recognition does not read repository JSON or fetch data. Original HTML, fixtures, examples, browser binaries, and verification tools are excluded from that archive. [Provenance](PROVENANCE.md) records original-code and artwork rights separately.

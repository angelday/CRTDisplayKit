# Colodore VIC-II Canvas Source Audit

Date: October 9, 2026. Baseline: [the archived Colodore HTML](../ReferenceFixtures/Colodore/colodore.html), captured July 24, 2026, with its existing archive header retained. [The source manifest](COLODORE_SOURCE_MANIFEST.json) pins the 58,001-byte file by SHA-256 and records function locations, Canvas IDs, dependencies, and settings. Pepto's [original site](https://www.colodore.com/) identifies the project and author; the live page is context rather than the port's mutable input.

## Rendering Boundary

renderPalette builds floating-point YUV and RGB palettes and the odd/even Hanover variants. renderImage takes hexadecimal color-index rows from currentImageData and metadata from images[currentChip][currentImage]. It writes luma/U/V ImageData, lets Canvas drawImage perform chroma reduction/restoration and delay-line compositing, reconstructs RGB, then performs presentation scaling and applies a separately scaled scanline mask. The renderer is already present; the work is to give it explicit input/settings/owned state instead of page globals.

| Stage | Original functions/state | Extraction treatment |
|---|---|---|
| Settings and constants | brightness, contrast, saturation, gamma, phase, odd, scanshade, sub, contrastBoost | Explicit validated public settings; retain original internal constants |
| VIC-II palettes | renderPalette, luma, angle, yuv2r/g/b, gamma_pepto | Extract the VIC-II branch and Hanover variants; separate palette computation from drawing UI swatches |
| Indexed input | images, currentImageData, decodeImage | Accept canonical Uint8Array display input; reference harness can generate rows directly |
| Luma/chroma byte buffers | renderImage, display_luma/chroma_u/chroma_v | Preserve Uint8ClampedArray assignment boundaries; do not use unquantized luma for RGB reconstruction |
| Chroma filtering and delay | nativeDrawImage, scaled U/V buffers, globalAlpha 0.5 | Retain real Canvas resampling and self-copy compositing, including edges and rounding |
| RGB output | display_rgb and gamma_pepto | Expose the 320x200 stage; retain epsilon and clamp/gamma order |
| Presentation | display canvas, currentSize, canvasSize | Explicit 2x/3x output rather than viewport-derived selection; preserve vertical crop/stretch |
| Scanlines | display_luma_inverted, display_luma_inverted_scaled | Generate from raw palette luma, scale separately, clear cadence rows, composite at 1/3 alpha |
| Page lifecycle | toggleChip, sliders, menu builders, document.ready, resize | Exclude from runtime library; no implicit initialization or rendering |
| Palette export | generatePNG, generateACT, FileSaver | Exclude from initial renderer; consumers own file-export UI |
| Other chips | VIC and TED branches | Exclude from initial port |

The ten original canvases are display, palette, display_luma, display_luma_inverted, display_luma_inverted_scaled, display_chroma_u, display_chroma_u_scaled, display_chroma_v, display_chroma_v_scaled, and display_rgb. Palette is page UI; the library needs its palette data but not that swatch canvas.

## Defaults And Configuration

Both profiles use brightness 50, contrast 100, saturation 50, scanlines on, subsampling on, delay on, and normal VIC-II luma. The source page enables Hanover bars and U-only 1084 delay. Native DisplayKit defaults disable Hanover bars and use full-chroma delay. The browser uses native public defaults and offers COLODORE_REFERENCE_SETTINGS explicitly for comparisons; it does not change native defaults to match the page.

Internal source constants are gamma source 2.8, gamma target 2.2, phase 0 degrees, Hanover phase 22.5 degrees, scanline alpha 1/3, scanline brightness offset 64, contrast boost 1/5, and V inversion off. Expert sliders are excluded from the initial public interface. The existing version-1 JSON field names, ranges, and enum values remain the shared configuration boundary; output selection is a separate argument.

## Input And Geometry

The page's fixed display buffers are 320x200. Some gallery sources use 160x200 logical cells and renderImage expands them horizontally. The initial library contract takes already-expanded 320x200 indices, matching the existing native golden inputs. Index 16 is not a renderer transparency channel: the initial Canvas renderer is opaque, like the CRT renderer.

The original final canvas is 600x399 or 900x598. At 2x it draws the RGB image at y=-0.5 with height 400; at 3x it draws at y=-1 with height 600. Aspect-correct horizontal scaling and the separate scanline-mask scale must survive the port. Merely enlarging the final RGBA buffer with a new generic scaler would change this rendering path.

Canvas performs quantization, interpolation, premultiplied-alpha conversion, and source-over compositing at multiple stages. A pure arithmetic translation is not evidence of Canvas parity. Compare the port with original functions in the same real browser before relying on cross-engine or historical PNG comparisons. Repeated rendering also matters because the original page owns reusable canvas contexts and changes their sizes and alpha state.

## Dependencies And Original Oracle

The HTML references jQuery 1.12.4, rangeslider, FileSaver, Bootstrap, and images.js. Their roles are selector/UI wiring, sliders, download interaction, layout/navigation, and gallery input. They are not imported into the browser library. No remote dependencies are needed by the contract. The pinned HTML alone is an incomplete standalone page because these relative resources are absent.

Story 2's oracle loads the original inline script in a test-only isolated browser realm with the listed canvas elements and a minimal selector/ready shim. It bypasses page startup, injects explicit image rows/settings, and calls original renderPalette/renderImage. The original HTML script is evaluated byte-for-byte after its hash is checked; its renderer functions are not patched. Keep renderer math and Canvas commands original. The extracted implementation must use its own code path and instance state, so comparison does not become a renderer comparing itself to its own output.

## Ownership And Limits

The source file is reference material, excluded from Swift resources and browser package files. Its original spelling and comments stay unchanged. The manifest records no explicit source license rather than assigning GPL to Pepto's source. Newly authored contract/wrapper/test code has GPL-2.0-or-later headers. Story 2 now executes the original and internal extraction in real Canvas and compares RGBA, with results recorded separately in [its verification record](CANVAS_STORY_2_VERIFICATION.md). The Node source-audit and contract tests remain data/syntax checks. WebGPU remains deferred.

## Canvas Readback History

The internal extraction retains the original topology: a signal-rgb request reads the RGB-stage canvas while presentation still executes; other outputs read the display canvas. This matters because repeated getImageData calls can change a browser's backing path. Chromium's [Canvas implementation](https://chromium.googlesource.com/chromium/src.git/+/aadee1517489f916def10f82b6c14df500b2d91c/third_party/blink/renderer/modules/canvas/canvas2d/base_rendering_context_2d.cc) contains readback-triggered acceleration fallback when willReadFrequently is unspecified. Default comparisons therefore use fresh original/port instances with matching readback histories after the independent historical-capture baseline. Explicit CPU/drawing hints are additional diagnostics, applied to both implementations before any context is created. They do not alter renderer math or the original script.

## Public Wrapper Allocation And Readback

Story 3 initially selected willReadFrequently=true. Story 4 corrected the public wrapper to willReadFrequently=false after real WebKit comparisons showed that readback-oriented allocation changed interpolation. It captures the selected source stage once per render. It copies those exact ImageData bytes into one stable output canvas and caches the generated frame for owned readback snapshots. User readback calls and output-canvas reads therefore do not increment internal Canvas readback counts. The public drawing-oriented allocation preserves source interpolation; the internal core's default context path remains available only in verification. The public oracle applies the identical allocation hint before evaluating the unchanged original script. WebKit's default/drawing modes reproduce the existing PNG captures exactly; its readback mode does not. Chromium still has four historical pairs at maximum difference 5 against limit 4, despite exact same-mode source parity. The new checker reports and fails that strict historical gate; no limit or PNG is widened/replaced.

## Original-Size Follow-Up

The initial extraction above describes the original fixed 320x200 contract. The later [original-size change](ORIGINAL_SIZE_CANVAS_VERIFICATION.md) parameterizes scratch/output dimensions without changing the archived HTML. The source manifest retains original source spans and records the derived-file hash and odd-width chroma policy. The original oracle can supply alternate page geometry globals for even-width experiments; archived function bodies are unchanged.

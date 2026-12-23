# C++ And Vulkan

The C++ code is CRTDisplayKit's renderer for Windows and Linux: a portable C++20 core, held to the same test vectors as the Swift and JavaScript renderers, with Vulkan for the GPU. It holds both renderers on the CPU and in Vulkan compute shaders, PNG decoding, C64 import, the command-line tool, and a viewer.

- The VICE renderer matches the Swift renderer byte for byte, on the CPU and in Vulkan.
- CRT-Geom Deluxe follows the Swift CPU renderer's arithmetic step for step. Where the platform's `powf`, `expf`, `sinf`, `cosf`, and `acosf` round as Apple's do, its CPU output is the same bytes; elsewhere it stays within [the CRT-Geom Deluxe tolerance](../docs/TESTING.md#crt-geom-deluxe-in-the-browser). In Vulkan it stays within the same tolerance, since GPUs round sines, powers, exponentials, square roots, and divisions their own way.
- C64 import gives the Swift import's results for the same RGBA bytes and PNG metadata: source colors, palette order and recognition, proposals, edits, acceptance, indexed PNGs, and related phases. `decodePNGPicture` reads a PNG as C64 art when import finds C64 colors, as the Swift package's `CRTPicture(data:)` does.

| Path | Contents |
|---|---|
| `Include/crtdisplaykit/` | The public API: pictures, renderers, settings, PNG decoding, C64 import, and the Vulkan renderer |
| `Sources/Core/` | Pictures, `CRTRenderer`, PNG decoding, and the thread pool the renderers share |
| `Sources/VICE/` | The VICE renderer: color model, tables, double-size frame, presentation, and the JSON configuration |
| `Sources/CRTGeomDeluxe/` | The CRT-Geom Deluxe renderer and its settings |
| `Sources/C64/` | C64 import, the PNG metadata reader, the indexed PNG encoder, and the known-palette catalog that `Scripts/generate-known-palettes.mjs` writes |
| `Sources/Vulkan/` | The Vulkan context, both renderers' passes, `CRTVulkanRenderer`, and `ShaderCode.hpp`, the shaders compiled to SPIR-V |
| `Shaders/` | GLSL compute shaders: VICE's port the Metal kernels in `Sources/CRTDisplayKit/Resources/VICEShaders.metal`, and CRT-Geom Deluxe's the CPU renderer's passes |
| `CLI/` | `crtdisplaykit`, the command-line tool, and on Windows `crtdisplaykit-jobs`, which runs it from job files without a window |
| `Examples/Viewer/` | `crtdisplaykit-viewer`, which shows a picture through either renderer on the GPU or the CPU |
| `Tests/` | The renderer, Vulkan, import, and job runner tests, with JSON, base64, and SHA-256 support |
| `Scripts/` | Shader compilation and the build-and-test scripts |
| `ThirdParty/` | The Vulkan headers, volk, lodepng, and GLFW |

## Adding It To A Project

```cmake
include(FetchContent)
FetchContent_Declare(CRTDisplayKit
    GIT_REPOSITORY https://github.com/angelday/CRTDisplayKit.git
    GIT_TAG 0.4.0
    SOURCE_SUBDIR Cpp)
FetchContent_MakeAvailable(CRTDisplayKit)

target_link_libraries(myapp PRIVATE crtdisplaykit::crtdisplaykit)
```

With a copy of the repository in your project, `add_subdirectory(CRTDisplayKit/Cpp)` does the same. Either way your project gets two libraries:

| Target | Contents |
|---|---|
| `crtdisplaykit::crtdisplaykit` | Both renderers on the CPU, PNG decoding, and C64 import |
| `crtdisplaykit::vulkan` | The same, and both renderers in Vulkan |

The targets that link them compile as C++20 or later. With MSVC, the libraries use the runtime your project chose. The command-line tool, the tests, and the viewer build by default only when `Cpp/` is the project being built; these options turn each on or off:

| Option | Builds |
|---|---|
| `CRTDISPLAYKIT_CLI` | `crtdisplaykit`, and `crtdisplaykit-jobs` on Windows |
| `CRTDISPLAYKIT_TESTS` | The tests |
| `CRTDISPLAYKIT_VIEWER` | `crtdisplaykit-viewer` |

## The API

The API mirrors the Swift package's names:

```cpp
#include <crtdisplaykit/CRTDisplayKit.hpp>
#include <crtdisplaykit/Vulkan.hpp>  // only for the Vulkan renderer

using namespace crtdisplaykit;

CRTPicture picture = decodePNGPicture(pngBytes, CRTPicture::Kind::rgb, CRTPixelAspect::snes());
CRTRenderer renderer = CRTRenderer::crtGeomDeluxe();
CRTImageSize size = renderer.renderedSize(CRTDisplayOutput::presentation3x(), picture, deviceScale);
CRTRenderedImage output = renderer.render(picture, CRTDisplayOutput::presentation3x(), deviceScale);

// The same render on a Vulkan device: link crtdisplaykit::vulkan.
vulkan::Context context(vulkan::Context::optionsFromEnvironment());
CRTVulkanRenderer gpu(context);
CRTRenderedImage gpuOutput = gpu.render(picture, renderer, CRTDisplayOutput::presentation3x(), deviceScale);

// C64 art through VICE, and a picture whose colors decide what it is and which renderer draws it.
CRTPicture art = decodePNGPicture(c64Bytes, CRTPicture::Kind::c64);
CRTRenderedImage screen = CRTRenderer::vice().render(art);
CRTPicture either = decodePNGPicture(otherBytes);
CRTRenderedImage shown = either.defaultRenderer().render(either);

// C64 import with review: the proposal, an edit, and the accepted index plane and indexed PNG.
C64PreparedImageImport prepared = C64ImageImportPreparation::prepare(pngBytes);
C64PaletteMappingState state = prepared.makeMappingState();
state.assign(prepared.sourceColors[0], 1);
C64AcceptedImageImport accepted = prepared.accept(state);
std::vector<std::uint8_t> indexedPNG = accepted.indexedPNGData();
```

Errors are exceptions: `CRTRendererError`, `CRTImageError`, `C64ImportError`, and `C64PNGMetadataError`, each with the Swift error's case as its `kind()`, and `vulkan::VulkanError` for a failed Vulkan call or no usable device. `CRTVulkanRenderer::record` writes a render into a caller's command buffer and storage buffer, so that an app can keep the output on the GPU, as the viewer does.

## Building And Testing

Building needs CMake 3.25 or later and a C++20 compiler; the Vulkan tests and the viewer need a Vulkan 1.1 driver. No Vulkan SDK is needed: the Vulkan headers are vendored, and volk loads the Vulkan loader that comes with the graphics driver or the system at run time.

```sh
sh Cpp/Scripts/check.sh /tmp/crtdisplaykit-cpp-build
```

```bat
powershell -ExecutionPolicy Bypass -File Cpp\Scripts\check.ps1
```

`check.sh` builds and tests on Linux, first checking the compiled shaders when `glslangValidator` is installed. `check.ps1` builds and tests on Windows with MSVC and Ninja from Visual Studio 2022, which needs the C++ x64 tools and the C++ CMake tools; its build directory defaults to `%TEMP%\crtdisplaykit-cpp-build`. These builds link the C++ runtime statically, so the programs need no Visual C++ Redistributable. Windows Smart App Control can block an unsigned test build when it cannot establish the build's reputation; the test then reports that its process did not start.

On Linux the viewer uses X11, which Wayland desktops and WSLg provide through XWayland. It needs the X11 development headers, on Ubuntu `libx11-dev libxrandr-dev libxinerama-dev libxcursor-dev libxi-dev libxext-dev`; without them CMake skips the viewer and says which headers are missing. `-DCRTDISPLAYKIT_VIEWER=OFF` skips it on every system.

`ctest` runs up to six tests. `renderers`, `c64-import`, and `cli` need no GPU, `job-runner` runs on Windows only, and `vulkan-renderers` and `vice-vulkan-stages` fail without a Vulkan device. `cli` runs `Verification/CLI/verify_cli.py` against the C++ tool and needs Python 3; without it CMake skips the test and says so.

From a Mac, `remote-check.sh` copies `Cpp/`, the vectors, pictures, and scripts its tests read, and the example pictures to a Windows machine over SSH and runs both checks there, in WSL and then on Windows:

```sh
Cpp/Scripts/remote-check.sh [--windows | --wsl] [--compile-shaders] <ssh host>
```

The machine needs Windows OpenSSH with PowerShell as its shell, and for the WSL run a distribution with CMake, a C++ compiler, Python 3, and a Vulkan driver such as Mesa's lavapipe. Without Python 3 on Windows, the Windows run skips the `cli` test. When the Windows check passes, the script copies the viewer and the example pictures to a directory every account can read, so that someone signed in at the machine's desktop can open them. `CRTDISPLAYKIT_REMOTE_DIRECTORY` sets the Windows directory to copy to, `C:/src/CRTDisplayKit` by default, `CRTDISPLAYKIT_REMOTE_VIEWER_DIRECTORY` the viewer's, `C:/src/crtdisplaykit-viewer` by default, and `CRTDISPLAYKIT_WSL_DISTRIBUTION` the WSL distribution.

The code also builds and runs on macOS, which is not a target, with CMake and MoltenVK. volk looks for `libMoltenVK.dylib` when there is no Vulkan loader, so with Homebrew's MoltenVK run the Vulkan tests with `DYLD_FALLBACK_LIBRARY_PATH=/opt/homebrew/lib`.

The tests and the viewer read these variables:

| Variable | Effect |
|---|---|
| `CRTDISPLAYKIT_VULKAN_DEVICE` | Picks the first device whose name contains the text; otherwise a discrete GPU is preferred, then an integrated one, then any other |
| `CRTDISPLAYKIT_VULKAN_VALIDATION=1` | Turns on `VK_LAYER_KHRONOS_validation` when it is installed; any validation error fails the Vulkan tests, and the viewer exits with status 1 |
| `CRTDISPLAYKIT_DUMP_DIRECTORY` | Receives the RGBA bytes of each test output that does not match |

## Command-Line Tool

`crtdisplaykit` is the Swift package's command-line tool built on the C++ core. It takes the same commands and options and writes the same files and report lines, with the same defaults, output names, and exit statuses: 64 for a usage error and 1 for a failure. [The Swift guide](../USAGE.md#command-line-tool) describes them. It renders on the CPU. Its usage text and `config` output are the Swift tool's byte for byte, and its renders and palettes are the C++ renderers' outputs, which the [Exactness](#exactness) section compares with Swift's. Two differences remain:

- When C64 import refuses a picture, the error names the reason in words, as in `error: 218 colors, more than sixteen`, where the Swift tool prints the error's case, `error: tooManyColors(count: 218, maximum: 16)`.
- An indexed PNG has the Swift tool's pixels, palette, and transparency, but lodepng compresses it rather than ImageIO, so the file's size and its `bytes:` line differ. A PAM output is the Swift tool's byte for byte.

Arguments and paths are UTF-8. On Windows the tool reads its arguments as UTF-16, and it writes UTF-16 to a console and UTF-8 to a file or pipe, so paths outside the ANSI code page keep their letters. `-DCRTDISPLAYKIT_STATIC_CLI=ON` links the tool statically on Linux, as one file that loads no shared libraries.

### Windows Job Runner

`crtdisplaykit-jobs.exe` runs the tool for a program that cannot start a console program without a window: one that can open a program only through the Windows shell, which passes it no arguments, or whose way of running a command opens a console window. The job runner is a Windows GUI program that opens no window; it reads its empty message queue as it starts, so the pointer the shell shows while a program starts does not linger. It takes each job from its job folder, runs the tool's command, and answers in the same folder, until no job is left. The folder is the one its first argument names, or `crtdisplaykit-jobs` in the user's temporary folder. A caller:

1. Writes `<id>.tmp` in the folder as UTF-8 lines: `arg=<argument>` for each argument in order, then `end`. It then renames the file to `<id>.job`, so that a runner never reads part of a job.
2. Starts `crtdisplaykit-jobs.exe`.
3. Waits for `<id>.done`, reads it, and deletes it. Its lines are `exit=<status>`, then `out=<line>` for each line of standard output and `err=<line>` for each line of standard error, then `end`.

An id must be unique in the folder, and an argument cannot hold a line break. Give absolute input and output paths, since the runner's working directory is whatever started it. A job without `end`, or with any other line, is answered with status 64.

A job whose first line is `start=<program>` starts that program with the job's arguments instead of running the tool, for a caller that must open another program with arguments, such as an emulator for a file it wrote. The program's path must be absolute. It starts in its own folder, without a console window, and the job is answered as soon as it has started: status 0, or status 1 with the reason.

Several callers and runners may share the folder, and each job is answered once. A runner claims a job by creating `<id>.lock`, which only one runner can create. It moves the job to `<id>.run`, writes its answer to `<id>.partial` and renames that to `<id>.done`, then deletes the run file and the lock. A caller should stop waiting after a time limit, since a runner that cannot write its answer leaves none.

## The Viewer

```sh
crtdisplaykit-viewer [picture.png]
```

The viewer renders a picture on the GPU, or on the CPU, and shows it one output pixel per device pixel. C64 art, as `decodePNGPicture` reads it, opens in VICE and anything else in CRT-Geom Deluxe; without a picture it shows C64 color bars. The window takes the output's size, at the display's scale rounded to a whole number of device pixels per point, and renders again when it moves to a display with another scale. The title reports the renderer, output, size, device scale, where it rendered, and the render's time, and the viewer prints the same line.

| Key | Effect |
|---|---|
| G | Switches between the GPU and the CPU |
| R | Switches between VICE and CRT-Geom Deluxe |
| 2, 3 | Presentation at 2x or 3x |
| S | Square pixels on or off |
| A | Next pixel aspect preset, for a picture in its own colors |
| Esc | Closes the window |

Dropping a PNG on the window opens it. The window is not resizable; an output larger than the window system allows is shown centered and cut. Transparent pixels, which VICE leaves where its window is wider than its picture, show the viewer's dark gray background; on the GPU, VICE fills them with that gray itself. The GPU's output stays on the device: the viewer copies it, or the CPU's, into an image and blits that into the swapchain's images, so it needs a Vulkan device that can present to the window with a compute queue, and swapchain images that accept transfers.

## Exactness

The C++ renderers reproduce the Swift CPU renderers' arithmetic:

- The host code compiles with contraction off: `-ffp-contract=off`, or `/fp:precise` with MSVC, which no longer contracts by default since Visual Studio 2022. Every expression keeps the Swift renderer's order of operations, and SIMD sums add their lanes in order, as Swift's `sum()` does.
- `float` math calls the `float` overloads: `std::pow(float, float)`, not an integer exponent, which C++ promotes to `double`.
- Swift's `Float.pi` is rounded toward zero, `0x1.921fb4p+1`, not the nearest `float` that `std::numbers::pi_v<float>` gives.
- `Float.maximum` and `Float.minimum` prefer a number to not a number, and Swift's generic `max` and `min` return their second argument on ties; the ports write these out rather than calling `std::max`, `std::fmax`, or their relatives.
- Rounding half away from zero is `std::round`; half to even is `std::nearbyint` in the default rounding mode.
- VICE's tables use `double` `cos`, `sin`, and `pow` and truncate the results, so a platform's libm would have to be off by enough to cross an integer to change them; the stage vectors pin the color model and the tables to catch that.

The shaders reproduce the CPU renderer's arithmetic exactly:

- Every float result the CPU rounds is declared `precise`, which forbids the compiler to fuse a multiplication and an addition into one rounding.
- Rounding to a byte is written out as round half away from zero; GLSL's `round()` may round a half either way.
- The presentation reads `Float(i) / 255` for each byte from a buffer the host fills, since Vulkan lets a shader's division be off by more than a rounding.
- 32-bit integer arithmetic wraps through `uint`, and channel values are wrapped to 16 bits with `bitfieldExtract`; GLSL's `>>` on a signed value is arithmetic.
- C64 indices and the tables' curves are packed four bytes to a word, so no 8- or 16-bit storage extension is needed.

CRT-Geom Deluxe's shaders follow the CPU renderer's passes, with the same `precise` declarations and packed bytes. Where Vulkan allows a shader's result to be off by more than a rounding, the host computes the values instead: the unit values, the phosphor and light tables, and the tube coordinates of each output column and row. What remains on the GPU, the sines, cosines, powers, exponentials, square roots, and divisions of the tube, the beam, and the Lanczos filter, keeps the output within the CRT-Geom Deluxe tolerance rather than equal.

## Shaders

After changing `Shaders/`, regenerate `Sources/Vulkan/ShaderCode.hpp` with `sh Cpp/Scripts/compile-shaders.sh`, which needs `glslangValidator`, or with `remote-check.sh --compile-shaders`, which compiles in WSL and copies the header back. Commit the header with the shaders, so that builds need no shader compiler. The header records the glslang version that wrote it; another version can write different SPIR-V, so `--check` names both versions when it fails.

## C64 Import

`C64ImageImportPreparation::prepare` takes a PNG's bytes, or decoded RGBA with a PNG's metadata, and returns a `C64PreparedImageImport`: the visible colors in the order the pixels first show them, or in an indexed PNG's palette order, how they were recognized, canonical, a known palette's, or inferred, and the proposed index of each. `makeMappingState()` gives editable assignments, and `accept` the index plane, the transparency mask, the canonical preview, and the indexed PNG. `C64RelatedPhasePreparation` prepares two phases of one picture with the intent they reconstruct and accepts them with one shared mapping. `C64ImageImportAnalyzer` holds the canonical color names, the C64-color tolerance, and the proposal; `C64IndexedPNGEncoder` writes indexed PNGs whose palette entries are the C64 indices. [The Swift guide](../USAGE.md) describes the same workflow.

The import test holds the C++ import to `Tests/CRTDisplayKitTests/Resources/C64Import/import-vectors.json`, which the Swift package writes, and to the confirmed mappings of the real pictures in `PaletteMappings/cases.json`. C++ decodes a PNG's stored values, while the Swift package's macOS decoder applies color management and orientation and moves an indexed PNG's palette colors a little; [Testing](../docs/TESTING.md#c-and-vulkan) describes how the test compares those files.

## Third-Party Code

| Code | Version | License |
|---|---|---|
| [Vulkan-Headers](https://github.com/KhronosGroup/Vulkan-Headers): the C headers in `include/vulkan` and `include/vk_video` | `vulkan-sdk-1.4.363.0` (`6802bb4`) | Apache-2.0 or MIT, used under MIT; `ThirdParty/Vulkan-Headers/LICENSE.md` and `LICENSES/` |
| [volk](https://github.com/zeux/volk): `volk.h` and `volk.c` | `vulkan-sdk-1.4.363.0` (`54fc0d7`) | MIT; `ThirdParty/volk/LICENSE.md` |
| [lodepng](https://github.com/lvandeve/lodepng): `lodepng.h` and `lodepng.cpp` | `20261207` (`95678a9`) | zlib; `ThirdParty/lodepng/LICENSE` |
| [GLFW](https://www.glfw.org/): `CMakeLists.txt`, `CMake/`, `include/`, and `src/`, for the viewer | `3.4` (`7b6aead`) | zlib; `ThirdParty/glfw/LICENSE.md` |

All are copied unchanged. Update the Vulkan headers and volk together from tags of the same Vulkan SDK version, since volk is generated from that version's headers. GLFW builds without its examples, tests, documentation, install rules, and Wayland support.

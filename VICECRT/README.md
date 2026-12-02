# VICE Renderer Proof Of Concept

A SwiftUI macOS app that shows C64DisplayKit's [VICE renderer](../USAGE.md#vice-renderer) with VICE's CRT settings, for comparing it with VICE side by side. It builds against the root package's `C64DisplayKit` library.

Open `App/VICECRTPoC.xcodeproj` in Xcode and run the `VICECRTPoC` scheme. The scheme builds the Release configuration so the sliders stay live, and it passes `Examples/129117.png` as the image to open; edit the scheme's arguments to start with another image. The app signs to run locally, needs no team, and is not sandboxed.

To build without Xcode's window and start the app from Terminal in the repository root, so a relative path and the progress lines work there:

```sh
xcodebuild -project VICECRT/App/VICECRTPoC.xcodeproj -scheme VICECRTPoC -configuration Release -derivedDataPath /tmp/c64displaykit-vicecrt-build/xcode build
/tmp/c64displaykit-vicecrt-build/xcode/Build/Products/Release/VICECRTPoC.app/Contents/MacOS/VICECRTPoC Examples/129117.png
```

- The Open PNG... toolbar button and Cmd-O open an image. A path argument is resolved against the current directory; arguments starting with `-` are ignored. Images render as they are, with no border added or removed.
- The Samples toolbar menu opens a bundled image: the 320x200 Strikeforce example, which has no border, and the three multi-screen [test images](../Tests/C64DisplayKitTests/Resources/VICE/TestImages/README.md). The app bundles them from their files in the repository.
- Exact frame shows the renderer's double-size output, 640x400 for a 320x200 image, at 1, 2, or 3 device pixels per frame pixel with nearest-neighbor sampling, in a scroll view.
- VICE view shows the rendered frame as VICE's window does, with gray around the image, or black when the app window is in full screen. Its Size picker draws VICE's window centered at 2x, the size VICE's window opens with at double size, or at 3x, the soft output of a window enlarged to 3x, either smaller only when the space is smaller, or Fill, which uses all the space. For a multi-screen image, it presents a viewport the size of VICE's normal screen, cut from the whole render, that the trackpad, mouse wheel, or scroll bars move, starting at the top left; exact frame mode scrolls over the whole render. Window resizes apply after 150 ms; until then the previous presentation stays centered at its own size.
- The settings panel has a VIC-II model picker with the 6569R1, 6569, and 8565, starting at the 8565.
- It starts with VICE's defaults. It has a slider for each CRT setting in VICE's display format, the U-only Delayline checkbox, and buttons that restore the proof-of-concept values (VICE's defaults with contrast and saturation at 100%) and VICE's defaults without changing the model.
- Its VICE view section has the aspect mode, off or true, starting at VICE's default, true.
- A selectable readout lists the raw values of every setting.
- Rendering and scaling run off the main thread, one step at a time, and each step uses the newest settings, so newer changes supersede older ones that have not started.
- Images are tagged with the display's color space, so output reaches the display without color management, as VICE's own window does. This is deliberate for side-by-side comparison with VICE; applications showing the library's output tag it sRGB, its defined color space.
- Progress lines go to standard error, shown in Xcode's console or in Terminal: launched, window opened, loaded image, first render with its size and time, and load errors.

To compare with VICE side by side, use the same VIC-II model, CRT settings, and aspect mode in both, and VICE's border mode that matches the image: none for a 320x200 picture, or the mode a screenshot was taken in. Turn on VICE's CRT filter and double size, keep its default bicubic filter and the window size it opens with, and set VICE view to 2x. VICE starts with the 8565 unless its configuration or `-VICIImodel` selects another model. VICE's exit screenshots do not include the CRT filter, so compare its window instead.

[Testing](../docs/TESTING.md#vice-renderer) lists the build and test commands.

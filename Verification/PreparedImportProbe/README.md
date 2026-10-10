# Prepared Import Public Consumer

This independent Swift package imports only the public C64DisplayKit product. It generates synthetic indexed PNG data, prepares it in detached work, checks geometry/metadata/transparency/indices, performs indexed export, and prepares a noncanonical raw RGBA raster with perceptual mapping. No app bundle, fixture folder, image file, window, or other checkout is required at runtime.

From the repository root:

```sh
swift run --package-path Verification/PreparedImportProbe \
  --scratch-path /tmp/c64displaykit-prepared-import-probe \
  -c release prepared-import-probe
```

The probe performs eight public-consumer checks and prints one success line; a failed check throws and returns nonzero. It proves independent API consumption and checked task transfer, not native UI behavior or browser parity. [Story 3 verification](../../docs/IMAGE_IMPORT_STORY_3_VERIFICATION.md) records the package/consumer build and fixture comparison results.

This is project-owned GPL-2.0-or-later verification code by Jozsef Schaffer. The generated input is synthetic; no third-party artwork is incorporated or published.

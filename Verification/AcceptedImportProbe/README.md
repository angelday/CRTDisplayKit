# Accepted Import Public Consumer

This standalone Swift package consumes only public C64DisplayKit APIs. Synthetic indexed input is prepared, edited, accepted, previewed, exported/reopened, and passed to the CPU signal renderer. It checks unused/used partitioning, atomic failure, reset, and checked task transfer. No app bundle or fixture files are required at runtime.

From the repository root:

```sh
swift run --package-path Verification/AcceptedImportProbe \
  --scratch-path /tmp/c64displaykit-accepted-import-probe \
  -c release accepted-import-probe
```

Ten checks print one success line; a failed check throws and exits nonzero. [Story 4 verification](../../docs/IMAGE_IMPORT_STORY_4_VERIFICATION.md) records the full regression and exact preview/PNG sample comparisons. This verifies public consumption and data behavior, not native UI gestures or browser support.

This is new project-owned GPL-2.0-or-later verification code by Jozsef Schaffer. Input is generated in memory with the public indexed encoder; no artwork is incorporated or published.

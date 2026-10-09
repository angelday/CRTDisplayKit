# Native Consumer Integration

C64DisplayKit is a local Swift package during development. A consumer links the library product, owns its image decoding/review/UI/playback, and supplies canonical indexed images and display settings.

```text
consumer-owned input/UI → C64DisplayKit public contract → bytes or GPU texture
```

## SwiftPM Consumers

For a checkout beside the consumer:

```swift
dependencies: [.package(path: "../C64DisplayKit")],
targets: [
    .executableTarget(
        name: "Consumer",
        dependencies: [.product(name: "C64DisplayKit", package: "c64displaykit")]
    )
]
```

The checkout directory is named `C64DisplayKit`; SwiftPM normalizes its package identity to lowercase `c64displaykit`, which is the value used by `.product(package:)`. The independent library and executable products retain their own names. A remote/versioned dependency is a later distribution choice; local integration does not require a remote repository.

## Xcode Consumers

Add a local package reference to the checkout and link the C64DisplayKit library product on the app target. Remove duplicate renderer targets/source membership and obsolete framework embedding once the package dependency builds successfully. Keep application adapters, compositing, input decoding, and presentation/frame-loop code in the consumer.

The verified integration statically links the package product. Its resource bundle, C64DisplayKit_C64DisplayKit.bundle, belongs in the app's Contents/Resources directory and contains C64DisplayShaders.metal. Xcode's package resource-copy phase supplies it; an old C64DisplayKit.framework should not be required. Package access uses Bundle.module. Other deployment arrangements must preserve the resource bundle and validate their own resource lookup.

Renderer initialization compiles the source once and reuses the resulting pipelines. Session updates still require synchronization with in-flight GPU work. Retain the consumer's existing settings mapping and frame-loop ownership during dependency migration; changing those at the same time would obscure behavior comparisons.

## Verification Gates

Build the consumer in fresh isolated derived data so old frameworks cannot mask missing links or resources. Check package-source compilation, bundle resource hashes, signing, and absence of obsolete dynamic load commands. Run this package's golden/configuration suite and relevant consumer-owned support tests.

Then the user exercises startup, indexed/raw-pixel versus display output, scale/aspect changes, calibration, chip revision, animation/interlaced updates, import/review, and indexed/rendered export where supported. Compilation, signatures, and numerical library tests are separate evidence from these UI interactions.

Consumers are responsible for their distribution/dependency notices and matching source/build inputs under the package's GPL-2.0-or-later terms. Independently licensed source components and artwork retain their own notices and terms. This local integration workflow publishes nothing.

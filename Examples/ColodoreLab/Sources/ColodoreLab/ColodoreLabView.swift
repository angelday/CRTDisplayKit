// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import AppKit
import C64DisplayKit
import Foundation
import Metal
import SwiftUI
import UniformTypeIdentifiers

struct ColodoreLabView: View {
    private static let sourceSize = CGSize(width: 320, height: 200)

    private let cpuRenderer = C64DisplayCPUReferenceRenderer()
    private let metalRenderer = C64DisplayMetalRenderer()

    @State private var settings: ColodoreSettingsReference
    @State private var selectedFixture = ColodoreLabFixture.strikeforce
    @State private var displayEffects = ColodoreDisplayEffectsReference.default
    @State private var previewMode = ColodorePreviewMode.cpuRender
    @State private var rendererBackend = ColodoreRendererBackend.cpuReference
    @State private var outputStage = ColodoreOutputStage.colodoreDisplay
    @State private var scalingMode = ColodorePresentationScalingMode.manualBilinear
    @State private var scanLinesEnabled = true
    @State private var aspectCorrectionEnabled = true
    @State private var exportDocument: ColodorePNGDocument?
    @State private var isShowingExporter = false
    @State private var pendingExportFilename = "strikeforce-colodore-canvas-bilinear-900x598.png"
    @State private var exportErrorMessage: String?
    @State private var renderTiming: ColodoreRenderTimingResult?
    @State private var renderTimingErrorMessage: String?
    @State private var indexedImage: ColodoreIndexedImage?
    @FocusState private var isToggleFocused: Bool

    private let expectedPalette: [ColodoreRGB]

    private var generatedPalette: [ColodoreRGB] {
        ColodorePaletteReference.generateVICII(settings: settings)
    }

    private var c64IndexedImage: C64IndexedImage? {
        indexedImage.map { image in
            C64IndexedImage(width: image.width,
                            height: image.height,
                            indices: image.indices)
        }
    }

    private var renderComparison: ColodoreRenderComparison? {
        guard !isLiveMetalPreviewActive else { return nil }
        return indexedImage?.compareRenderedPixels(settings: settings, displayEffects: displayEffects)
    }

    private var palettesMatch: Bool {
        generatedPalette == expectedPalette
    }

    private var isDefaultSettings: Bool {
        settings == .default
    }

    private var outputSize: ColodoreRenderSize {
        outputStage.outputSize(aspectCorrectionEnabled: aspectCorrectionEnabled)
    }

    private var appliesScanlines: Bool {
        scanLinesEnabled && outputStage.supportsDisplayEffects
    }

    private var isCRTFilterEnabled: Bool {
        scanLinesEnabled || displayEffects != .none
    }

    private var previewPaneHeight: CGFloat {
        CGFloat(outputSize.height) + 70
    }

    init() {
        let defaultSettings = ColodoreSettingsReference.default
        let expectedPalette = ColodorePaletteReference.expectedDefaultVICII
        self._settings = State(initialValue: defaultSettings)
        self.expectedPalette = expectedPalette
        self._indexedImage = State(initialValue: Self.loadIndexedImage(for: .strikeforce,
                                                                       palette: expectedPalette))
    }

    var body: some View {
        GeometryReader { geometry in
            VStack(spacing: 20) {
                previewToggle()
                    .frame(maxWidth: .infinity)
                    .frame(height: min(previewPaneHeight, geometry.size.height * 0.72))

                controlPanel
                    .frame(maxWidth: .infinity, maxHeight: .infinity)
            }
            .frame(width: geometry.size.width, height: geometry.size.height)
            .background(Color.black)
            .focusable()
            .focused($isToggleFocused)
            .onAppear {
                isToggleFocused = true
            }
            .onKeyPress(.space) {
                previewMode = previewMode == .originalReference ? .cpuRender : .originalReference
                return .handled
            }
            .fileExporter(isPresented: $isShowingExporter,
                          document: exportDocument,
                          contentType: .png,
                          defaultFilename: pendingExportFilename) { result in
                if case .failure(let error) = result {
                    exportErrorMessage = error.localizedDescription
                }
                exportDocument = nil
            }
        }
    }

    private func previewToggle() -> some View {
        let liveMetalPreviewInput = self.liveMetalPreviewInput
        return previewPanel(title: activePreviewTitle,
                            image: liveMetalPreviewInput == nil ? activePreviewImage : nil,
                            liveMetalPreviewInput: liveMetalPreviewInput)
        .padding(20)
        .background(Color.black)
    }

    private var activePreviewTitle: String {
        "\(selectedFixture.label) - \(activePreviewLabel)"
    }

    private var activePreviewLabel: String {
        switch previewMode {
        case .originalReference:
            return previewMode.label
        case .cpuRender:
            return rendererBackend.previewLabel
        case .peptoDiff:
            return previewMode.label
        case .metalDiff:
            return metalDiff?.label ?? previewMode.label
        }
    }

    private var activePreviewImage: NSImage? {
        switch previewMode {
        case .originalReference:
            return indexedImage?.sourceImage(outputSize: outputSize,
                                             scalingMode: scalingMode)
                ?? LabFixtureResources.image(named: selectedFixture.resourceName)
        case .cpuRender:
            return renderedPreviewImage(appliesScanlines: appliesScanlines)
        case .peptoDiff:
            return peptoDiff?.image
        case .metalDiff:
            return metalDiff?.image
        }
    }

    private var activeDiff: ColodoreImageDiff? {
        switch previewMode {
        case .peptoDiff:
            return peptoDiff
        case .metalDiff:
            return metalDiff
        case .originalReference, .cpuRender:
            return nil
        }
    }

    private var isLiveMetalPreviewActive: Bool {
        previewMode == .cpuRender
            && rendererBackend == .metal
            && metalBackendAvailability.isAvailable
    }

    private func previewModeDisabled(_ mode: ColodorePreviewMode) -> Bool {
        switch mode {
        case .peptoDiff:
            return !aspectCorrectionEnabled || selectedFixture.peptoReferenceResourceName == nil
        case .metalDiff:
            return !metalBackendAvailability.isAvailable
        case .originalReference, .cpuRender:
            return false
        }
    }

    private var peptoDiff: ColodoreImageDiff? {
        guard aspectCorrectionEnabled else {
            return nil
        }

        guard let peptoReferenceResourceName = selectedFixture.peptoReferenceResourceName else {
            return nil
        }

        guard let renderedImage = exportPreviewImage,
              let peptoImage = LabFixtureResources.image(named: peptoReferenceResourceName) else {
            return nil
        }

        return ColodoreImageDiff(reference: peptoImage,
                                 candidate: renderedImage,
                                 profile: .pepto)
    }

    private var metalDiff: ColodoreImageDiff? {
        guard metalBackendAvailability.isAvailable,
              let publicOutput = publicOutput(for: outputSize),
              let c64IndexedImage,
              let c64Settings else {
            return nil
        }

        do {
            guard let cpuImage = try cpuRenderer.render(c64IndexedImage,
                                                        settings: c64Settings,
                                                        output: publicOutput).nsImage,
                  let metalImage = try metalRenderer.render(c64IndexedImage,
                                                            settings: c64Settings,
                                                            output: publicOutput).nsImage else {
                return nil
            }
            return ColodoreImageDiff(reference: cpuImage,
                                     candidate: metalImage,
                                     profile: metalDiffProfile)
        } catch {
            return nil
        }
    }

    private var metalDiffProfile: ColodoreImageDiff.Profile {
        if outputStage == .signalRGB {
            return .metalExact
        }
        return scanLinesEnabled ? .metalPresentationScanlines : .metalPresentation
    }

    private var exportPreviewImage: NSImage? {
        renderedPreviewImage(appliesScanlines: scanLinesEnabled)
    }

    private var signalStageImage: NSImage? {
        renderedImage(outputSize: .signal,
                      scalingMode: .sharp,
                      appliesScanlines: false)
    }

    private var liveMetalPreviewInput: ColodoreMetalPreviewInput? {
        guard isLiveMetalPreviewActive,
              let publicOutput = publicOutput(for: outputSize),
              let c64IndexedImage,
              let c64Settings else {
            return nil
        }

        do {
            return ColodoreMetalPreviewInput(imageID: selectedFixture.resourceName,
                                             image: c64IndexedImage,
                                             settings: c64Settings,
                                             output: publicOutput,
                                             outputSize: try publicOutput.renderedSize(for: c64IndexedImage))
        } catch {
            return nil
        }
    }

    private var renderedExportFilename: String {
        let backendSlug = rendererBackend == .metal ? "-metal" : ""
        return "\(selectedFixture.exportSlug)-colodore\(backendSlug)-\(scalingMode.filenameSlug)-\(outputSize.filenameSuffix).png"
    }

    private var signalStageExportFilename: String {
        "\(selectedFixture.exportSlug)-colodore-stage-display-rgb-320x200.png"
    }

    private var diffExportFilename: String {
        "\(selectedFixture.exportSlug)-pepto-diff-\(scalingMode.filenameSlug)-900x598.png"
    }

    private var metalDiffExportFilename: String {
        "\(selectedFixture.exportSlug)-metal-diff-\(scalingMode.filenameSlug)-\(outputSize.filenameSuffix).png"
    }

    private func renderedPreviewImage(appliesScanlines: Bool) -> NSImage? {
        renderedImage(outputSize: outputSize,
                      scalingMode: scalingMode,
                      appliesScanlines: appliesScanlines)
    }

    private func renderedImage(outputSize: ColodoreRenderSize,
                               scalingMode: ColodorePresentationScalingMode,
                               appliesScanlines: Bool) -> NSImage? {
        if let publicOutput = publicOutput(for: outputSize),
           canUsePublicRenderer(outputSize: outputSize, scalingMode: scalingMode),
           let c64IndexedImage,
           let c64Settings {
            do {
                return try renderer(for: rendererBackend).render(c64IndexedImage,
                                                                 settings: c64Settings,
                                                                 output: publicOutput).nsImage
            } catch {
                return nil
            }
        }

        return indexedImage?.renderImage(settings: settings,
                                         displayEffects: displayEffects,
                                         outputSize: outputSize,
                                         scalingMode: scalingMode,
                                         appliesScanlines: appliesScanlines)
    }

    private func canUsePublicRenderer(outputSize: ColodoreRenderSize,
                                      scalingMode: ColodorePresentationScalingMode) -> Bool {
        if rendererBackend == .metal {
            return metalBackendAvailability.isAvailable
        }

        return outputSize == .signal || scalingMode == .manualBilinear
    }

    private func renderer(for backend: ColodoreRendererBackend) -> any C64DisplayRendering {
        switch backend {
        case .cpuReference:
            return cpuRenderer
        case .metal:
            return metalRenderer
        }
    }

    private var metalBackendAvailability: ColodoreMetalBackendAvailability {
        guard publicOutput(for: outputSize) != nil else {
            return .unsupported("Metal does not support this output stage yet.")
        }

        guard outputStage == .signalRGB || scalingMode == .manualBilinear else {
            return .unsupported("Select Canvas Bilinear to use Metal presentation output.")
        }

        guard c64Settings != nil else {
            return .unsupported("Metal currently supports only public Colodore calibration settings.")
        }

        return .available
    }

    private func publicOutput(for outputSize: ColodoreRenderSize) -> C64DisplayOutput? {
        if outputSize == .signal {
            return .signalRGB
        }
        if outputSize == .colodorePresentation {
            return .presentation3x
        }
        if outputSize == .squarePresentation {
            return .squarePixels(scale: 3)
        }
        return nil
    }

    private var c64Settings: C64DisplaySettings? {
        guard settings.usesPublicRendererCalibration else {
            return nil
        }

        return C64DisplaySettings(brightness: settings.brightness,
                                  contrast: settings.contrast,
                                  saturation: settings.saturation,
                                  scanLines: scanLinesEnabled,
                                  hanoverBars: displayEffects.hanoverBars,
                                  chromaSubsampling: displayEffects.chromaSubsampling,
                                  delayLine: displayEffects.delayLine,
                                  delayType: displayEffects.delayType.c64DelayType,
                                  chipRevision: settings.earlyLuma ? .vicIIFirst : .vicIINormal)
    }

    private func previewPanel(title: String,
                              image: NSImage?,
                              liveMetalPreviewInput: ColodoreMetalPreviewInput?) -> some View {
        let imageSize = liveMetalPreviewInput.map {
            NSSize(width: $0.outputSize.width, height: $0.outputSize.height)
        } ?? image?.size ?? NSSize(width: Self.sourceSize.width, height: Self.sourceSize.height)

        return VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 10) {
                Text(title)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text("\(integerText(imageSize.width))x\(integerText(imageSize.height))")
                    .font(.caption.monospacedDigit())
                    .foregroundStyle(.secondary)
                if let activeDiff {
                    Text(activeDiff.summary)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                    Text(activeDiff.acceptanceSummary)
                        .font(.caption.monospacedDigit().weight(.semibold))
                        .foregroundStyle(activeDiff.isWithinAcceptedBounds ? .green : .red)
                }
                Spacer()
                HStack(spacing: 6) {
                    ForEach(ColodorePreviewMode.allCases) { mode in
                        labButton(title: mode.buttonLabel, isSelected: previewMode == mode, minWidth: 96) {
                            previewMode = mode
                        }
                        .disabled(previewModeDisabled(mode))
                    }
                }
                labButton(title: "Save \(outputSize.filenameSuffix) PNG", isSelected: false, minWidth: 132) {
                    exportRenderedPNG()
                }
                .disabled(!canExportPreviewImage)
                labButton(title: "Save 320x200 Stage", isSelected: false, minWidth: 148) {
                    exportSignalStagePNG()
                }
                .disabled(!canExportSignalStageImage)
                labButton(title: "Save Diff PNG", isSelected: false, minWidth: 112) {
                    exportActiveDiffPNG()
                }
                .disabled(activeDiff == nil)
            }

            if let exportErrorMessage {
                Text("Export failed: \(exportErrorMessage)")
                    .font(.caption)
                    .foregroundStyle(.red)
            }

            ZStack {
                Color.black
                if let liveMetalPreviewInput {
                    ColodoreMetalPreviewView(input: liveMetalPreviewInput)
                        .frame(width: imageSize.width,
                               height: imageSize.height)
                } else if let image {
                    Image(nsImage: image)
                        .resizable()
                        .interpolation(.none)
                        .frame(width: imageSize.width,
                               height: imageSize.height)
                }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .clipped()
        }
        .foregroundStyle(.white)
    }

    private var canExportPreviewImage: Bool {
        indexedImage != nil
    }

    private var canExportSignalStageImage: Bool {
        indexedImage != nil
    }

    private func exportRenderedPNG() {
        guard let image = exportPreviewImage,
              let pngData = pngData(from: image) else {
            exportErrorMessage = "The Colodore render could not be encoded as PNG."
            return
        }

        exportErrorMessage = nil
        exportDocument = ColodorePNGDocument(data: pngData)
        pendingExportFilename = renderedExportFilename
        isShowingExporter = true
    }

    private func exportSignalStagePNG() {
        guard let image = signalStageImage,
              let pngData = pngData(from: image) else {
            exportErrorMessage = "The 320x200 signal stage could not be encoded as PNG."
            return
        }

        exportErrorMessage = nil
        exportDocument = ColodorePNGDocument(data: pngData)
        pendingExportFilename = signalStageExportFilename
        isShowingExporter = true
    }

    private func exportActiveDiffPNG() {
        guard let image = activeDiff?.image,
              let pngData = pngData(from: image) else {
            exportErrorMessage = "The diff could not be encoded as PNG."
            return
        }

        exportErrorMessage = nil
        exportDocument = ColodorePNGDocument(data: pngData)
        pendingExportFilename = previewMode == .metalDiff ? metalDiffExportFilename : diffExportFilename
        isShowingExporter = true
    }

    private func pngData(from image: NSImage) -> Data? {
        var proposedRect = NSRect(origin: .zero, size: image.size)
        guard let cgImage = image.cgImage(forProposedRect: &proposedRect, context: nil, hints: nil) else {
            return nil
        }

        let bitmap = NSBitmapImageRep(cgImage: cgImage)
        return bitmap.representation(using: .png, properties: [:])
    }

    private var controlPanel: some View {
        ScrollView(.vertical, showsIndicators: true) {
            VStack(alignment: .leading, spacing: 14) {
                indexSummary
                fixtureControls
                labControls
                settingsControls
                paletteComparison
            }
            .padding(.horizontal, 24)
            .padding(.bottom, 20)
            .frame(maxWidth: .infinity, alignment: .leading)
        }
    }

    private var indexSummary: some View {
        VStack(alignment: .leading, spacing: 6) {
            HStack(spacing: 12) {
                Text("Canonical index image")
                    .font(.headline)
                Text(selectedFixture.label)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Text(indexStatusText)
                    .font(.caption)
                    .foregroundStyle(indexStatusColor)
            }

            Text(indexDetailsText)
                .font(.caption)
                .foregroundStyle(.secondary)

            Text(renderDetailsText)
                .font(.caption)
                .foregroundStyle(renderStatusColor)

            if let indexedImage, !indexedImage.unmatchedColors.isEmpty {
                Text("Unmatched: \(unmatchedColorText(indexedImage.unmatchedColors))")
                    .font(.caption)
                    .foregroundStyle(.red)
                    .lineLimit(2)
            }
        }
        .foregroundStyle(.white)
    }

    private var indexStatusText: String {
        guard let indexedImage else { return "failed to load" }
        return indexedImage.allColorsMatched ? "all pixels matched" : "unmatched colors"
    }

    private var indexStatusColor: Color {
        guard let indexedImage else { return .red }
        return indexedImage.allColorsMatched ? .green : .red
    }

    private var indexDetailsText: String {
        guard let indexedImage else { return "No indexed image available." }
        return "\(indexedImage.width)x\(indexedImage.height), \(indexedImage.uniqueColors.count) unique colors, \(indexedImage.indices.count) indexed pixels"
    }

    private var renderDetailsText: String {
        if isLiveMetalPreviewActive {
            return "Live Metal preview active: CPU comparison paused during direct texture presentation."
        }

        guard let renderComparison else { return "CPU render comparison unavailable." }
        if renderComparison.allPixelsMatch {
            return "Signal render matches canonical PNG exactly: \(renderComparison.pixelCount) / \(renderComparison.pixelCount) pixels."
        }

        let matchedPixels = renderComparison.pixelCount - renderComparison.mismatchedPixels
        if displayEffects != .none {
            return "\(activeDisplayEffectsText) active: \(renderComparison.mismatchedPixels) pixels changed, \(matchedPixels) / \(renderComparison.pixelCount) still match."
        }

        if !isDefaultSettings {
            return "Current settings differ from canonical PNG: \(renderComparison.mismatchedPixels) pixels changed, \(matchedPixels) / \(renderComparison.pixelCount) still match."
        }

        return "CPU render mismatch: \(renderComparison.mismatchedPixels) pixels differ, \(matchedPixels) / \(renderComparison.pixelCount) match."
    }

    private var renderStatusColor: Color {
        if isLiveMetalPreviewActive {
            return .secondary
        }

        guard let renderComparison else { return .red }
        if renderComparison.allPixelsMatch {
            return .green
        }

        return isDefaultSettings && displayEffects == .none ? .red : .secondary
    }

    private func unmatchedColorText(_ colors: [ColodoreRGB]) -> String {
        colors.map(\.hexString).joined(separator: ", ")
    }

    private var activeDisplayEffectsText: String {
        var effects = [String]()
        if scanLinesEnabled {
            effects.append("Scan lines")
        }
        if displayEffects.hanoverBars {
            effects.append("Hanover bars")
        }
        if displayEffects.chromaSubsampling {
            effects.append("chroma subsampling")
        }
        if displayEffects.delayLine {
            effects.append("delay line (\(displayEffects.delayType.label))")
        }
        return effects.joined(separator: " + ")
    }

    private func toggleCRTFilter() {
        if isCRTFilterEnabled {
            scanLinesEnabled = false
            displayEffects = .none
        } else {
            scanLinesEnabled = true
            displayEffects = .default
        }
    }

    private func toggleAspectCorrection() {
        aspectCorrectionEnabled.toggle()
        if !aspectCorrectionEnabled && previewMode == .peptoDiff {
            previewMode = .cpuRender
        }
    }

    private var labControls: some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                Text("Output stage")
                    .font(.headline)

                HStack(spacing: 6) {
                    ForEach(ColodoreOutputStage.allCases) { stage in
                        labButton(title: stage.label(aspectCorrectionEnabled: aspectCorrectionEnabled),
                                  isSelected: outputStage == stage) {
                            outputStage = stage
                        }
                    }
                }

                labButton(title: aspectCorrectionEnabled ? "AR Correction On" : "AR Correction Off",
                          isSelected: aspectCorrectionEnabled) {
                    toggleAspectCorrection()
                }
                .opacity(outputStage.supportsDisplayEffects ? 1 : 0.45)

                labButton(title: scanLinesEnabled ? "Scan Lines On" : "Scan Lines Off",
                          isSelected: scanLinesEnabled) {
                    scanLinesEnabled.toggle()
                }
                .opacity(outputStage.supportsDisplayEffects ? 1 : 0.45)

                Spacer()
            }

            HStack(spacing: 12) {
                Text("Scaling")
                    .font(.headline)

                HStack(spacing: 6) {
                    ForEach(ColodorePresentationScalingMode.allCases) { mode in
                        labButton(title: mode.label, isSelected: scalingMode == mode) {
                            scalingMode = mode
                        }
                    }
                }

                Spacer()
            }

            HStack(spacing: 12) {
                Text("Backend")
                    .font(.headline)

                HStack(spacing: 6) {
                    ForEach(ColodoreRendererBackend.allCases) { backend in
                        labButton(title: backend.label,
                                  isSelected: rendererBackend == backend) {
                            rendererBackend = backend
                            if previewMode == .originalReference {
                                previewMode = .cpuRender
                            }
                        }
                        .disabled(backend == .metal && !metalBackendAvailability.isAvailable)
                    }
                }

                Text(backendStatusText)
                    .font(.caption)
                    .foregroundStyle(backendStatusColor)

                labButton(title: "Measure Render", isSelected: false, minWidth: 122) {
                    measureRenderTiming()
                }

                if let renderTiming {
                    Text(renderTiming.summary)
                        .font(.caption.monospacedDigit())
                        .foregroundStyle(.secondary)
                } else if let renderTimingErrorMessage {
                    Text(renderTimingErrorMessage)
                        .font(.caption)
                        .foregroundStyle(.red)
                }

                Spacer()
            }

            HStack(spacing: 12) {
                Text("Display effects")
                    .font(.headline)

                labButton(title: isCRTFilterEnabled ? "CRT Filter On" : "CRT Filter Off",
                          isSelected: isCRTFilterEnabled) {
                    toggleCRTFilter()
                }

                labButton(title: displayEffects.hanoverBars ? "Hanover Bars On" : "Hanover Bars Off",
                          isSelected: displayEffects.hanoverBars) {
                    displayEffects.hanoverBars.toggle()
                }

                labButton(title: displayEffects.chromaSubsampling ? "Chroma Subsampling On" : "Chroma Subsampling Off",
                          isSelected: displayEffects.chromaSubsampling) {
                    displayEffects.chromaSubsampling.toggle()
                }

                labButton(title: displayEffects.delayLine ? "Delay Line On" : "Delay Line Off",
                          isSelected: displayEffects.delayLine) {
                    displayEffects.delayLine.toggle()
                }

                labButton(title: displayEffects.delayType.label,
                          isSelected: displayEffects.delayLine) {
                    displayEffects.delayType = displayEffects.delayType == .uOnly1084 ? .fullChroma : .uOnly1084
                }
                .opacity(displayEffects.delayLine ? 1 : 0.45)

                Spacer()
            }
        }
        .foregroundStyle(.white)
    }

    private var backendStatusText: String {
        switch rendererBackend {
        case .cpuReference:
            return "CPU reference is the golden oracle."
        case .metal:
            return metalBackendAvailability.statusText
        }
    }

    private var backendStatusColor: Color {
        switch rendererBackend {
        case .cpuReference:
            return .secondary
        case .metal:
            return metalBackendAvailability.isAvailable ? .green : .red
        }
    }

    private func measureRenderTiming() {
        guard let publicOutput = publicOutput(for: outputSize),
              let c64IndexedImage,
              let c64Settings else {
            renderTiming = nil
            renderTimingErrorMessage = "Timing unavailable for these settings."
            return
        }

        do {
            let cpu = try ColodoreRenderTimer.measure(label: "CPU",
                                                      iterations: 5) {
                _ = try cpuRenderer.render(c64IndexedImage,
                                           settings: c64Settings,
                                           output: publicOutput)
            }

            let metal: ColodoreRenderTimingSample?
            let liveMetal: ColodoreRenderTimingSample?
            if metalBackendAvailability.isAvailable {
                metal = try ColodoreRenderTimer.measure(label: "Metal bytes",
                                                        iterations: 5) {
                    _ = try metalRenderer.render(c64IndexedImage,
                                                 settings: c64Settings,
                                                 output: publicOutput)
                }
                liveMetal = try measureLiveMetalSessionTiming(image: c64IndexedImage,
                                                              settings: c64Settings,
                                                              output: publicOutput,
                                                              iterations: 5)
            } else {
                metal = nil
                liveMetal = nil
            }

            renderTiming = ColodoreRenderTimingResult(cpu: cpu,
                                                      metal: metal,
                                                      liveMetal: liveMetal,
                                                      outputSize: outputSize,
                                                      iterations: 5)
            renderTimingErrorMessage = nil
        } catch {
            renderTiming = nil
            renderTimingErrorMessage = "Timing failed: \(error.localizedDescription)"
        }
    }

    private func measureLiveMetalSessionTiming(image: C64IndexedImage,
                                               settings: C64DisplaySettings,
                                               output: C64DisplayOutput,
                                               iterations: Int) throws -> ColodoreRenderTimingSample {
        guard let device = MTLCreateSystemDefaultDevice(),
              let commandQueue = device.makeCommandQueue() else {
            throw C64DisplayRendererError.backendUnavailable
        }

        let renderer = C64DisplayMetalRenderer(device: device)
        let session = try renderer.makeSession(for: image)
        let texture = try renderer.makeTexture(for: image, output: output)

        try encodeLiveMetalSession(session: session,
                                   settings: settings,
                                   output: output,
                                   texture: texture,
                                   commandQueue: commandQueue)

        return try ColodoreRenderTimer.measure(label: "Live Metal",
                                               iterations: iterations) {
            try encodeLiveMetalSession(session: session,
                                       settings: settings,
                                       output: output,
                                       texture: texture,
                                       commandQueue: commandQueue)
        }
    }

    private func encodeLiveMetalSession(session: C64DisplayMetalSession,
                                        settings: C64DisplaySettings,
                                        output: C64DisplayOutput,
                                        texture: MTLTexture,
                                        commandQueue: MTLCommandQueue) throws {
        guard let commandBuffer = commandQueue.makeCommandBuffer() else {
            throw C64DisplayRendererError.backendUnavailable
        }

        try session.encodeRender(settings: settings,
                                 output: output,
                                 into: texture,
                                 commandBuffer: commandBuffer)
        commandBuffer.commit()
        commandBuffer.waitUntilCompleted()

        if commandBuffer.error != nil {
            throw C64DisplayRendererError.renderFailed
        }
    }

    private var fixtureControls: some View {
        HStack(spacing: 12) {
            Text("Fixture")
                .font(.headline)

            HStack(spacing: 6) {
                    ForEach(ColodoreLabFixture.allCases) { fixture in
                        labButton(title: fixture.buttonLabel, isSelected: selectedFixture == fixture) {
                            selectedFixture = fixture
                            indexedImage = Self.loadIndexedImage(for: fixture,
                                                                 palette: expectedPalette)
                            if previewMode == .peptoDiff && fixture.peptoReferenceResourceName == nil {
                                previewMode = .cpuRender
                            }
                    }
                }
            }

            Spacer()
        }
        .foregroundStyle(.white)
    }

    private static func loadIndexedImage(for fixture: ColodoreLabFixture,
                                         palette: [ColodoreRGB]) -> ColodoreIndexedImage? {
        guard let image = LabFixtureResources.image(named: fixture.resourceName),
              let cgImage = image.cgImage(forProposedRect: nil, context: nil, hints: nil) else {
            return nil
        }
        return ColodoreIndexedImage(cgImage: cgImage, palette: palette)
    }

    private func labButton(title: String,
                           isSelected: Bool,
                           minWidth: CGFloat = 150,
                           action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title)
                .font(.caption.weight(.semibold))
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .frame(minWidth: minWidth)
        }
        .buttonStyle(.plain)
        .foregroundStyle(isSelected ? .black : .white)
        .background(isSelected ? Color.white : Color.white.opacity(0.12))
        .overlay(
            RoundedRectangle(cornerRadius: 6)
                .stroke(Color.white.opacity(isSelected ? 0.9 : 0.3), lineWidth: 1)
        )
        .clipShape(RoundedRectangle(cornerRadius: 6))
    }

    private var settingsControls: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("Colodore settings")
                    .font(.headline)
                Spacer()
                Button("Reset") {
                    settings = .default
                }
                .disabled(isDefaultSettings)
            }

            LazyVGrid(columns: [GridItem(.adaptive(minimum: 260), spacing: 16)], spacing: 10) {
                settingSlider(title: "Brightness",
                              value: $settings.brightness,
                              range: 0...100,
                              step: 1,
                              valueText: integerText(settings.brightness))
                settingSlider(title: "Contrast",
                              value: $settings.contrast,
                              range: 0...100,
                              step: 1,
                              valueText: integerText(settings.contrast))
                settingSlider(title: "Saturation",
                              value: $settings.saturation,
                              range: 0...100,
                              step: 1,
                              valueText: integerText(settings.saturation))
                settingSlider(title: "Source gamma",
                              value: $settings.sourceGamma,
                              range: 1.6...2.8,
                              step: 0.01,
                              valueText: decimalText(settings.sourceGamma))
                settingSlider(title: "Target gamma",
                              value: $settings.targetGamma,
                              range: 1.6...2.8,
                              step: 0.01,
                              valueText: decimalText(settings.targetGamma))
                settingSlider(title: "Phase",
                              value: $settings.phase,
                              range: -45...45,
                              step: 1,
                              valueText: "\(integerText(settings.phase)) deg")
            }
        }
        .foregroundStyle(.white)
    }

    private func settingSlider(title: String,
                               value: Binding<Double>,
                               range: ClosedRange<Double>,
                               step: Double,
                               valueText: String) -> some View {
        VStack(alignment: .leading, spacing: 4) {
            HStack {
                Text(title)
                    .font(.caption)
                    .foregroundStyle(.secondary)
                Spacer()
                Text(valueText)
                    .font(.caption.monospacedDigit())
            }

            Slider(value: value, in: range, step: step)
        }
    }

    private func integerText(_ value: Double) -> String {
        String(format: "%.0f", value)
    }

    private func decimalText(_ value: Double) -> String {
        String(format: "%.2f", value)
    }

    private var paletteComparison: some View {
        VStack(alignment: .leading, spacing: 10) {
            HStack {
                Text("CPU palette reference")
                    .font(.headline)
                Spacer()
                Text(palettesMatch ? "matches Colodore default" : "mismatch")
                    .font(.caption)
                    .foregroundStyle(palettesMatch ? .green : .red)
            }

            paletteRow(title: "Generated", colors: generatedPalette)
            paletteRow(title: "Expected", colors: expectedPalette)
        }
        .foregroundStyle(.white)
    }

    private func paletteRow(title: String, colors: [ColodoreRGB]) -> some View {
        HStack(spacing: 10) {
            Text(title)
                .font(.caption)
                .foregroundStyle(.secondary)
                .frame(width: 70, alignment: .leading)

            HStack(spacing: 2) {
                ForEach(Array(colors.enumerated()), id: \.offset) { _, color in
                    Rectangle()
                        .fill(color.swiftUIColor)
                        .frame(width: 28, height: 22)
                        .overlay(
                            Rectangle()
                                .stroke(Color.white.opacity(0.18), lineWidth: 1)
                        )
                        .help(color.hexString)
                }
            }
        }
    }
}

private extension ColodoreRGB {
    var swiftUIColor: Color {
        Color(red: Double(r) / 255.0,
              green: Double(g) / 255.0,
              blue: Double(b) / 255.0)
    }
}

private enum ColodoreLabFixture: String, CaseIterable, Identifiable {
    case strikeforce
    case deusExMachinaIntro
    case chromaStress

    var id: Self { self }

    var label: String {
        switch self {
        case .strikeforce:
            return "Strikeforce"
        case .deusExMachinaIntro:
            return "Deus Ex Machina Intro"
        case .chromaStress:
            return "Chroma Stress"
        }
    }

    var buttonLabel: String {
        switch self {
        case .strikeforce:
            return "Strikeforce"
        case .deusExMachinaIntro:
            return "Deus Ex Machina"
        case .chromaStress:
            return "Chroma Stress"
        }
    }

    var resourceName: String {
        switch self {
        case .strikeforce:
            return "strikeforce-canonical-display-input-320x200"
        case .deusExMachinaIntro:
            return "deus-ex-machina-intro-canonical-display-input-320x200"
        case .chromaStress:
            return "colodore-chroma-stress-canonical"
        }
    }

    var peptoReferenceResourceName: String? {
        switch self {
        case .strikeforce:
            return "pepto-colodore-strikeforce-900x598"
        case .deusExMachinaIntro:
            return "pepto-colodore-deus-ex-machina-intro-900x598"
        case .chromaStress:
            return "colodore-chroma-stress-900x598"
        }
    }

    var exportSlug: String {
        switch self {
        case .strikeforce:
            return "strikeforce"
        case .deusExMachinaIntro:
            return "deus-ex-machina-intro"
        case .chromaStress:
            return "colodore-chroma-stress"
        }
    }
}

private enum ColodorePreviewMode: String, CaseIterable, Identifiable {
    case originalReference
    case cpuRender
    case peptoDiff
    case metalDiff

    var id: Self { self }

    var label: String {
        switch self {
        case .originalReference:
            return "Original reference"
        case .cpuRender:
            return "Colodore render"
        case .peptoDiff:
            return "Pepto diff x8"
        case .metalDiff:
            return "Metal diff x8"
        }
    }

    var buttonLabel: String {
        switch self {
        case .originalReference:
            return "Original"
        case .cpuRender:
            return "Colodore"
        case .peptoDiff:
            return "Pepto Diff"
        case .metalDiff:
            return "Metal Diff"
        }
    }
}

private enum ColodoreRendererBackend: String, CaseIterable, Identifiable {
    case cpuReference
    case metal

    var id: Self { self }

    var label: String {
        switch self {
        case .cpuReference:
            return "CPU Reference"
        case .metal:
            return "Metal"
        }
    }

    var previewLabel: String {
        switch self {
        case .cpuReference:
            return "Colodore CPU reference"
        case .metal:
            return "Colodore Metal"
        }
    }
}

private enum ColodoreMetalBackendAvailability {
    case available
    case unsupported(String)

    var isAvailable: Bool {
        switch self {
        case .available:
            return true
        case .unsupported:
            return false
        }
    }

    var statusText: String {
        switch self {
        case .available:
            return "Metal path available."
        case .unsupported(let reason):
            return reason
        }
    }
}

private struct ColodoreRenderTimingResult {
    let cpu: ColodoreRenderTimingSample
    let metal: ColodoreRenderTimingSample?
    let liveMetal: ColodoreRenderTimingSample?
    let outputSize: ColodoreRenderSize
    let iterations: Int

    var summary: String {
        var parts = [
            "\(outputSize.filenameSuffix)",
            "\(iterations)x avg",
            cpu.summary,
        ]

        if let metal {
            parts.append(metal.summary)
        } else {
            parts.append("Metal unavailable")
        }

        if let liveMetal {
            parts.append(liveMetal.summary)
        }

        return parts.joined(separator: "  ")
    }
}

private struct ColodoreRenderTimingSample {
    let label: String
    let averageMilliseconds: Double
    let bestMilliseconds: Double

    var summary: String {
        "\(label) \(String(format: "%.2f", averageMilliseconds)) ms best \(String(format: "%.2f", bestMilliseconds))"
    }
}

private enum ColodoreRenderTimer {
    static func measure(label: String,
                        iterations: Int,
                        operation: () throws -> Void) throws -> ColodoreRenderTimingSample {
        let safeIterations = max(iterations, 1)
        var samples = [Double]()
        samples.reserveCapacity(safeIterations)

        for _ in 0..<safeIterations {
            let start = DispatchTime.now().uptimeNanoseconds
            try operation()
            let end = DispatchTime.now().uptimeNanoseconds
            samples.append(Double(end - start) / 1_000_000.0)
        }

        let total = samples.reduce(0, +)
        return ColodoreRenderTimingSample(label: label,
                                          averageMilliseconds: total / Double(samples.count),
                                          bestMilliseconds: samples.min() ?? 0)
    }
}

private struct ColodoreImageDiff {
    let image: NSImage
    let mismatchedPixels: Int
    let pixelCount: Int
    let maxChannelDifference: Int
    let meanChannelDifference: Double
    let profile: Profile

    var label: String {
        profile.label
    }

    var summary: String {
        "\(mismatchedPixels) / \(pixelCount) px, max \(maxChannelDifference), mean \(String(format: "%.3f", meanChannelDifference))"
    }

    var isWithinAcceptedBounds: Bool {
        maxChannelDifference <= profile.acceptedMaxChannelDifference
            && meanChannelDifference <= profile.acceptedMeanChannelDifference
    }

    var acceptanceSummary: String {
        let verdict = isWithinAcceptedBounds ? "PASS" : "OUTSIDE"
        return "\(verdict): max <= \(profile.acceptedMaxChannelDifference), mean <= \(String(format: "%.3f", profile.acceptedMeanChannelDifference))"
    }

    init?(reference: NSImage, candidate: NSImage, profile: Profile) {
        guard let referencePixels = Self.pixels(from: reference),
              let candidatePixels = Self.pixels(from: candidate),
              referencePixels.width == candidatePixels.width,
              referencePixels.height == candidatePixels.height else {
            return nil
        }

        let pixelCount = referencePixels.width * referencePixels.height
        var diffPixels = [UInt8](repeating: 255, count: pixelCount * 4)
        var mismatchedPixels = 0
        var maxChannelDifference = 0
        var channelDifferenceTotal = 0
        let amplification = 8

        for pixelIndex in 0..<pixelCount {
            let offset = pixelIndex * 4
            var pixelMismatch = false

            for channel in 0..<3 {
                let difference = abs(Int(referencePixels.data[offset + channel]) - Int(candidatePixels.data[offset + channel]))
                if difference > 0 {
                    pixelMismatch = true
                }
                maxChannelDifference = max(maxChannelDifference, difference)
                channelDifferenceTotal += difference
                diffPixels[offset + channel] = UInt8(min(difference * amplification, 255))
            }

            if pixelMismatch {
                mismatchedPixels += 1
            }
            diffPixels[offset + 3] = 255
        }

        guard let image = Self.image(from: diffPixels,
                                     width: referencePixels.width,
                                     height: referencePixels.height) else {
            return nil
        }

        self.image = image
        self.mismatchedPixels = mismatchedPixels
        self.pixelCount = pixelCount
        self.maxChannelDifference = maxChannelDifference
        self.meanChannelDifference = Double(channelDifferenceTotal) / Double(pixelCount * 3)
        self.profile = profile
    }

    enum Profile {
        case pepto
        case metalExact
        case metalPresentation
        case metalPresentationScanlines

        var label: String {
            switch self {
            case .pepto:
                return "Pepto diff x8"
            case .metalExact:
                return "Metal diff x8 - exact"
            case .metalPresentation:
                return "Metal diff x8 - presentation tolerance"
            case .metalPresentationScanlines:
                return "Metal diff x8 - scanline presentation tolerance"
            }
        }

        var acceptedMaxChannelDifference: Int {
            switch self {
            case .pepto:
                return 4
            case .metalExact:
                return 0
            case .metalPresentation:
                return 1
            case .metalPresentationScanlines:
                return 2
            }
        }

        var acceptedMeanChannelDifference: Double {
            switch self {
            case .pepto:
                return 0.6
            case .metalExact:
                return 0
            case .metalPresentation, .metalPresentationScanlines:
                return 0.02
            }
        }
    }

    private static func pixels(from image: NSImage) -> (data: [UInt8], width: Int, height: Int)? {
        var proposedRect = NSRect(origin: .zero, size: image.size)
        guard let cgImage = image.cgImage(forProposedRect: &proposedRect, context: nil, hints: nil) else {
            return nil
        }

        let width = cgImage.width
        let height = cgImage.height
        var pixels = [UInt8](repeating: 0, count: width * height * 4)
        guard let context = CGContext(data: &pixels,
                                      width: width,
                                      height: height,
                                      bitsPerComponent: 8,
                                      bytesPerRow: width * 4,
                                      space: CGColorSpaceCreateDeviceRGB(),
                                      bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue) else {
            return nil
        }

        context.interpolationQuality = .none
        context.draw(cgImage, in: CGRect(x: 0, y: 0, width: width, height: height))
        return (pixels, width, height)
    }

    private static func image(from pixels: [UInt8], width: Int, height: Int) -> NSImage? {
        guard let provider = CGDataProvider(data: Data(pixels) as CFData),
              let cgImage = CGImage(width: width,
                                    height: height,
                                    bitsPerComponent: 8,
                                    bitsPerPixel: 32,
                                    bytesPerRow: width * 4,
                                    space: CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                    provider: provider,
                                    decode: nil,
                                    shouldInterpolate: false,
                                    intent: .defaultIntent) else {
            return nil
        }

        return NSImage(cgImage: cgImage, size: NSSize(width: width, height: height))
    }
}

private enum ColodoreOutputStage: String, CaseIterable, Identifiable {
    case signalRGB
    case colodoreDisplay

    var id: Self { self }

    func label(aspectCorrectionEnabled: Bool) -> String {
        switch self {
        case .signalRGB:
            return "Signal RGB 320x200"
        case .colodoreDisplay:
            return aspectCorrectionEnabled ? "Colodore Display 900x598" : "Square Pixels 960x600"
        }
    }

    func outputSize(aspectCorrectionEnabled: Bool) -> ColodoreRenderSize {
        switch self {
        case .signalRGB:
            return .signal
        case .colodoreDisplay:
            return aspectCorrectionEnabled ? .colodorePresentation : .squarePresentation
        }
    }

    var supportsDisplayEffects: Bool {
        switch self {
        case .signalRGB:
            return false
        case .colodoreDisplay:
            return true
        }
    }
}

private extension ColodoreSettingsReference {
    var usesPublicRendererCalibration: Bool {
        let defaults = ColodoreSettingsReference.default
        return sourceGamma == defaults.sourceGamma
            && targetGamma == defaults.targetGamma
            && phase == defaults.phase
            && contrastBoost == defaults.contrastBoost
            && invertV == defaults.invertV
    }
}

private extension ColodoreDelayTypeReference {
    var c64DelayType: C64DelayType {
        switch self {
        case .uOnly1084:
            return .uOnly1084
        case .fullChroma:
            return .fullChroma
        }
    }
}

private extension C64RenderedImage {
    var nsImage: NSImage? {
        guard let provider = CGDataProvider(data: Data(rgba) as CFData),
              let cgImage = CGImage(width: width,
                                    height: height,
                                    bitsPerComponent: 8,
                                    bitsPerPixel: 32,
                                    bytesPerRow: width * 4,
                                    space: CGColorSpaceCreateDeviceRGB(),
                                    bitmapInfo: CGBitmapInfo(rawValue: CGImageAlphaInfo.premultipliedLast.rawValue),
                                    provider: provider,
                                    decode: nil,
                                    shouldInterpolate: false,
                                    intent: .defaultIntent) else {
            return nil
        }

        return NSImage(cgImage: cgImage, size: NSSize(width: width, height: height))
    }
}

private struct ColodorePNGDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.png] }

    let data: Data

    init(data: Data) {
        self.data = data
    }

    init(configuration: ReadConfiguration) throws {
        data = configuration.file.regularFileContents ?? Data()
    }

    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper {
        FileWrapper(regularFileWithContents: data)
    }
}

#Preview {
    ColodoreLabView()
        .frame(width: 960, height: 600)
}

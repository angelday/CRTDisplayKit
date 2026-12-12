@testable import CRTDisplayKit
import Compression
import CryptoKit
import Foundation
import XCTest

/// `Resources/C64Import/import-vectors.json` pins C64 import for the C++ import under `Cpp/`: preparation of raw RGBA
/// and of PNG files, the analyzer, PNG metadata, palette ordering and recognition, perceptual proposals, mapping
/// edits, acceptance with its indexed PNG, and related phases. The C++ import must reproduce every value exactly,
/// except CIEDE2000 distances, which go through each platform's own sine, cosine, power, and exponential.
///
/// Set `CRTDISPLAYKIT_WRITE_VECTORS` to the repository's path to write the file again, only for an intentional,
/// reviewed change to the Swift import.
final class C64ImportVectorTests: XCTestCase {
    private static let repository = URL(fileURLWithPath: #filePath)
        .deletingLastPathComponent().deletingLastPathComponent().deletingLastPathComponent()
    private static let vectorPath = "Tests/CRTDisplayKitTests/Resources/C64Import/import-vectors.json"

    func testVectorsMatchTheImport() throws {
        let stored = try JSONDecoder().decode(Vectors.self, from: Data(contentsOf: Self.repository
            .appendingPathComponent(Self.vectorPath)))
        let expected = try vectors()
        XCTAssertEqual(stored.description, expected.description)
        XCTAssertEqual(stored.rawCases, expected.rawCases)
        XCTAssertEqual(stored.pngCases.map(\.path), expected.pngCases.map(\.path))
        for (stored, expected) in zip(stored.pngCases, expected.pngCases) {
            XCTAssertEqual(stored, expected, stored.path)
        }
        XCTAssertEqual(stored.colorCases.map(\.id), expected.colorCases.map(\.id))
        for (stored, expected) in zip(stored.colorCases, expected.colorCases) {
            XCTAssertEqual(stored, expected, stored.id)
        }
        XCTAssertEqual(stored.stateCases, expected.stateCases)
        XCTAssertEqual(stored.phaseCases, expected.phaseCases)
    }

    func testWriteVectors() throws {
        guard let repository = ProcessInfo.processInfo.environment["CRTDISPLAYKIT_WRITE_VECTORS"] else {
            throw XCTSkip("Set CRTDISPLAYKIT_WRITE_VECTORS to the repository's path to write the vectors.")
        }
        let encoder = JSONEncoder()
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys, .withoutEscapingSlashes]
        let url = URL(fileURLWithPath: repository).appendingPathComponent(Self.vectorPath)
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try encoder.encode(try vectors()).write(to: url)
    }

    // MARK: The vectors

    private func vectors() throws -> Vectors {
        let baseline = try JSONSerialization.jsonObject(with: Data(contentsOf: Self.repository
            .appendingPathComponent("Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/cases.json"))) as! [String: Any]
        var random = Generator(seed: 0xC64)
        return Vectors(
            description: "C64 import results of the Swift package that the C++ import must reproduce. Colors are "
                + "six lowercase hex digits. Pixels are their distinct RGBA values and runs of [value, count], rows top "
                + "first. An error is its case "
                + "name and the value it carries, if any; tooManyColors carries the exact count or > and the "
                + "diagnostic limit it passed. A prepared import lists its source colors in their listing order, each "
                + "one's proposed index, its recognition (canonical, known with the agreeing palette IDs, or "
                + "inferred), whether its colors are C64 colors, the largest CIEDE2000 distance of the proposal, "
                + "which C++ compares within 1e-9 relative, and the proposal's full target palette. Its acceptance "
                + "of the proposal lists SHA-256 hashes of the index plane and of the canonical preview's RGBA, the "
                + "transparent pixel count, the used and unused indices, and the indexed PNG's IHDR, PLTE, and tRNS "
                + "payloads in hex with a hash of its inflated scanlines, since deflate output differs between "
                + "compressors. rawCases prepare straight-alpha RGBA with no metadata and run the analyzer. pngCases "
                + "read a file's metadata, decode it, prepare it, and decide whether it is C64 art; decodedSHA256 "
                + "hashes the premultiplied RGBA of the Swift package's native decoder, whose pixels small images "
                + "also carry, since that decoder applies color management and orientation that a decoder of stored "
                + "values does not. colorCases prepare a one-row swatch of their colors, under an indexed PNG's "
                + "palette when one is given, or propose targets among targetIndices. stateCases edit a mapping "
                + "state from its initial mappings and list each step's targets in source order and unused indices "
                + "in their order, then accept a swatch of the colors through the state. phaseCases measure the even "
                + "column pairing bias of each phase, reconstruct the intent with the first phase on even columns, "
                + "prepare the phases with the given phase on even columns, edit the intent's mapping state, and "
                + "accept them; matching does the same through matching palettes.",
            rawCases: try rawCases(baseline),
            pngCases: try pngCases(),
            colorCases: try colorCases(&random),
            stateCases: try stateCases(&random),
            phaseCases: try phaseCases(baseline, &random))
    }

    // MARK: Raw RGBA

    private func rawCases(_ baseline: [String: Any]) throws -> [RawCase] {
        var cases: [RawCase] = []
        for input in baseline["rawCases"] as! [[String: Any]] {
            let width = input["width"] as! Int, height = input["height"] as! Int
            let rgba = expand(input["pixels"] as! [String: Any])
            cases.append(RawCase(id: input["id"] as! String, width: width, height: height,
                                 rgba: Pixels(rgba),
                                 prepared: prepared {
                                     try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: width, height: height,
                                                                                               rgba: rgba))
                                 },
                                 analyzed: analyzed(rgba: rgba, width: width, height: height)))
        }
        return cases
    }

    private func analyzed(rgba: [UInt8], width: Int, height: Int) -> Analyzed {
        do {
            switch try C64ImageImportAnalyzer.analyze(rgba: rgba, width: width, height: height) {
            case .alreadyCanonical(let image):
                return Analyzed(canonicalIndicesSHA256: sha256(image.indices))
            case .needsMapping(let proposal):
                var result = Analyzed(sourceColors: proposal.sourceColors.map(hex),
                                      targets: proposal.proposedMappings.map { Int($0.targetIndex) },
                                      hasC64Colors: proposal.hasC64Colors,
                                      largestDistance: proposal.largestProposedColorDistance,
                                      targetPalette: proposal.proposedTargetPalette.map(hex))
                do { result.acceptedIndicesSHA256 = sha256(try proposal.acceptedImage().indices) }
                catch { result.acceptedError = code(error) }
                return result
            }
        } catch {
            return Analyzed(error: code(error))
        }
    }

    // MARK: PNG files

    private func pngCases() throws -> [PNGCase] {
        let manager = FileManager.default
        var paths: [String] = []
        for directory in ["Tests/CRTDisplayKitTests/Resources/ImageImportBaseline/v1/png",
                          "Tests/CRTDisplayKitTests/Resources/PaletteMappings", "Examples"] {
            let names = try manager.contentsOfDirectory(atPath: Self.repository.appendingPathComponent(directory).path)
            paths += names.filter { $0.hasSuffix(".png") }.sorted().map { directory + "/" + $0 }
        }
        return try paths.map { path in
            let data = try Data(contentsOf: Self.repository.appendingPathComponent(path))
            var result = PNGCase(path: path, metadata: metadata(data),
                                 prepared: prepared { try C64ImageImportPreparation.prepare(data: data) },
                                 c64Art: "")
            do {
                let decoded = try C64NativeImageConversion.decode(data)
                result.decodedWidth = decoded.width
                result.decodedHeight = decoded.height
                result.decodedSHA256 = sha256(decoded.rgba)
                if decoded.width * decoded.height <= 4096 {
                    result.decodedRGBA = Pixels(decoded.rgba)
                }
            } catch {
                result.decodeError = code(error)
            }
            do {
                result.c64Art = try C64ImageImportPreparation.prepareC64Art(data: data) == nil ? "rgb" : "c64"
            } catch {
                result.c64Art = code(error)
            }
            return result
        }
    }

    private func metadata(_ data: Data) -> Metadata {
        do {
            let metadata = try C64PNGMetadata.read(from: data)
            let layout: String? = switch metadata.canonicalPaletteLayout {
            case .sixteenColors: "sixteenColors"
            case .sixteenColorsAndTransparency: "sixteenColorsAndTransparency"
            case nil: nil
            }
            return Metadata(width: metadata.width, height: metadata.height, bitDepth: Int(metadata.bitDepth),
                            colorType: Int(metadata.colorType.rawValue), interlaceMethod: Int(metadata.interlaceMethod),
                            palette: metadata.palette?.map(hex),
                            transparency: metadata.transparencyBytes.map(hexBytes),
                            canonicalLayout: layout,
                            hasPartialPaletteTransparency: metadata.hasPartialPaletteTransparency)
        } catch {
            return Metadata(error: code(error))
        }
    }

    // MARK: Colors

    private func colorCases(_ random: inout Generator) throws -> [ColorCase] {
        var cases: [ColorCase] = []
        func add(_ id: String, _ colors: [C64RGBColor], palette: [C64RGBColor]? = nil) {
            let metadata = palette.map {
                C64PNGMetadata(width: colors.count, height: 1, bitDepth: 8, colorType: .indexed, interlaceMethod: 0,
                               palette: $0, transparencyBytes: nil)
            }
            let rgba: [UInt8] = colors.flatMap { [$0.r, $0.g, $0.b, 255] }
            cases.append(ColorCase(id: id, colors: colors.map(hex), palette: palette?.map(hex), prepared: prepared {
                try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: colors.count, height: 1, rgba: rgba),
                                                      metadata: metadata)
            }))
        }
        func constrained(_ id: String, _ colors: [C64RGBColor], _ targets: [UInt8]) {
            let mappings = C64ImageImportAnalyzer.proposedMappings(for: colors, targetIndices: targets)
            cases.append(ColorCase(id: id, colors: colors.map(hex), targetIndices: targets.map(Int.init),
                                   targets: mappings.map { Int($0.targetIndex) }))
        }

        let catalog = C64KnownPaletteData.palettes.map { palette in
            (palette.id, palette.mappings.sorted { $0.value < $1.value }.map(\.key))
        }
        for (id, colors) in catalog {
            add("\(id) in index order", colors)
            add("\(id) reversed", colors.reversed())
            add("\(id) shuffled", random.shuffled(colors))
            for size in Set([1, 2, 5, 9, colors.count - 1]).sorted() where size > 0 && size < colors.count {
                add("\(id) \(size) of them", Array(random.shuffled(colors).prefix(size)))
            }
            add("\(id) drifted", unique(colors.map { random.drifted($0, by: 6) }))
            let drifted = unique(random.shuffled(colors).map { random.drifted($0, by: 2) })
            add("\(id) drifted under its palette", drifted, palette: colors)
            add("\(id) subset under its padded palette", Array(drifted.prefix(4)),
                palette: colors + Array(repeating: C64RGBColor(r: 0, g: 0, b: 0), count: 16))
            add("\(id) far from its palette", unique(colors.map { random.drifted($0, by: 9) }), palette: colors)
        }
        let canonical = C64ImageImportAnalyzer.canonicalPalette
        add("canonical under a shuffled palette", canonical, palette: random.shuffled(canonical))
        add("canonical under a partial palette", random.shuffled(canonical), palette: Array(canonical.prefix(6)))
        // Two palette entries the same distance from a color, which association refuses.
        add("tied palette entries", [C64RGBColor(r: 10, g: 10, b: 10)],
            palette: [C64RGBColor(r: 8, g: 10, b: 10), C64RGBColor(r: 12, g: 10, b: 10)])
        add("palette with repeated entries", [C64RGBColor(r: 0x8d, g: 0x79, b: 0), C64RGBColor(r: 0xff, g: 0xff, b: 0xff)],
            palette: [C64RGBColor(r: 0x8d, g: 0x79, b: 0), C64RGBColor(r: 0x8d, g: 0x79, b: 0),
                      C64RGBColor(r: 0xff, g: 0xff, b: 0xff)])

        let machines: [(String, [UInt32])] = [
            ("ega", [0x000000, 0x0000aa, 0x00aa00, 0x00aaaa, 0xaa0000, 0xaa00aa, 0xaa5500, 0xaaaaaa,
                     0x555555, 0x5555ff, 0x55ff55, 0x55ffff, 0xff5555, 0xff55ff, 0xffff55, 0xffffff]),
            ("pico-8", [0x000000, 0x1d2b53, 0x7e2553, 0x008751, 0xab5236, 0x5f574f, 0xc2c3c7, 0xfff1e8,
                        0xff004d, 0xffa300, 0xffec27, 0x00e436, 0x29adff, 0x83769c, 0xff77a8, 0xffccaa]),
            ("zx-spectrum", [0x000000, 0x0000d7, 0xd70000, 0xd700d7, 0x00d700, 0x00d7d7, 0xd7d700, 0xd7d7d7,
                             0x0000ff, 0xff0000, 0xff00ff, 0x00ff00, 0x00ffff, 0xffff00, 0xffffff]),
            ("cga", [0x000000, 0x55ffff, 0xff55ff, 0xffffff]),
            ("game-boy", [0x0f380f, 0x306230, 0x8bac0f, 0x9bbc0f]),
            ("black and white", [0x000000, 0xffffff]),
            ("four grays", [0x000000, 0x555555, 0xaaaaaa, 0xffffff]),
        ]
        for (id, values) in machines {
            add(id, values.map { C64RGBColor(r: UInt8($0 >> 16), g: UInt8($0 >> 8 & 0xff), b: UInt8($0 & 0xff)) })
        }
        add("canonical near", unique(canonical.map { random.drifted($0, by: 10) }))
        for index in 0..<120 {
            let count = 1 + random.next(16)
            add("random \(index)", unique((0..<count).map { _ in random.color() }))
        }
        for index in 0..<40 {
            let targets = Array(random.shuffled((0..<16).map(UInt8.init)).prefix(1 + random.next(16))).sorted()
            let colors: [C64RGBColor]
            if index.isMultiple(of: 2) {
                let (_, palette) = catalog[random.next(catalog.count)]
                colors = Array(random.shuffled(palette).prefix(1 + random.next(targets.count)))
            } else {
                colors = unique((0..<(1 + random.next(targets.count))).map { _ in random.color() })
            }
            constrained("constrained \(index)", colors, targets)
        }
        return cases
    }

    // MARK: Mapping states

    private func stateCases(_ random: inout Generator) throws -> [StateCase] {
        var cases: [StateCase] = []
        let red = C64RGBColor(r: 0x7c, g: 0x2d, b: 0x34), white = C64RGBColor(r: 0xf8, g: 0xf8, b: 0xf8)
        let invalid: [(String, [C64RGBColor], [C64SourceColorMapping])] = [
            ("no colors", [], []),
            ("seventeen colors", (0..<17).map { C64RGBColor(r: UInt8($0), g: 0, b: 0) }, []),
            ("repeated color", [red, red], [C64SourceColorMapping(sourceColor: red, targetIndex: 2)]),
            ("unmapped color", [red, white], [C64SourceColorMapping(sourceColor: red, targetIndex: 2)]),
            ("foreign color", [red], [C64SourceColorMapping(sourceColor: red, targetIndex: 2),
                                      C64SourceColorMapping(sourceColor: white, targetIndex: 1)]),
            ("index 16", [red], [C64SourceColorMapping(sourceColor: red, targetIndex: 16)]),
            ("shared index", [red, white], [C64SourceColorMapping(sourceColor: red, targetIndex: 1),
                                            C64SourceColorMapping(sourceColor: white, targetIndex: 1)]),
            ("mapped twice", [red], [C64SourceColorMapping(sourceColor: red, targetIndex: 2),
                                     C64SourceColorMapping(sourceColor: red, targetIndex: 3)]),
        ]
        for (id, colors, mappings) in invalid {
            var result = StateCase(id: id, colors: colors.map(hex), mappings: mappings.map(Mapping.init), steps: [])
            do { _ = try C64PaletteMappingState(sourceColors: colors, mappings: mappings) }
            catch { result.error = code(error) }
            cases.append(result)
        }

        let catalog = C64KnownPaletteData.palettes.map { $0.mappings.sorted { $0.value < $1.value }.map(\.key) }
        for index in 0..<30 {
            let colors = index.isMultiple(of: 3)
                ? unique((0..<(2 + random.next(15))).map { _ in random.color() })
                : Array(random.shuffled(catalog[random.next(catalog.count)]).prefix(2 + random.next(15)))
            let rgba: [UInt8] = colors.flatMap { [$0.r, $0.g, $0.b, 255] }
            let prepared = try C64ImageImportPreparation.prepare(C64DecodedRGBAImage(width: colors.count, height: 1,
                                                                                    rgba: rgba))
            let initial = prepared.mappingProposal.proposedMappings
            var state = try C64PaletteMappingState(sourceColors: prepared.sourceColors, mappings: initial)
            var result = StateCase(id: "edits \(index)", colors: prepared.sourceColors.map(hex),
                                   mappings: initial.map(Mapping.init), steps: [])
            for _ in 0..<12 {
                let operation = random.operation(colors: prepared.sourceColors)
                var step = Step(operation: operation)
                do {
                    try operation.apply(to: &state)
                } catch {
                    step.error = code(error)
                }
                step.targets = state.mappings.map { Int($0.targetIndex) }
                step.unused = state.unusedTargetIndices.map(Int.init)
                result.steps.append(step)
            }
            let accepted = try prepared.accept(using: state)
            result.accepted = summary(accepted)
            result.usesProposedMapping = accepted.usesProposedMapping
            cases.append(result)
        }
        return cases
    }

    // MARK: Related phases

    private func phaseCases(_ baseline: [String: Any], _ random: inout Generator) throws -> [PhaseCase] {
        var cases: [PhaseCase] = []
        func add(_ id: String, width: Int, height: Int, secondWidth: Int? = nil, first: [UInt8], second: [UInt8],
                 evenColumnPhase: C64PhaseRole, random: inout Generator) {
            var result = PhaseCase(id: id, width: width, height: height, secondWidth: secondWidth,
                                   first: Pixels(first), second: Pixels(second),
                                   evenColumnPhase: evenColumnPhase == .phaseA ? "phaseA" : "phaseB")
            do {
                let a = try C64DecodedRGBAImage(width: width, height: height, rgba: first)
                let b = try C64DecodedRGBAImage(width: secondWidth ?? width, height: height, rgba: second)
                result.firstBias = C64RelatedPhasePreparation.evenColumnPairingBias(a)
                result.secondBias = C64RelatedPhasePreparation.evenColumnPairingBias(b)
                result.evenColumnPhaseIndex = C64RelatedPhasePreparation.evenColumnPhaseIndex(a, b)
                do {
                    let intent = try C64RelatedPhasePreparation.reconstructIntent(evenColumns: a, oddColumns: b)
                    result.reconstructedSHA256 = sha256(intent.rgba)
                } catch {
                    result.reconstructedError = code(error)
                }
                let phaseA = try C64ImageImportPreparation.prepare(a)
                let phaseB = try C64ImageImportPreparation.prepare(b)
                result.operations = []
                result.pair = phasePair(operations: &result.operations!, random: &random) {
                    try C64RelatedPhasePreparation.prepare(phaseA: phaseA, phaseB: phaseB,
                                                           evenColumnPhase: evenColumnPhase)
                }
                result.matching = phasePair(operations: &result.operations!, random: &random) {
                    try C64RelatedPhasePreparation.prepareMatchingPalettes(phaseA: phaseA, phaseB: phaseB,
                                                                           evenColumnPhase: evenColumnPhase)
                }
            } catch {
                result.error = code(error)
            }
            cases.append(result)
        }

        for input in baseline["phaseCases"] as! [[String: Any]] {
            let width = input["width"] as! Int, height = input["height"] as! Int
            add(input["id"] as! String, width: width, height: height, secondWidth: input["secondWidth"] as? Int,
                first: expand(input["first"] as! [String: Any]), second: expand(input["second"] as! [String: Any]),
                evenColumnPhase: .phaseB, random: &random)
        }
        let clear: [UInt8] = [0, 0, 0, 0]
        for index in 0..<24 {
            let width = 3 + random.next(14), height = 1 + random.next(4)
            let shared = unique((0..<(1 + random.next(6))).map { _ in random.color() })
            let matching = index % 4 == 3
            let firstColors = shared + (matching ? [] : unique((0..<random.next(4)).map { _ in random.color() }))
            let secondColors = matching ? random.shuffled(shared)
                : shared + unique((0..<random.next(4)).map { _ in random.color() })
            func pixels(_ colors: [C64RGBColor], _ random: inout Generator) -> [UInt8] {
                // Every color appears, then runs of random colors and some clear pixels.
                var result: [UInt8] = colors.prefix(width * height).flatMap { [$0.r, $0.g, $0.b, 255] }
                while result.count < width * height * 4 {
                    if random.next(10) == 0 {
                        result += clear
                    } else {
                        let color = colors[random.next(colors.count)]
                        for _ in 0..<min(1 + random.next(3), width * height - result.count / 4) {
                            result += [color.r, color.g, color.b, 255]
                        }
                    }
                }
                return result
            }
            add("random \(index)", width: width, height: height, first: pixels(firstColors, &random),
                second: pixels(secondColors, &random), evenColumnPhase: index % 3 == 1 ? .phaseA : .phaseB,
                random: &random)
        }
        let many = (0..<10).map { C64RGBColor(r: UInt8($0 * 20), g: 40, b: 90) }
        let others = (0..<10).map { C64RGBColor(r: 30, g: UInt8($0 * 20), b: 200) }
        add("seventeen colors in all", width: 10, height: 1, first: many.flatMap { [$0.r, $0.g, $0.b, 255] as [UInt8] },
            second: others.flatMap { [$0.r, $0.g, $0.b, 255] as [UInt8] }, evenColumnPhase: .phaseB, random: &random)
        return cases
    }

    private func phasePair(operations: inout [Operation], random: inout Generator,
                           _ prepare: () throws -> C64PreparedRelatedPhases) -> PhasePair {
        do {
            let pair = try prepare()
            var result = PhasePair(intent: summary(pair.intent), phaseOnlyColors: pair.phaseOnlyColors.map(hex))
            var state = try pair.intent.makeMappingState()
            // The edits are drawn once and apply to both pairs, whose intents share their colors.
            if operations.isEmpty {
                operations = (0..<3).map { _ in random.validOperation(colors: pair.intent.sourceColors) }
            }
            for operation in operations {
                try operation.apply(to: &state)
            }
            do {
                let accepted = try pair.accept(using: state)
                result.shared = accepted.sharedMappings.map(Mapping.init)
                result.phaseOnly = accepted.phaseOnlyMappings.map(Mapping.init)
                result.intentIndicesSHA256 = sha256(accepted.intent.indexedImage.indices)
                result.phaseAIndicesSHA256 = sha256(accepted.phaseA.indexedImage.indices)
                result.phaseBIndicesSHA256 = sha256(accepted.phaseB.indexedImage.indices)
            } catch {
                result.acceptError = code(error)
            }
            return result
        } catch {
            return PhasePair(error: code(error))
        }
    }

    // MARK: Summaries

    private func prepared(_ prepare: () throws -> C64PreparedImageImport) -> Prepared {
        do { return summary(try prepare()) } catch { return Prepared(error: code(error)) }
    }

    private func summary(_ prepared: C64PreparedImageImport) -> Prepared {
        let proposal = prepared.mappingProposal
        let recognition = prepared.sourcePaletteRecognition
        var result = Prepared(status: prepared.status == .alreadyCanonical ? "alreadyCanonical" : "needsMapping",
                              sourceColors: prepared.sourceColors.map(hex),
                              targets: proposal.proposedMappings.map { Int($0.targetIndex) },
                              recognition: [recognition.kind.rawValue] + recognition.paletteIDs,
                              hasC64Colors: prepared.hasC64Colors,
                              largestDistance: proposal.largestProposedColorDistance,
                              targetPalette: proposal.proposedTargetPalette.map(hex))
        do { result.accepted = summary(try prepared.accept()) }
        catch { result.accepted = Accepted(error: code(error)) }
        return result
    }

    private func summary(_ accepted: C64AcceptedImageImport) -> Accepted {
        var result = Accepted(indicesSHA256: sha256(accepted.indexedImage.indices),
                              transparentPixels: accepted.transparentPixelMask.filter { $0 }.count,
                              usedIndices: accepted.usedCanonicalIndices.map(Int.init),
                              unusedIndices: accepted.unusedCanonicalIndices.map(Int.init))
        do {
            result.previewSHA256 = sha256(try accepted.canonicalPreview().rgba)
            result.png = indexedPNG(try accepted.indexedPNGData())
        } catch {
            result.error = code(error)
        }
        return result
    }

    /// The chunks of an indexed PNG the encoder wrote, and its inflated scanlines.
    private func indexedPNG(_ data: Data) -> IndexedPNG {
        let bytes = [UInt8](data)
        var chunks: [String: [UInt8]] = [:]
        var imageData: [UInt8] = []
        var offset = 8
        while offset + 8 <= bytes.count {
            let length = bytes[offset..<(offset + 4)].reduce(0) { $0 << 8 | Int($1) }
            let type = String(decoding: bytes[(offset + 4)..<(offset + 8)], as: UTF8.self)
            let payload = Array(bytes[(offset + 8)..<(offset + 8 + length)])
            if type == "IDAT" { imageData += payload } else { chunks[type] = payload }
            offset += 12 + length
        }
        let header = chunks["IHDR"]!
        let width = header[0..<4].reduce(0) { $0 << 8 | Int($1) }, height = header[4..<8].reduce(0) { $0 << 8 | Int($1) }
        let rowBytes = header[8] == 4 ? (width + 1) / 2 : width
        let capacity = height * (1 + rowBytes)
        var scanlines = [UInt8](repeating: 0, count: capacity)
        // A zlib stream: a two-byte header, raw deflate, and an Adler-32 trailer.
        let deflated = Array(imageData[2..<(imageData.count - 4)])
        let count = compression_decode_buffer(&scanlines, capacity, deflated, deflated.count, nil, COMPRESSION_ZLIB)
        precondition(count == capacity, "the indexed PNG's scanlines did not inflate")
        return IndexedPNG(header: hexBytes(header), palette: hexBytes(chunks["PLTE"]!),
                          transparency: chunks["tRNS"].map(hexBytes), scanlinesSHA256: sha256(scanlines))
    }

    // MARK: Helpers

    private func expand(_ value: [String: Any]) -> [UInt8] {
        let palette = value["colors"] as! [[Int]], runs = value["runs"] as! [[Int]]
        return runs.flatMap { run -> [UInt8] in
            Array(repeating: palette[run[0]].map(UInt8.init), count: run[1]).flatMap { $0 }
        }
    }

    private func unique(_ colors: [C64RGBColor]) -> [C64RGBColor] {
        var seen = Set<C64RGBColor>()
        return colors.filter { seen.insert($0).inserted }
    }

    private func sha256(_ bytes: [UInt8]) -> String {
        SHA256.hash(data: bytes).map { String(format: "%02x", $0) }.joined()
    }

    private func code(_ error: Error) -> String {
        switch error {
        case let error as C64ImagePreparationError:
            switch error {
            case .invalidDimensions: return "invalidDimensions"
            case .dimensionOverflow: return "dimensionOverflow"
            case .invalidRGBACount: return "invalidRGBACount"
            case .invalidLimits: return "invalidLimits"
            case .imageTooLarge: return "imageTooLarge"
            case .invalidDiagnosticColorLimit: return "invalidDiagnosticColorLimit"
            case .unreadableImage: return "unreadableImage"
            case .invalidImageExtent: return "invalidImageExtent"
            case .malformedPNG(let png): return "malformedPNG " + code(png)
            case .noVisiblePixels: return "noVisiblePixels"
            case .partiallyTransparentPixel(let alpha): return "partiallyTransparentPixel \(alpha)"
            case .tooManyColors(.exact(let count), _): return "tooManyColors \(count)"
            case .tooManyColors(.exceeds(let limit), _): return "tooManyColors >\(limit)"
            case .imageConversionFailed: return "imageConversionFailed"
            case .invalidPremultipliedPixel: return "invalidPremultipliedPixel"
            }
        case let error as C64ImageImportError:
            switch error {
            case .invalidDimensions: return "invalidDimensions"
            case .invalidRGBACount: return "invalidRGBACount"
            case .noPixels: return "noVisiblePixels"
            case .tooManyColors(let count, _): return "tooManyColors \(count)"
            case .partiallyTransparentPixel(let alpha): return "partiallyTransparentPixel \(alpha)"
            case .missingSourceColor(let color): return "missingSourceColor " + hex(color)
            case .duplicateSourceColor(let color): return "duplicateSourceColor " + hex(color)
            case .duplicateTargetIndex(let index): return "duplicateTargetIndex \(index)"
            case .invalidTargetIndex(let index): return "invalidTargetIndex \(index)"
            }
        case let error as C64PNGMetadataError:
            switch error {
            case .invalidSignature: return "invalidSignature"
            case .truncatedChunk: return "truncatedChunk"
            case .invalidChunkType: return "invalidChunkType"
            case .invalidChunkOrder(let type): return "invalidChunkOrder " + type
            case .invalidChunkChecksum(let type): return "invalidChunkChecksum " + type
            case .invalidHeader: return "invalidHeader"
            case .invalidPalette: return "invalidPalette"
            case .invalidTransparency: return "invalidTransparency"
            case .missingImageData: return "missingImageData"
            case .missingEnd: return "missingEnd"
            case .unsupportedCriticalChunk(let type): return "unsupportedCriticalChunk " + type
            }
        case let error as C64RelatedPhaseError:
            switch error {
            case .mismatchedDimensions: return "mismatchedDimensions"
            case .incompatiblePixelFormat: return "incompatiblePixelFormat"
            case .mismatchedPalettes: return "mismatchedPalettes"
            case .tooManySourceColors(let count, _): return "tooManyColors \(count)"
            }
        default:
            return "unexpected \(error)"
        }
    }
}

private func hex(_ color: C64RGBColor) -> String {
    String(format: "%02x%02x%02x", color.r, color.g, color.b)
}

private func hexBytes(_ bytes: [UInt8]) -> String {
    bytes.map { String(format: "%02x", $0) }.joined()
}

private func rgb(_ hex: String) -> C64RGBColor {
    let value = UInt32(hex, radix: 16)!
    return C64RGBColor(r: UInt8(value >> 16), g: UInt8(value >> 8 & 0xff), b: UInt8(value & 0xff))
}

/// SplitMix64, so that the vectors are the same on every run.
private struct Generator {
    var state: UInt64

    init(seed: UInt64) { state = seed }

    mutating func next() -> UInt64 {
        state &+= 0x9E37_79B9_7F4A_7C15
        var z = state
        z = (z ^ (z >> 30)) &* 0xBF58_476D_1CE4_E5B9
        z = (z ^ (z >> 27)) &* 0x94D0_49BB_1331_11EB
        return z ^ (z >> 31)
    }

    /// A number below `bound`.
    mutating func next(_ bound: Int) -> Int { Int(next() % UInt64(bound)) }

    mutating func color() -> C64RGBColor {
        C64RGBColor(r: UInt8(next(256)), g: UInt8(next(256)), b: UInt8(next(256)))
    }

    mutating func drifted(_ color: C64RGBColor, by amount: Int) -> C64RGBColor {
        func channel(_ value: UInt8) -> UInt8 {
            UInt8(max(0, min(255, Int(value) + next(2 * amount + 1) - amount)))
        }
        return C64RGBColor(r: channel(color.r), g: channel(color.g), b: channel(color.b))
    }

    mutating func shuffled<T>(_ values: [T]) -> [T] {
        var result = values
        for index in stride(from: result.count - 1, to: 0, by: -1) {
            result.swapAt(index, next(index + 1))
        }
        return result
    }

    /// An edit, sometimes one the state refuses.
    mutating func operation(colors: [C64RGBColor]) -> Operation {
        let foreign = C64RGBColor(r: 1, g: 2, b: 3)
        func someColor(_ generator: inout Generator) -> C64RGBColor {
            generator.next(12) == 0 ? foreign : colors[generator.next(colors.count)]
        }
        switch next(10) {
        case 0..<5:
            return Operation(assign: Mapping(color: someColor(&self), index: next(17)))
        case 5..<8:
            return Operation(swap: [hex(someColor(&self)), hex(someColor(&self))])
        case 8:
            var targets = Array(shuffled(Array(0..<16)).prefix(colors.count))
            if next(4) == 0, targets.count > 1 { targets[1] = targets[0] }
            return Operation(replace: zip(colors, targets).map { Mapping(color: $0.0, index: $0.1) })
        default:
            return Operation(reset: true)
        }
    }

    /// An assignment or swap the state accepts.
    mutating func validOperation(colors: [C64RGBColor]) -> Operation {
        if next(2) == 0 {
            return Operation(assign: Mapping(color: colors[next(colors.count)], index: next(16)))
        }
        return Operation(swap: [hex(colors[next(colors.count)]), hex(colors[next(colors.count)])])
    }
}

// MARK: The file

private struct Vectors: Codable, Equatable {
    var description: String
    var rawCases: [RawCase]
    var pngCases: [PNGCase]
    var colorCases: [ColorCase]
    var stateCases: [StateCase]
    var phaseCases: [PhaseCase]
}

/// RGBA pixels as their distinct RGBA values and runs of `[value, count]`, rows top first.
private struct Pixels: Codable, Equatable {
    var colors: [[UInt8]]
    var runs: [[Int]]

    init(_ rgba: [UInt8]) {
        var index: [[UInt8]: Int] = [:]
        colors = []
        runs = []
        precondition(rgba.count.isMultiple(of: 4))
        for offset in stride(from: 0, to: rgba.count, by: 4) {
            let value = Array(rgba[offset..<(offset + 4)])
            let number = index[value] ?? {
                colors.append(value)
                index[value] = colors.count - 1
                return colors.count - 1
            }()
            if runs.last?[0] == number {
                runs[runs.count - 1][1] += 1
            } else {
                runs.append([number, 1])
            }
        }
    }
}

private struct RawCase: Codable, Equatable {
    var id: String
    var width: Int
    var height: Int
    var rgba: Pixels
    var prepared: Prepared
    var analyzed: Analyzed
}

private struct Prepared: Codable, Equatable {
    var error: String?
    var status: String?
    var sourceColors: [String]?
    var targets: [Int]?
    var recognition: [String]?
    var hasC64Colors: Bool?
    var largestDistance: Double?
    var targetPalette: [String]?
    var accepted: Accepted?
}

private struct Accepted: Codable, Equatable {
    var error: String?
    var indicesSHA256: String?
    var transparentPixels: Int?
    var usedIndices: [Int]?
    var unusedIndices: [Int]?
    var previewSHA256: String?
    var png: IndexedPNG?
}

private struct IndexedPNG: Codable, Equatable {
    var header: String
    var palette: String
    var transparency: String?
    var scanlinesSHA256: String
}

private struct Analyzed: Codable, Equatable {
    var error: String?
    var canonicalIndicesSHA256: String?
    var sourceColors: [String]?
    var targets: [Int]?
    var hasC64Colors: Bool?
    var largestDistance: Double?
    var targetPalette: [String]?
    var acceptedIndicesSHA256: String?
    var acceptedError: String?
}

private struct PNGCase: Codable, Equatable {
    var path: String
    var metadata: Metadata
    var decodedWidth: Int?
    var decodedHeight: Int?
    var decodedSHA256: String?
    var decodedRGBA: Pixels?
    var decodeError: String?
    var prepared: Prepared
    var c64Art: String

    init(path: String, metadata: Metadata, prepared: Prepared, c64Art: String) {
        self.path = path
        self.metadata = metadata
        self.prepared = prepared
        self.c64Art = c64Art
    }
}

private struct Metadata: Codable, Equatable {
    var error: String?
    var width: Int?
    var height: Int?
    var bitDepth: Int?
    var colorType: Int?
    var interlaceMethod: Int?
    var palette: [String]?
    var transparency: String?
    var canonicalLayout: String?
    var hasPartialPaletteTransparency: Bool?
}

private struct ColorCase: Codable, Equatable {
    var id: String
    var colors: [String]
    var palette: [String]?
    var prepared: Prepared?
    var targetIndices: [Int]?
    var targets: [Int]?
}

private struct Mapping: Codable, Equatable {
    var color: String
    var index: Int

    init(color: C64RGBColor, index: Int) {
        self.color = hex(color)
        self.index = index
    }

    init(_ mapping: C64SourceColorMapping) {
        self.init(color: mapping.sourceColor, index: Int(mapping.targetIndex))
    }

    var mapping: C64SourceColorMapping {
        C64SourceColorMapping(sourceColor: rgb(color), targetIndex: UInt8(index))
    }
}

private struct Operation: Codable, Equatable {
    var assign: Mapping?
    var swap: [String]?
    var replace: [Mapping]?
    var reset: Bool?

    func apply(to state: inout C64PaletteMappingState) throws {
        if let assign {
            try state.assign(rgb(assign.color), to: UInt8(assign.index))
        } else if let swap {
            try state.swap(rgb(swap[0]), with: rgb(swap[1]))
        } else if let replace {
            try state.replaceMappings(replace.map(\.mapping))
        } else {
            state.resetToInitialMappings()
        }
    }
}

private struct Step: Codable, Equatable {
    var operation: Operation
    var error: String?
    var targets: [Int]?
    var unused: [Int]?
}

private struct StateCase: Codable, Equatable {
    var id: String
    var colors: [String]
    var mappings: [Mapping]
    var error: String?
    var steps: [Step]
    var accepted: Accepted?
    var usesProposedMapping: Bool?
}

private struct PhasePair: Codable, Equatable {
    var error: String?
    var intent: Prepared?
    var phaseOnlyColors: [String]?
    var shared: [Mapping]?
    var phaseOnly: [Mapping]?
    var intentIndicesSHA256: String?
    var phaseAIndicesSHA256: String?
    var phaseBIndicesSHA256: String?
    var acceptError: String?
}

private struct PhaseCase: Codable, Equatable {
    var id: String
    var width: Int
    var height: Int
    var secondWidth: Int?
    var first: Pixels
    var second: Pixels
    var evenColumnPhase: String
    var error: String?
    var firstBias: Double?
    var secondBias: Double?
    var evenColumnPhaseIndex: Int?
    var reconstructedSHA256: String?
    var reconstructedError: String?
    var operations: [Operation]?
    var pair: PhasePair?
    var matching: PhasePair?
}

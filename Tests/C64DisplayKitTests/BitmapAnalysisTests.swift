import C64DisplayKit
import Foundation
import XCTest

final class BitmapAnalysisTests: XCTestCase {
    private func cells(_ colors: [[UInt8]], layout: C64BitmapCellLayout = .pairedPixels) -> C64IndexedImage {
        let width = colors.count * layout.cellWidth
        let pixelWidth = layout == .pairedPixels ? 2 : 1
        let indices = (0..<(width * 8)).map { offset -> UInt8 in
            let x = offset % width, y = offset / width
            let values = colors[x / layout.cellWidth]
            return values[(y * 4 + (x % layout.cellWidth) / pixelWidth) % values.count]
        }
        return C64IndexedImage(width: width, height: 8, indices: indices)
    }

    func testCellStatisticsCoverBothBitmapLimits() throws {
        let result = try C64BitmapAnalyzer.analyze(cells([[0], [0, 1], [0, 1, 2], [0, 1, 2, 3], [0, 1, 2, 3, 4]]))
        XCTAssertEqual(result.cells.map(\.colorCount), [1, 2, 3, 4, 5])
        XCTAssertEqual(result.cells[2].colorIndices, [0, 1, 2])
        XCTAssertEqual(result.maxColorsPerCell, 5)
        XCTAssertEqual(result.cellsOverHiresLimit, 3)
        XCTAssertEqual(result.totalHiresColorExcess, 6)
        XCTAssertEqual(result.cellsOverMulticolorLimit, 1)
        XCTAssertEqual(result.totalMulticolorColorExcess, 1)
        XCTAssertFalse(result.hasNonDoubleWidePixels)
        XCTAssertEqual(result.backgroundIncompatibleCellCount, 1)
        XCTAssertFalse(result.hasValidBackground)
        XCTAssertTrue(result.validBackgroundCandidates.isEmpty)
    }

    func testRegionExcludesBorderAndKeepsSourceCoordinates() throws {
        let artwork = cells([[11, 1, 2, 3], [11, 4, 5, 6]])
        let width = 23, height = 12
        var indices = [UInt8](repeating: 15, count: width * height)
        for y in 0..<8 {
            for x in 0..<16 { indices[(y + 1) * width + x + 3] = artwork.indices[y * 16 + x] }
        }
        let region = C64BitmapAnalysisRegion(x: 3, y: 1, width: 16, height: 8)
        let result = try C64BitmapAnalyzer.analyze(C64IndexedImage(width: width, height: height, indices: indices), region: region)
        XCTAssertEqual(result.cells.map(\.x), [3, 11])
        XCTAssertEqual(result.cells.map(\.y), [1, 1])
        XCTAssertTrue(result.cells.allSatisfy(\.isComplete))
        XCTAssertEqual(result.validBackgroundCandidates, [11])
        XCTAssertTrue(result.multicolorClashes.isEmpty)
        XCTAssertEqual(try JSONDecoder().decode(C64BitmapAnalysis.self, from: JSONEncoder().encode(result)), result)
    }

    func testClippingPreservesNegativeGridAndPairPhase() throws {
        let width = 12, height = 10
        var indices = (0..<(width * height)).map { UInt8((($0 % width + 1) / 2) % 3) }
        let region = C64BitmapAnalysisRegion(x: -3, y: -1, width: 16, height: 12)
        let result = try C64BitmapAnalyzer.analyze(C64IndexedImage(width: width, height: height, indices: indices), region: region)
        XCTAssertEqual(result.cells.map(\.x), [0, 5, 0, 5])
        XCTAssertEqual(result.cells.map(\.y), [0, 0, 7, 7])
        XCTAssertEqual(result.cells.map(\.width), [5, 7, 5, 7])
        XCTAssertEqual(result.cells.map(\.height), [7, 7, 3, 3])
        XCTAssertFalse(result.hasNonDoubleWidePixels)
        indices[2] = 2
        let split = try C64BitmapAnalyzer.analyze(C64IndexedImage(width: width, height: height, indices: indices), region: region)
        XCTAssertTrue(split.cells[0].splitPixels)
        XCTAssertFalse(split.cells[1].splitPixels)
    }

    func testCompleteCellsDetermineBackgroundDespiteClippedEdgeClash() throws {
        let indices = (0..<80).map { offset -> UInt8 in
            let x = offset % 10, y = offset / 10
            return x < 8 ? UInt8(x / 2) : UInt8(4 + (y % 4))
        }
        let result = try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 10, height: 8, indices: indices))
        XCTAssertTrue(result.hasValidBackground)
        XCTAssertEqual(result.backgroundCandidates, [0, 1, 2, 3])
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.multicolorClashes.count, 1)
        XCTAssertTrue(result.multicolorClashes[0].missingBackground)
        XCTAssertEqual(result.multicolorClashes[0].x, 8)
        XCTAssertEqual(result.multicolorClashes[0].width, 2)
    }

    func testBestGuessIsDistinctFromGloballyValidBackground() throws {
        let image = cells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [10, 11, 12, 13]])
        let result = try C64BitmapAnalyzer.analyze(image)
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.backgroundCandidates, [0])
        XCTAssertEqual(result.backgroundIncompatibleCellCount, 1)
        XCTAssertFalse(result.hasValidBackground)
        XCTAssertTrue(result.validBackgroundCandidates.isEmpty)
        XCTAssertTrue(result.multicolorClashes[0].missingBackground)
    }

    func testLogicalLayoutDoesNotImposePairingAndClippedOnlyImagesHaveEvidence() throws {
        let image = C64IndexedImage(width: 3, height: 2, indices: [3, 2, 3, 2, 3, 2])
        let result = try C64BitmapAnalyzer.analyze(image, layout: .logicalPixels)
        XCTAssertFalse(result.hasNonDoubleWidePixels)
        XCTAssertFalse(result.cells[0].isComplete)
        XCTAssertEqual(result.backgroundIndex, 2)
        XCTAssertEqual(result.validBackgroundCandidates, [2, 3])
        XCTAssertTrue(try C64BitmapAnalyzer.analyze(image).hasNonDoubleWidePixels)
    }

    func testInvalidRegionsAndImageStorageAreRejected() {
        let image = cells([[0]])
        for region in [
            C64BitmapAnalysisRegion(x: 0, y: 0, width: 0, height: 8),
            C64BitmapAnalysisRegion(x: 0, y: 0, width: 8, height: -1),
            C64BitmapAnalysisRegion(x: 8, y: 0, width: 8, height: 8),
            C64BitmapAnalysisRegion(x: -8, y: 0, width: 8, height: 8),
            C64BitmapAnalysisRegion(x: Int.max, y: 0, width: 8, height: 8),
            C64BitmapAnalysisRegion(x: 0, y: Int.max, width: 8, height: 8)
        ] {
            XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(image, region: region)) {
                XCTAssertEqual($0 as? C64BitmapAnalysisError, .invalidRegion)
            }
        }
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: Int.max, height: 2, indices: [])))
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 8, height: 8, indices: [0])))
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 1, height: 1, indices: [16])))
    }
}

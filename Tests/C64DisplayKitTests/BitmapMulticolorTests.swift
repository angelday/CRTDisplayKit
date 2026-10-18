import C64DisplayKit
import Foundation
import XCTest

final class BitmapMulticolorTests: XCTestCase {
    private func rowOfCells(_ colors: [[UInt8]], pixelWidth: Int = 1) -> C64IndexedImage {
        let width = colors.count * 4 * pixelWidth
        var indices = [UInt8](repeating: 0, count: width * 8)
        for (cell, values) in colors.enumerated() {
            for y in 0..<8 {
                for x in 0..<4 {
                    for half in 0..<pixelWidth {
                        indices[y * width + cell * 4 * pixelWidth + x * pixelWidth + half] = values[(y * 4 + x) % values.count]
                    }
                }
            }
        }
        return C64IndexedImage(width: width, height: 8, indices: indices)
    }

    func testDetectsSharedBackgroundFromCompleteCells() throws {
        let image = rowOfCells([[11, 1, 2, 3], [11, 4, 5, 6], [11, 7, 8, 9]])
        let result = try C64BitmapAnalyzer.analyze(image, layout: .logicalPixels)
        XCTAssertEqual(result.backgroundIndex, 11)
        XCTAssertEqual(result.backgroundCandidates, [11])
        XCTAssertTrue(result.multicolorClashes.isEmpty)
        XCTAssertEqual(result.layout.cellWidth, 4)
    }

    func testFifthColorMarksOnlyItsCellWithoutConfusingBackgroundDetection() throws {
        let image = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [0, 1, 2, 3, 4]])
        let result = try C64BitmapAnalyzer.analyze(image, layout: .logicalPixels)
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.multicolorClashes.count, 1)
        let cell = try XCTUnwrap(result.multicolorClashes.first)
        XCTAssertEqual(cell.x, 12)
        XCTAssertEqual(cell.colorCount, 5)
        XCTAssertTrue(cell.excessiveColors)
        XCTAssertFalse(cell.missingBackground)
        XCTAssertFalse(cell.splitPixels)
    }

    func testFourLocalColorsWithoutGlobalBackgroundAreAClash() throws {
        let image = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [10, 11, 12, 13]])
        let result = try C64BitmapAnalyzer.analyze(image, layout: .logicalPixels)
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.multicolorClashes.count, 1)
        XCTAssertTrue(result.multicolorClashes[0].missingBackground)
        XCTAssertFalse(result.multicolorClashes[0].excessiveColors)
        let repaired = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [0, 11, 12, 13]])
        XCTAssertTrue(try C64BitmapAnalyzer.analyze(repaired, layout: .logicalPixels).multicolorClashes.isEmpty)
    }

    func testPairedPixelsMustAgreeEvenWhenColorCountIsLegal() throws {
        let paired = rowOfCells([[0, 1, 2, 3]], pixelWidth: 2)
        XCTAssertTrue(try C64BitmapAnalyzer.analyze(paired).multicolorClashes.isEmpty)
        var indices = paired.indices
        indices[1] = 1
        let split = C64IndexedImage(width: paired.width, height: paired.height, indices: indices)
        let result = try C64BitmapAnalyzer.analyze(split)
        XCTAssertEqual(result.multicolorClashes.count, 1)
        XCTAssertTrue(result.multicolorClashes[0].splitPixels)
        XCTAssertFalse(result.multicolorClashes[0].excessiveColors)
        XCTAssertTrue(try C64BitmapAnalyzer.analyze(split, layout: .logicalPixels).multicolorClashes.isEmpty)
    }

    func testBackgroundTiesUsePixelFrequencyThenCanonicalIndex() throws {
        let frequent = rowOfCells([[0, 0, 0, 0, 0, 0, 1, 2]])
        let result = try C64BitmapAnalyzer.analyze(frequent, layout: .logicalPixels)
        XCTAssertEqual(result.backgroundCandidates, [0, 1, 2])
        XCTAssertEqual(result.backgroundIndex, 0)
        let tied = rowOfCells([[3, 2, 3, 2]])
        XCTAssertEqual(try C64BitmapAnalyzer.analyze(tied, layout: .logicalPixels).backgroundIndex, 2)
    }

    func testPartialEdgeCellsAreClippedAndRoundTripInJSON() throws {
        let indices = (0..<(7 * 9)).map { UInt8($0 % 5) }
        let result = try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 7, height: 9, indices: indices), layout: .logicalPixels)
        let edge = try XCTUnwrap(result.multicolorClashes.first { $0.x == 4 && $0.y == 0 })
        XCTAssertEqual(edge.width, 3)
        XCTAssertEqual(edge.height, 8)
        XCTAssertTrue(result.multicolorClashes.allSatisfy { $0.x + $0.width <= 7 && $0.y + $0.height <= 9 })
        XCTAssertEqual(try JSONDecoder().decode(C64BitmapAnalysis.self, from: JSONEncoder().encode(result)), result)
    }

    func testRejectsInvalidInputsWithoutIndexingTheirStorage() {
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 0, height: 8, indices: [])))
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: Int.max, height: 2, indices: [])))
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 4, height: 8, indices: [0])))
        XCTAssertThrowsError(try C64BitmapAnalyzer.analyze(C64IndexedImage(width: 1, height: 1, indices: [16])))
    }
}

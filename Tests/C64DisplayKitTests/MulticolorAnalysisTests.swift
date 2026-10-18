import C64DisplayKit
import Foundation
import XCTest

final class MulticolorAnalysisTests: XCTestCase {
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
        let result = try C64MulticolorAnalyzer.analyze(image, pixelWidth: 1)
        XCTAssertEqual(result.backgroundIndex, 11)
        XCTAssertEqual(result.backgroundCandidates, [11])
        XCTAssertTrue(result.clashes.isEmpty)
        XCTAssertEqual(result.cellWidth, 4)
    }

    func testFifthColorMarksOnlyItsCellWithoutConfusingBackgroundDetection() throws {
        let image = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [0, 1, 2, 3, 4]])
        let result = try C64MulticolorAnalyzer.analyze(image, pixelWidth: 1)
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.clashes.count, 1)
        let cell = try XCTUnwrap(result.clashes.first)
        XCTAssertEqual(cell.x, 12)
        XCTAssertEqual(cell.colorCount, 5)
        XCTAssertTrue(cell.excessiveColors)
        XCTAssertFalse(cell.missingBackground)
        XCTAssertFalse(cell.splitPixels)
    }

    func testFourLocalColorsWithoutGlobalBackgroundAreAClash() throws {
        let image = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [10, 11, 12, 13]])
        let result = try C64MulticolorAnalyzer.analyze(image, pixelWidth: 1)
        XCTAssertEqual(result.backgroundIndex, 0)
        XCTAssertEqual(result.clashes.count, 1)
        XCTAssertTrue(result.clashes[0].missingBackground)
        XCTAssertFalse(result.clashes[0].excessiveColors)
        let repaired = rowOfCells([[0, 1, 2, 3], [0, 4, 5, 6], [0, 7, 8, 9], [0, 11, 12, 13]])
        XCTAssertTrue(try C64MulticolorAnalyzer.analyze(repaired, pixelWidth: 1).clashes.isEmpty)
    }

    func testPairedPixelsMustAgreeEvenWhenColorCountIsLegal() throws {
        let paired = rowOfCells([[0, 1, 2, 3]], pixelWidth: 2)
        XCTAssertTrue(try C64MulticolorAnalyzer.analyze(paired).clashes.isEmpty)
        var indices = paired.indices
        indices[1] = 1
        let split = C64IndexedImage(width: paired.width, height: paired.height, indices: indices)
        let result = try C64MulticolorAnalyzer.analyze(split)
        XCTAssertEqual(result.clashes.count, 1)
        XCTAssertTrue(result.clashes[0].splitPixels)
        XCTAssertFalse(result.clashes[0].excessiveColors)
        XCTAssertTrue(try C64MulticolorAnalyzer.analyze(split, pixelWidth: 1).clashes.isEmpty)
    }

    func testBackgroundTiesUsePixelFrequencyThenCanonicalIndex() throws {
        let frequent = rowOfCells([[0, 0, 0, 0, 0, 0, 1, 2]])
        let result = try C64MulticolorAnalyzer.analyze(frequent, pixelWidth: 1)
        XCTAssertEqual(result.backgroundCandidates, [0, 1, 2])
        XCTAssertEqual(result.backgroundIndex, 0)
        let tied = rowOfCells([[3, 2, 3, 2]])
        XCTAssertEqual(try C64MulticolorAnalyzer.analyze(tied, pixelWidth: 1).backgroundIndex, 2)
    }

    func testPartialEdgeCellsAreClippedAndRoundTripInJSON() throws {
        let indices = (0..<(7 * 9)).map { UInt8($0 % 5) }
        let result = try C64MulticolorAnalyzer.analyze(C64IndexedImage(width: 7, height: 9, indices: indices), pixelWidth: 1)
        let edge = try XCTUnwrap(result.clashes.first { $0.x == 4 && $0.y == 0 })
        XCTAssertEqual(edge.width, 3)
        XCTAssertEqual(edge.height, 8)
        XCTAssertTrue(result.clashes.allSatisfy { $0.x + $0.width <= 7 && $0.y + $0.height <= 9 })
        XCTAssertEqual(try JSONDecoder().decode(C64MulticolorAnalysis.self, from: JSONEncoder().encode(result)), result)
    }

    func testRejectsInvalidInputsWithoutIndexingTheirStorage() {
        XCTAssertThrowsError(try C64MulticolorAnalyzer.analyze(C64IndexedImage(width: 0, height: 8, indices: [])))
        XCTAssertThrowsError(try C64MulticolorAnalyzer.analyze(C64IndexedImage(width: Int.max, height: 2, indices: [])))
        XCTAssertThrowsError(try C64MulticolorAnalyzer.analyze(C64IndexedImage(width: 4, height: 8, indices: [0])))
        XCTAssertThrowsError(try C64MulticolorAnalyzer.analyze(C64IndexedImage(width: 1, height: 1, indices: [16])))
        XCTAssertThrowsError(try C64MulticolorAnalyzer.analyze(rowOfCells([[0]]), pixelWidth: 3))
    }
}

import Foundation

/// Cell geometry in source pixels. Paired pixels represent double-width
/// multicolor pixels; logical pixels already represent one pixel per pair.
public enum C64BitmapCellLayout: String, Codable, Sendable {
    case logicalPixels
    case pairedPixels

    public var cellWidth: Int { self == .logicalPixels ? 4 : 8 }
    public var cellHeight: Int { 8 }
}

/// The requested analysis area. Its origin also anchors the cell grid.
/// Areas crossing the image edges are clipped without changing that phase.
public struct C64BitmapAnalysisRegion: Codable, Equatable, Sendable {
    public let x: Int
    public let y: Int
    public let width: Int
    public let height: Int

    public init(x: Int, y: Int, width: Int, height: Int) {
        self.x = x
        self.y = y
        self.width = width
        self.height = height
    }
}

public struct C64BitmapCellAnalysis: Codable, Equatable, Sendable {
    public let x: Int
    public let y: Int
    public let width: Int
    public let height: Int
    public let colorIndices: [UInt8]
    public let isComplete: Bool
    public let splitPixels: Bool

    public var colorCount: Int { colorIndices.count }
    public var hiresColorExcess: Int { max(0, colorCount - 2) }
    public var multicolorColorExcess: Int { max(0, colorCount - 4) }
}

public struct C64MulticolorClash: Codable, Equatable, Sendable {
    public let x: Int
    public let y: Int
    public let width: Int
    public let height: Int
    public let colorCount: Int
    public let excessiveColors: Bool
    public let missingBackground: Bool
    public let splitPixels: Bool
}

public struct C64BitmapAnalysis: Codable, Equatable, Sendable {
    public let width: Int
    public let height: Int
    public let region: C64BitmapAnalysisRegion
    public let layout: C64BitmapCellLayout
    public let cells: [C64BitmapCellAnalysis]
    /// Best estimate, including when no background satisfies all scoring cells.
    public let backgroundIndex: UInt8
    /// Equally best candidates before frequency/index tie-breaking.
    public let backgroundCandidates: [UInt8]
    /// Complete cells determine background compatibility when any exist;
    /// otherwise all clipped cells participate.
    public let backgroundIncompatibleCellCount: Int

    public var hasValidBackground: Bool { backgroundIncompatibleCellCount == 0 }
    public var validBackgroundCandidates: [UInt8] { hasValidBackground ? backgroundCandidates : [] }
    public var maxColorsPerCell: Int { cells.map(\.colorCount).max() ?? 0 }
    public var hasNonDoubleWidePixels: Bool { cells.contains { $0.splitPixels } }
    public var cellsOverHiresLimit: Int { cells.filter { $0.hiresColorExcess > 0 }.count }
    public var totalHiresColorExcess: Int { cells.reduce(0) { $0 + $1.hiresColorExcess } }
    public var cellsOverMulticolorLimit: Int { cells.filter { $0.multicolorColorExcess > 0 }.count }
    public var totalMulticolorColorExcess: Int { cells.reduce(0) { $0 + $1.multicolorColorExcess } }

    public var multicolorClashes: [C64MulticolorClash] {
        cells.compactMap { cell in
            let excessive = cell.multicolorColorExcess > 0
            let missing = cell.colorCount == 4 && !cell.colorIndices.contains(backgroundIndex)
            guard excessive || missing || cell.splitPixels else { return nil }
            return C64MulticolorClash(x: cell.x, y: cell.y, width: cell.width, height: cell.height,
                                      colorCount: cell.colorCount, excessiveColors: excessive,
                                      missingBackground: missing, splitPixels: cell.splitPixels)
        }
    }
}

public enum C64BitmapAnalysisError: Error, Equatable, CustomStringConvertible {
    case invalidRegion

    public var description: String {
        "bitmap analysis region must have positive dimensions, non-overflowing bounds, and intersect the image"
    }
}

public enum C64BitmapAnalyzer {
    /// Measures canonical pixel identities without inferring capture geometry,
    /// choosing document layers, or assigning a graphics-format label.
    public static func analyze(_ image: C64IndexedImage,
                               layout: C64BitmapCellLayout = .pairedPixels,
                               region requestedRegion: C64BitmapAnalysisRegion? = nil) throws -> C64BitmapAnalysis {
        guard image.width > 0, image.height > 0,
              !image.width.multipliedReportingOverflow(by: image.height).overflow else {
            throw C64DisplayRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        try image.validate()
        let region = requestedRegion ?? C64BitmapAnalysisRegion(x: 0, y: 0, width: image.width, height: image.height)
        let endX = region.x.addingReportingOverflow(region.width)
        let endY = region.y.addingReportingOverflow(region.height)
        guard region.width > 0, region.height > 0, !endX.overflow, !endY.overflow else {
            throw C64BitmapAnalysisError.invalidRegion
        }
        let left = max(0, region.x), top = max(0, region.y)
        let right = min(image.width, endX.partialValue), bottom = min(image.height, endY.partialValue)
        guard left < right, top < bottom else { throw C64BitmapAnalysisError.invalidRegion }
        let cellWidth = layout.cellWidth, cellHeight = layout.cellHeight
        // Compute grid phase using remainders, avoiding subtraction overflow for
        // an extreme off-image origin whose requested area still intersects.
        let firstX = left - ((left % cellWidth - region.x % cellWidth + cellWidth) % cellWidth)
        let firstY = top - ((top % cellHeight - region.y % cellHeight + cellHeight) % cellHeight)
        var cells: [C64BitmapCellAnalysis] = []
        var masks: [UInt16] = []
        var frequencies = [Int](repeating: 0, count: 16)
        for y in stride(from: firstY, to: bottom, by: cellHeight) {
            for x in stride(from: firstX, to: right, by: cellWidth) {
                let cellLeft = max(left, x), cellTop = max(top, y)
                let cellRight = x + min(cellWidth, right - x)
                let cellBottom = y + min(cellHeight, bottom - y)
                var mask: UInt16 = 0
                var splitPixels = false
                for row in cellTop..<cellBottom {
                    for column in cellLeft..<cellRight {
                        let index = image.indices[row * image.width + column]
                        mask |= UInt16(1) << index
                        frequencies[Int(index)] += 1
                        if layout == .pairedPixels, (column - x) % 2 == 0, column + 1 < cellRight,
                           index != image.indices[row * image.width + column + 1] {
                            splitPixels = true
                        }
                    }
                }
                let width = cellRight - cellLeft, height = cellBottom - cellTop
                cells.append(C64BitmapCellAnalysis(x: cellLeft, y: cellTop, width: width, height: height,
                    colorIndices: (0..<16).filter { mask & (UInt16(1) << $0) != 0 }.map(UInt8.init),
                    isComplete: width == cellWidth && height == cellHeight, splitPixels: splitPixels))
                masks.append(mask)
            }
        }
        let completeMasks = zip(cells, masks).filter { $0.0.isComplete }.map { $0.1 }
        let backgroundMasks = completeMasks.isEmpty ? masks : completeMasks
        let used = (0..<16).filter { frequencies[$0] > 0 }
        let costs = used.map { candidate in
            backgroundMasks.reduce(0) { count, mask in
                count + ((mask & ~(UInt16(1) << candidate)).nonzeroBitCount > 3 ? 1 : 0)
            }
        }
        let bestCost = costs.min()!
        let candidates = zip(used, costs).filter { $0.1 == bestCost }.map { $0.0 }
        let background = candidates.sorted {
            frequencies[$0] == frequencies[$1] ? $0 < $1 : frequencies[$0] > frequencies[$1]
        }.first!
        return C64BitmapAnalysis(width: image.width, height: image.height, region: region, layout: layout,
                                 cells: cells, backgroundIndex: UInt8(background),
                                 backgroundCandidates: candidates.map(UInt8.init),
                                 backgroundIncompatibleCellCount: bestCost)
    }
}

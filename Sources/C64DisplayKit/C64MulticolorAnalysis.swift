import Foundation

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

public struct C64MulticolorAnalysis: Codable, Equatable, Sendable {
    public let version: Int
    public let width: Int
    public let height: Int
    public let cellWidth: Int
    public let cellHeight: Int
    public let backgroundIndex: UInt8
    public let backgroundCandidates: [UInt8]
    public let clashes: [C64MulticolorClash]
}

public enum C64MulticolorAnalysisError: Error, Equatable, CustomStringConvertible {
    case unsupportedPixelWidth(Int)

    public var description: String {
        switch self {
        case .unsupportedPixelWidth(let width):
            return "multicolor pixel width must be 1 (logical pixels) or 2 (paired pixels), got \(width)"
        }
    }
}

public enum C64MulticolorAnalyzer {
    /// Uses canonical identities before calibration or CRT filtering. Logical
    /// pixels use 4x8 cells; paired pixels use 8x8 cells and require equal pairs.
    public static func analyze(_ image: C64IndexedImage, pixelWidth: Int = 2) throws -> C64MulticolorAnalysis {
        guard pixelWidth == 1 || pixelWidth == 2 else {
            throw C64MulticolorAnalysisError.unsupportedPixelWidth(pixelWidth)
        }
        guard image.width > 0, image.height > 0,
              !image.width.multipliedReportingOverflow(by: image.height).overflow else {
            throw C64DisplayRendererError.invalidDimensions(width: image.width, height: image.height)
        }
        try image.validate()
        let cellWidth = 4 * pixelWidth
        struct Cell {
            let x: Int, y: Int, width: Int, height: Int
            let mask: UInt16
            let splitPixels: Bool
        }
        var cells: [Cell] = []
        var frequencies = [Int](repeating: 0, count: 16)
        for y in stride(from: 0, to: image.height, by: 8) {
            for x in stride(from: 0, to: image.width, by: cellWidth) {
                let width = min(cellWidth, image.width - x)
                let height = min(8, image.height - y)
                var mask: UInt16 = 0
                var splitPixels = false
                for row in y..<(y + height) {
                    for column in x..<(x + width) {
                        let index = image.indices[row * image.width + column]
                        mask |= UInt16(1) << index
                        frequencies[Int(index)] += 1
                        if pixelWidth == 2, (column - x) % 2 == 0, column + 1 < x + width,
                           index != image.indices[row * image.width + column + 1] {
                            splitPixels = true
                        }
                    }
                }
                cells.append(Cell(x: x, y: y, width: width, height: height, mask: mask, splitPixels: splitPixels))
            }
        }
        // A background is valid when removing it leaves at most three local
        // colors. With clashes present, choose the candidates breaking the
        // fewest cells. Complete cells determine the background when available.
        let complete = cells.filter { $0.width == cellWidth && $0.height == 8 }
        let backgroundCells = complete.isEmpty ? cells : complete
        let used = (0..<16).filter { frequencies[$0] > 0 }
        let costs = used.map { candidate in
            backgroundCells.reduce(0) { count, cell in
                count + ((cell.mask & ~(UInt16(1) << candidate)).nonzeroBitCount > 3 ? 1 : 0)
            }
        }
        let bestCost = costs.min()!
        let candidates = zip(used, costs).filter { $0.1 == bestCost }.map { $0.0 }
        let background = candidates.sorted {
            frequencies[$0] == frequencies[$1] ? $0 < $1 : frequencies[$0] > frequencies[$1]
        }.first!
        let backgroundMask = UInt16(1) << background
        let clashes = cells.compactMap { cell -> C64MulticolorClash? in
            let count = cell.mask.nonzeroBitCount
            let excessive = count > 4
            let missing = count == 4 && cell.mask & backgroundMask == 0
            guard excessive || missing || cell.splitPixels else { return nil }
            return C64MulticolorClash(x: cell.x, y: cell.y, width: cell.width, height: cell.height,
                                      colorCount: count, excessiveColors: excessive,
                                      missingBackground: missing, splitPixels: cell.splitPixels)
        }
        return C64MulticolorAnalysis(version: 1, width: image.width, height: image.height,
                                     cellWidth: cellWidth, cellHeight: 8,
                                     backgroundIndex: UInt8(background),
                                     backgroundCandidates: candidates.map(UInt8.init), clashes: clashes)
    }
}

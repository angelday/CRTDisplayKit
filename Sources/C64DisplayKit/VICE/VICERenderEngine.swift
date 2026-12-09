import Foundation

/// Renders frames with VICE's VIC-II PAL CRT model at VICE's double size: each source pixel becomes two output
/// columns, and each source line a picture row followed by a between-line row.
enum VICERenderEngine {
    /// Renders with the settings' VIC-II model.
    static func render(_ frame: VICEFrame, settings: C64VICESettings) -> C64RenderedImage {
        render(frame, tables: VICETables(settings: settings, model: settings.model), uOnlyDelayLine: settings.uOnlyDelayLine)
    }

    static func render(_ frame: VICEFrame, tables: VICETables, uOnlyDelayLine: Bool) -> C64RenderedImage {
        render(DrawBuffer(frame), tables: tables, uOnlyDelayLine: uOnlyDelayLine)
    }

    /// Renders a full-color picture, whose pixels enter the filter as `VICEFullColor` describes, on the raster
    /// lines an indexed image of its size would lie on.
    static func render(_ picture: C64FullColorImage, settings: C64VICESettings) -> C64RenderedImage {
        let frame = VICEFullColor.entries(of: picture)
        let buffer = DrawBuffer(width: picture.width, height: picture.height,
                                firstRasterLine: VICEFrame.firstRasterLine(width: picture.width,
                                                                           height: picture.height),
                                entries: frame.entries)
        return render(buffer, tables: VICETables(settings: settings, fullColor: frame.colors),
                      uOnlyDelayLine: settings.uOnlyDelayLine)
    }

    private static func render(_ buffer: DrawBuffer, tables: VICETables, uOnlyDelayLine: Bool) -> C64RenderedImage {
        let frame = buffer
        let outputWidth = 2 * frame.width
        let outputHeight = 2 * frame.height
        var rgba = [UInt8](repeating: 255, count: outputWidth * outputHeight * 4)

        // Row 0's previous-row sums come from the raster line above the frame, with that line's parity. On the
        // first raster line there is none, and they come from row 0 itself.
        let rowAbove = frame.firstRasterLine > 0 ? -1 : 0
        var previousSums = ChromaSums(buffer, row: rowAbove, odd: frame.isOddRow(-1), tables: tables)

        var current = ChannelRow.empty
        for y in 0...frame.height {
            let next: ChannelRow
            if y < frame.height {
                let odd = frame.isOddRow(y)
                let sums = ChromaSums(buffer, row: y, odd: odd, tables: tables)
                next = ChannelRow(buffer, row: y, sums: sums, previous: previousSums, odd: odd, tables: tables,
                                  uOnlyDelayLine: uOnlyDelayLine)
                previousSums = sums
            } else {
                // The row after the last one repeats the last row with the tables and gain of raster line
                // R0 + H, using the last row's own sums as its previous-row sums.
                let odd = frame.isOddRow(y)
                let sums = ChromaSums(buffer, row: y - 1, odd: odd, tables: tables)
                next = ChannelRow(buffer, row: y - 1, sums: sums, previous: previousSums, odd: odd, tables: tables,
                                  uOnlyDelayLine: uOnlyDelayLine)
            }
            if y > 0 {
                writeRows(sourceRow: y - 1, current: current, next: next, tables: tables,
                          outputWidth: outputWidth, into: &rgba)
            }
            current = next
        }
        return C64RenderedImage(width: outputWidth, height: outputHeight, rgba: rgba)
    }

    /// Writes the picture row and the between-line row of one source row.
    private static func writeRows(sourceRow y: Int, current: ChannelRow, next: ChannelRow, tables: VICETables,
                                  outputWidth: Int, into rgba: inout [UInt8]) {
        rgba.withUnsafeMutableBufferPointer { out in
            var offset = 2 * y * outputWidth * 4
            for j in 0..<outputWidth {
                out[offset] = tables.pictureValue(current.r[j])
                out[offset + 1] = tables.pictureValue(current.g[j])
                out[offset + 2] = tables.pictureValue(current.b[j])
                offset += 4
            }
            for j in 0..<outputWidth {
                out[offset] = tables.betweenValue(current.r[j] &+ next.r[j])
                out[offset + 1] = tables.betweenValue(current.g[j] &+ next.g[j])
                out[offset + 2] = tables.betweenValue(current.b[j] &+ next.b[j])
                offset += 4
            }
        }
    }
}

/// The frame as VICE's draw buffer holds it: rows back to back, with two lines of entry 0 before and after, which
/// stand for the raster lines VICE clears and does not draw, and two more entries beyond those, which the filter
/// reaches on a frame one pixel wide. Each pixel is its table entry: a C64 index, clamped to the model's sixteen,
/// or one of a full-color picture's colors, of which entry 0 is black as index 0 is.
private struct DrawBuffer {
    let pixels: [Int]
    let width: Int
    let height: Int
    let firstRasterLine: Int

    init(_ frame: VICEFrame) {
        self.init(width: frame.width, height: frame.height, firstRasterLine: frame.firstRasterLine,
                  entries: frame.indices.map { min(Int($0), VICEColorModel.colorCount - 1) })
    }

    init(width: Int, height: Int, firstRasterLine: Int, entries: [Int]) {
        self.width = width
        self.height = height
        self.firstRasterLine = firstRasterLine
        let margin = [Int](repeating: 0, count: 2 * width + 2)
        pixels = margin + entries + margin
    }

    /// Whether row `y` lies on an odd raster line.
    func isOddRow(_ y: Int) -> Bool {
        (firstRasterLine + y) & 1 != 0
    }

    /// The position of column 0 of frame row `y`, which may be -1 or `H`; columns beyond either end of a row
    /// continue into the adjacent row.
    @inline(__always) func start(ofRow y: Int) -> Int {
        (y + 2) * width + 2
    }
}

/// The 4-pixel chroma sums `ΣU` and `ΣV` of one row for columns 0...W, using that row's parity tables.
private struct ChromaSums {
    var u: [Int32]
    var v: [Int32]

    init(_ buffer: DrawBuffer, row y: Int, odd: Bool, tables: VICETables) {
        let uTable = odd ? tables.oddU : tables.evenU
        let vTable = odd ? tables.oddV : tables.evenV
        let width = buffer.width
        let start = buffer.start(ofRow: y)
        u = [Int32](repeating: 0, count: width + 1)
        v = [Int32](repeating: 0, count: width + 1)
        for x in 0...width {
            var su: Int32 = 0
            var sv: Int32 = 0
            for k in (start + x - 2)...(start + x + 1) {
                let i = buffer.pixels[k]
                su = su &+ uTable[i]
                sv = sv &+ vTable[i]
            }
            u[x] = su
            v[x] = sv
        }
    }
}

/// The channel values of one source row at every output column.
private struct ChannelRow {
    var r: [Int32]
    var g: [Int32]
    var b: [Int32]

    static let empty = ChannelRow(r: [], g: [], b: [])

    init(r: [Int32], g: [Int32], b: [Int32]) {
        self.r = r
        self.g = g
        self.b = b
    }

    init(_ buffer: DrawBuffer, row y: Int, sums: ChromaSums, previous: ChromaSums, odd: Bool,
         tables: VICETables, uOnlyDelayLine: Bool) {
        let width = buffer.width
        let start = buffer.start(ofRow: y)
        let q = odd ? tables.oddLineGain : VICETables.evenLineGain

        // Signal samples (Λ, U, V) at columns 0...W.
        var luma = [Int32](repeating: 0, count: width + 1)
        var u = [Int32](repeating: 0, count: width + 1)
        var v = [Int32](repeating: 0, count: width + 1)
        for x in 0...width {
            luma[x] = tables.side[buffer.pixels[start + x - 1]]
                &+ tables.center[buffer.pixels[start + x]]
                &+ tables.side[buffer.pixels[start + x + 1]]
            u[x] = (sums.u[x] &+ previous.u[x]) &* q
            v[x] = uOnlyDelayLine ? (sums.v[x] &+ sums.v[x]) &* q : (sums.v[x] &+ previous.v[x]) &* q
        }

        // Two samples per column, the second the floor mean of this column and the next, as channel values.
        let outputWidth = 2 * width
        r = [Int32](repeating: 0, count: outputWidth)
        g = [Int32](repeating: 0, count: outputWidth)
        b = [Int32](repeating: 0, count: outputWidth)
        for j in 0..<outputWidth {
            let x = j / 2
            let sampleLuma: Int32
            let sampleU: Int32
            let sampleV: Int32
            if j % 2 == 0 {
                sampleLuma = luma[x]
                sampleU = u[x]
                sampleV = v[x]
            } else {
                sampleLuma = (luma[x] &+ luma[x + 1]) >> 1
                sampleU = (u[x] &+ u[x + 1]) >> 1
                sampleV = (v[x] &+ v[x + 1]) >> 1
            }
            r[j] = wrap16((sampleLuma &+ sampleV) >> 16)
            b[j] = wrap16((sampleLuma &+ sampleU) >> 16)
            g[j] = wrap16((sampleLuma &- ((50 &* sampleU &+ 130 &* sampleV) >> 8)) >> 16)
        }
    }
}

@inline(__always) private func wrap16(_ value: Int32) -> Int32 {
    Int32(Int16(truncatingIfNeeded: value))
}

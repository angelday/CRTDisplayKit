import Foundation

public enum C64BitmapMode: String, Codable, Sendable {
    case hires
    case multicolor
}

/// A cell that cannot be represented in the requested hardware bitmap mode.
public struct C64BitmapEncodingClash: Equatable, Sendable {
    public let x: Int
    public let y: Int
    public let excessiveColors: Bool
    public let missingBackground: Bool
    public let splitPixels: Bool
}

public enum C64BitmapEncodingError: Error, Equatable, CustomStringConvertible {
    case invalidDimensions(mode: C64BitmapMode, pixelWidth: Int)
    case clashes(mode: C64BitmapMode, cells: [C64BitmapEncodingClash])
    case invalidBorderColor

    public var description: String {
        switch self {
        case .invalidDimensions(let mode, let pixelWidth):
            if mode == .hires { return "Hires PRG requires a 320x200 image with native pixels." }
            return "Multicolor PRG requires a \(pixelWidth == 1 ? 160 : 320)x200 image with \(pixelWidth == 1 ? "logical" : "paired") pixels."
        case .clashes(let mode, let cells):
            return "Cannot export \(mode.rawValue): \(cells.count) cell\(cells.count == 1 ? " has" : "s have") color clashes."
        case .invalidBorderColor:
            return "Border color must be a C64 index from 0 to 15."
        }
    }
}

/// Immutable hardware data. The encoder is the only constructor, so PRG output
/// cannot accidentally embed malformed bitmap or color-array lengths.
public struct C64EncodedBitmap: Equatable, Sendable {
    public let mode: C64BitmapMode
    public let bitmap: [UInt8]
    public let screen: [UInt8]
    public let colorRAM: [UInt8]
    public let backgroundIndex: UInt8

    fileprivate init(mode: C64BitmapMode, bitmap: [UInt8], screen: [UInt8], colorRAM: [UInt8], backgroundIndex: UInt8) {
        self.mode = mode
        self.bitmap = bitmap
        self.screen = screen
        self.colorRAM = colorRAM
        self.backgroundIndex = backgroundIndex
    }
}

public enum C64BitmapEncoder {
    /// Encodes native canonical indices, before calibration, CRT filtering, or
    /// presentation scaling. Transparency must be resolved by the caller.
    public static func encode(_ image: C64IndexedImage, mode: C64BitmapMode,
                              pixelWidth: Int = 2) throws -> C64EncodedBitmap {
        guard image.height == 200,
              (mode == .hires ? image.width == 320 && pixelWidth == 2
               : (pixelWidth == 1 || pixelWidth == 2) && image.width == 160 * pixelWidth) else {
            throw C64BitmapEncodingError.invalidDimensions(mode: mode, pixelWidth: pixelWidth)
        }
        let analysis = try C64BitmapAnalyzer.analyze(image, layout: pixelWidth == 1 ? .logicalPixels : .pairedPixels)
        let clashes = analysis.cells.compactMap { cell -> C64BitmapEncodingClash? in
            let excessive = mode == .hires ? cell.hiresColorExcess > 0 : cell.multicolorColorExcess > 0
            let missing = mode == .multicolor && cell.colorCount == 4 && !cell.colorIndices.contains(analysis.backgroundIndex)
            let split = mode == .multicolor && cell.splitPixels
            guard excessive || missing || split else { return nil }
            return C64BitmapEncodingClash(x: cell.x, y: cell.y, excessiveColors: excessive,
                                         missingBackground: missing, splitPixels: split)
        }
        guard clashes.isEmpty else { throw C64BitmapEncodingError.clashes(mode: mode, cells: clashes) }
        var bitmap = [UInt8](repeating: 0, count: 8000)
        var screen = [UInt8](repeating: 0, count: 1000)
        var colorRAM = [UInt8](repeating: 0, count: 1000)
        let background: UInt8 = mode == .multicolor ? analysis.backgroundIndex : 0
        for (index, cell) in analysis.cells.enumerated() {
            let colors = cell.colorIndices
            let slots: [UInt8]
            if mode == .hires {
                let low = colors[0], high = colors.count > 1 ? colors[1] : low
                screen[index] = high << 4 | low
                slots = [low, high]
            } else {
                let local = colors.filter { $0 != background }
                slots = [background] + local + [UInt8](repeating: background, count: 3 - local.count)
                screen[index] = slots[1] << 4 | slots[2]
                colorRAM[index] = slots[3]
            }
            for row in 0..<8 {
                var byte: UInt8 = 0
                let count = mode == .hires ? 8 : 4
                let step = mode == .hires ? 1 : pixelWidth
                let bits = mode == .hires ? 1 : 2
                for column in 0..<count {
                    let color = image.indices[(cell.y + row) * image.width + cell.x + column * step]
                    let slot = UInt8(slots.firstIndex(of: color)!)
                    byte = (byte << bits) | slot
                }
                bitmap[index * 8 + row] = byte
            }
        }
        return C64EncodedBitmap(mode: mode, bitmap: bitmap, screen: screen,
                                colorRAM: colorRAM, backgroundIndex: background)
    }
}

public enum C64PRGEncoder {
    /// BASIC SYS launcher plus an original, literal 6510 viewer. No assembler,
    /// external runtime resources, or raster timing assumptions are required.
    /// The program holds the image with interrupts disabled until reset.
    public static func encode(_ picture: C64EncodedBitmap, borderColor: UInt8 = 0) throws -> Data {
        guard borderColor < 16 else { throw C64BitmapEncodingError.invalidBorderColor }
        let loadAddress = 0x0801
        var bytes = [UInt8](repeating: 0, count: 0x3f40 - loadAddress)
        func insert(_ payload: [UInt8], at address: Int) {
            bytes.replaceSubrange((address - loadAddress)..<(address - loadAddress + payload.count), with: payload)
        }
        // 10 SYS 2080, followed by the BASIC end marker.
        insert([0x0b, 0x08, 0x0a, 0x00, 0x9e, 0x32, 0x30, 0x38, 0x30, 0, 0, 0], at: 0x0801)
        insert([picture.mode == .hires ? 0 : 1, borderColor, picture.backgroundIndex], at: 0x0810)
        insert(viewer, at: 0x0820)
        insert(picture.screen, at: 0x0c00)
        insert(picture.colorRAM, at: 0x1000)
        insert(picture.bitmap, at: 0x2000)
        return Data([0x01, 0x08] + bytes)
    }

    private static let viewer: [UInt8] = [
        0x78, 0xd8, // $0820: SEI; CLD
        0xa5, 0x00, 0x09, 0x07, 0x85, 0x00, // $0822: LDA $00; ORA #$07; STA $00
        0xa5, 0x01, 0x09, 0x07, 0x85, 0x01, // $0828: LDA $01; ORA #$07; STA $01
        0xa9, 0x0b, 0x8d, 0x11, 0xd0, // $082e: LDA #$0b; STA $d011 (display off)
        0xa9, 0x00, 0x8d, 0x15, 0xd0, 0x8d, 0x1a, 0xd0, // $0833: LDA #0; STA $d015; STA $d01a
        0xa9, 0x7f, 0x8d, 0x0d, 0xdc, 0x8d, 0x0d, 0xdd, 0xad, 0x0d, 0xdc, 0xad, 0x0d, 0xdd, // $083b: Disable CIA IRQ/NMI sources; acknowledge pending flags
        0xa9, 0x0f, 0x8d, 0x19, 0xd0, // $0849: LDA #$0f; STA $d019
        0xad, 0x02, 0xdd, 0x09, 0x03, 0x8d, 0x02, 0xdd, // $084e: LDA $dd02; ORA #3; STA $dd02
        0xad, 0x00, 0xdd, 0x09, 0x03, 0x8d, 0x00, 0xdd, // $0856: LDA $dd00; ORA #3; STA $dd00
        0xa9, 0x38, 0x8d, 0x18, 0xd0, // $085e: LDA #$38; STA $d018
        0xad, 0x11, 0x08, 0x8d, 0x20, 0xd0, 0xad, 0x12, 0x08, 0x8d, 0x21, 0xd0, // $0863: LDA border; STA $d020; LDA background; STA $d021
        0xad, 0x10, 0x08, // $086f: LDA mode
        0xf0, 0x26, // $0872: BEQ hires
        0xa2, 0x00, // $0874: LDX #0
        0xbd, 0x00, 0x10, 0x9d, 0x00, 0xd8, // $0876: LDA color staging,X; STA color RAM,X
        0xbd, 0x00, 0x11, 0x9d, 0x00, 0xd9, // $087c: LDA color staging,X; STA color RAM,X
        0xbd, 0x00, 0x12, 0x9d, 0x00, 0xda, // $0882: LDA color staging,X; STA color RAM,X
        0xe8, // $0888: INX
        0xd0, 0xeb, // $0889: BNE pages
        0xbd, 0x00, 0x13, 0x9d, 0x00, 0xdb, 0xe8, 0xe0, 0xe8, // $088b: LDA $1300,X; STA $db00,X; INX; CPX #$e8
        0xd0, 0xf5, // $0894: BNE tail
        0xa9, 0x18, // $0896: LDA #$18 (multicolor)
        0xd0, 0x02, // $0898: BNE enable
        0xa9, 0x08, // $089a: LDA #$08 (hires)
        0x8d, 0x16, 0xd0, 0xa9, 0x3b, 0x8d, 0x11, 0xd0, // $089c: STA $d016; LDA #$3b; STA $d011
        0x4c, 0xa4, 0x08, // $08a4: JMP hold
    ]
}

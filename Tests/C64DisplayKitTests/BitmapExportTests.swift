import C64DisplayKit
import Foundation
import XCTest

final class BitmapExportTests: XCTestCase {
    private func picture(_ mode: C64BitmapMode, pixelWidth: Int = 2) -> C64IndexedImage {
        let width = mode == .hires ? 320 : 160 * pixelWidth
        let indices: [UInt8] = (0..<(width * 200)).map { offset in
            let x = offset % width, y = offset / width
            if mode == .hires {
                let cell = y / 8 * 40 + x / 8
                let low = UInt8(cell % 16), high = UInt8((cell + 7) % 16)
                return (x + y * 3) % 5 < 2 ? low : high
            }
            let cell = y / 8 * 40 + x / (4 * pixelWidth)
            let slot = (x / pixelWidth + y) % 4
            return slot == 0 ? 11 : UInt8((cell + slot) % 11)
        }
        return C64IndexedImage(width: width, height: 200, indices: indices)
    }

    // Decode using the VIC-II slot rules rather than the encoder's slot table.
    private func decode(_ encoded: C64EncodedBitmap) -> [UInt8] {
        let width = encoded.mode == .hires ? 320 : 160
        var pixels = [UInt8](repeating: 0, count: width * 200)
        for y in 0..<200 {
            for x in 0..<width {
                let cellWidth = encoded.mode == .hires ? 8 : 4
                let cell = y / 8 * 40 + x / cellWidth
                let byte = encoded.bitmap[cell * 8 + y % 8]
                let screen = encoded.screen[cell]
                let color: UInt8
                if encoded.mode == .hires {
                    color = byte & (0x80 >> (x % 8)) == 0 ? screen & 15 : screen >> 4
                } else {
                    let code = (byte >> (6 - 2 * (x % 4))) & 3
                    switch code {
                    case 0: color = encoded.backgroundIndex
                    case 1: color = screen >> 4
                    case 2: color = screen & 15
                    default: color = encoded.colorRAM[cell] & 15
                    }
                }
                pixels[y * width + x] = color
            }
        }
        return pixels
    }

    func testHiresRoundTripUsesCellOrderAndNativeSinglePixels() throws {
        let image = picture(.hires)
        let encoded = try C64BitmapEncoder.encode(image, mode: .hires)
        XCTAssertEqual(decode(encoded), image.indices)
        XCTAssertEqual(encoded.bitmap.count, 8000)
        XCTAssertEqual(encoded.screen.count, 1000)
        XCTAssertTrue(encoded.colorRAM.allSatisfy { $0 == 0 })
        XCTAssertEqual(try C64BitmapEncoder.encode(image, mode: .hires), encoded)
    }

    func testMulticolorLogicalAndPairedProduceIdenticalHardwareBytes() throws {
        let logical = picture(.multicolor, pixelWidth: 1)
        let paired = picture(.multicolor)
        let encoded = try C64BitmapEncoder.encode(logical, mode: .multicolor, pixelWidth: 1)
        XCTAssertEqual(encoded, try C64BitmapEncoder.encode(paired, mode: .multicolor))
        XCTAssertEqual(decode(encoded), logical.indices)
        XCTAssertEqual(encoded.backgroundIndex, 11)
        XCTAssertEqual(encoded.screen[0], 0x12)
        XCTAssertEqual(encoded.colorRAM[0], 3)
        XCTAssertEqual(encoded.bitmap[0], 0x1b)
    }

    func testSolidCellsAndThreeLocalColorsWithoutBackgroundRoundTrip() throws {
        var indices = [UInt8](repeating: 7, count: 160 * 200)
        for y in 0..<8 { for x in 0..<4 { indices[y * 160 + x] = UInt8(x % 3) } }
        let image = C64IndexedImage(width: 160, height: 200, indices: indices)
        let encoded = try C64BitmapEncoder.encode(image, mode: .multicolor, pixelWidth: 1)
        XCTAssertEqual(encoded.backgroundIndex, 7)
        XCTAssertEqual(decode(encoded), indices)
        let solid = C64IndexedImage(width: 320, height: 200, indices: [UInt8](repeating: 15, count: 64000))
        XCTAssertEqual(decode(try C64BitmapEncoder.encode(solid, mode: .hires)), solid.indices)
    }

    func testRejectsGeometryMalformedIndicesAndEachClashKind() throws {
        for mode in [C64BitmapMode.hires, .multicolor] {
            for width in [0, 8, 159, 161, Int.max] {
                XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: width, height: 200, indices: []), mode: mode))
            }
            XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 199, indices: []), mode: mode))
            XCTAssertThrowsError(try C64BitmapEncoder.encode(picture(mode), mode: mode, pixelWidth: 3))
            XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: [0]), mode: mode))
        }
        var hires = picture(.hires).indices
        hires[0] = 16
        XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: hires), mode: .hires))
        hires[0] = 15
        XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: hires), mode: .hires)) { error in
            guard case C64BitmapEncodingError.clashes(.hires, let cells) = error else { return XCTFail("\(error)") }
            XCTAssertEqual(cells.count, 1)
            XCTAssertTrue(cells[0].excessiveColors)
            XCTAssertFalse(cells[0].splitPixels)
        }
        var multi = picture(.multicolor).indices
        multi[1] = 2
        XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: multi), mode: .multicolor)) { error in
            guard case C64BitmapEncodingError.clashes(.multicolor, let cells) = error else { return XCTFail("\(error)") }
            XCTAssertTrue(cells[0].splitPixels)
        }
        // A four-color cell without the unique shared background cannot encode.
        multi = picture(.multicolor).indices
        for y in 0..<8 { for x in 0..<8 { multi[y * 320 + x] = UInt8(x / 2) } }
        XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: multi), mode: .multicolor)) { error in
            guard case C64BitmapEncodingError.clashes(.multicolor, let cells) = error else { return XCTFail("\(error)") }
            XCTAssertTrue(cells[0].missingBackground)
        }
        multi[0] = 14; multi[1] = 14
        XCTAssertThrowsError(try C64BitmapEncoder.encode(C64IndexedImage(width: 320, height: 200, indices: multi), mode: .multicolor)) { error in
            guard case C64BitmapEncodingError.clashes(.multicolor, let cells) = error else { return XCTFail("\(error)") }
            XCTAssertTrue(cells[0].excessiveColors)
        }
    }

    func testPRGLauncherPayloadAndViewerExecutionInBothModes() throws {
        for mode in [C64BitmapMode.hires, .multicolor] {
            let encoded = try C64BitmapEncoder.encode(picture(mode), mode: mode)
            let data = [UInt8](try C64PRGEncoder.encode(encoded, borderColor: 6))
            XCTAssertEqual(Array(data.prefix(14)), [1, 8, 0x0b, 8, 10, 0, 0x9e, 0x32, 0x30, 0x38, 0x30, 0, 0, 0])
            XCTAssertEqual(data.count, 0x3f40 - 0x0801 + 2)
            var cpu = ViewerCPU()
            cpu.memory[0] = 0x28; cpu.memory[1] = 0x30
            cpu.memory[0xdd00] = 0xa0; cpu.memory[0xdd02] = 0xb0
            cpu.memory.replaceSubrange(0xd800..<0xdc00, with: [UInt8](repeating: 0xff, count: 1024))
            cpu.memory.replaceSubrange(0x0801..<0x3f40, with: data.dropFirst(2))
            try cpu.run()
            XCTAssertTrue(cpu.interruptsDisabled)
            XCTAssertFalse(cpu.decimal)
            XCTAssertEqual(cpu.memory[0], 0x2f)
            XCTAssertEqual(cpu.memory[1], 0x37)
            XCTAssertEqual(cpu.memory[0xdd00], 0xa3)
            XCTAssertEqual(cpu.memory[0xdd02], 0xb3)
            XCTAssertEqual(cpu.memory[0xd011], 0x3b)
            XCTAssertEqual(cpu.memory[0xd016], mode == .hires ? 8 : 0x18)
            XCTAssertEqual(cpu.memory[0xd018], 0x38)
            XCTAssertEqual(cpu.memory[0xd020], 6)
            XCTAssertEqual(cpu.memory[0xd021], encoded.backgroundIndex)
            XCTAssertEqual(cpu.memory[0xd015], 0)
            XCTAssertEqual(cpu.memory[0xd01a], 0)
            XCTAssertEqual(Array(cpu.memory[0x0c00..<0x0fe8]), encoded.screen)
            XCTAssertEqual(Array(cpu.memory[0x2000..<0x3f40]), encoded.bitmap)
            let expected = mode == .multicolor ? encoded.colorRAM : [UInt8](repeating: 0xff, count: 1000)
            XCTAssertEqual(Array(cpu.memory[0xd800..<0xdbe8]), expected)
            XCTAssertTrue(cpu.memory[0xdbe8..<0xdc00].allSatisfy { $0 == 0xff })
            XCTAssertThrowsError(try C64PRGEncoder.encode(encoded, borderColor: 16))
        }
    }
}

// Instruction-level check of the literal viewer, not a C64 or VIC-II emulator.
// Fails on unknown instructions, a wrong branch target, or a missing hold loop.
private struct ViewerCPU {
    var memory = [UInt8](repeating: 0, count: 65536)
    var pc = 0x0820
    var a: UInt8 = 0, x: UInt8 = 0
    var zero = false, decimal = true, interruptsDisabled = false
    mutating func byte() -> UInt8 { defer { pc += 1 }; return memory[pc] }
    mutating func address() -> Int { let low = Int(byte()); return low | Int(byte()) << 8 }
    mutating func run() throws {
        for _ in 0..<10000 {
            let instruction = pc
            switch byte() {
            case 0x78: interruptsDisabled = true
            case 0xd8: decimal = false
            case 0xa5: a = memory[Int(byte())]; zero = a == 0
            case 0xa9: a = byte(); zero = a == 0
            case 0xad: a = memory[address()]; zero = a == 0
            case 0xbd: a = memory[address() + Int(x)]; zero = a == 0
            case 0x09: a |= byte(); zero = a == 0
            case 0x85: let destination = Int(byte()); memory[destination] = a
            case 0x8d: let destination = address(); memory[destination] = a
            case 0x9d: let destination = address() + Int(x); memory[destination] = a
            case 0xa2: x = byte(); zero = x == 0
            case 0xe8: x &+= 1; zero = x == 0
            case 0xe0: zero = x == byte()
            case 0xf0: let distance = Int(Int8(bitPattern: byte())); if zero { pc += distance }
            case 0xd0: let distance = Int(Int8(bitPattern: byte())); if !zero { pc += distance }
            case 0x4c:
                let destination = address()
                if destination == instruction { return }
                pc = destination
            default: throw Failure.invalidOpcode(instruction)
            }
        }
        throw Failure.noHoldLoop
    }
    enum Failure: Error { case invalidOpcode(Int), noHoldLoop }
}

import Foundation
import Metal

/// Buffers the CPU fills for one render and the GPU then reads, such as the indices. Each encode takes a slot that
/// no command buffer still uses and hands it back when its command buffer completes, so a render encoded while
/// earlier ones are in flight never writes into memory they read. The pool grows when every slot is busy rather
/// than waiting; it stays as deep as the caller's frames in flight.
///
/// Buffers only the GPU writes are not pooled: Metal's hazard tracking orders their use across command buffers on
/// one queue.
final class MetalUploadPool<Slot: AnyObject>: @unchecked Sendable {
    private let lock = NSLock()
    private var free: [Slot] = []
    private let make: () -> Slot?

    init(make: @escaping () -> Slot?) {
        self.make = make
    }

    /// The most recently returned free slot, whose uploads are most likely current, or a new one.
    func acquire() -> Slot? {
        lock.withLock { free.popLast() } ?? make()
    }

    func release(_ slot: Slot) {
        lock.withLock { free.append(slot) }
    }

    /// Returns the slot when `commandBuffer` completes. Call before the command buffer is committed; a command
    /// buffer that is never committed keeps its slot.
    func release(_ slot: Slot, after commandBuffer: MTLCommandBuffer) {
        let box = UncheckedBox(slot)
        commandBuffer.addCompletedHandler { [self] _ in release(box.value) }
    }
}

private struct UncheckedBox<Value>: @unchecked Sendable {
    let value: Value
    init(_ value: Value) { self.value = value }
}

/// A shared buffer holding one render's uploaded bytes: indices, or a full-color picture's pixels.
final class MetalIndexSlot {
    let buffer: MTLBuffer

    init?(device: MTLDevice, count: Int) {
        guard let buffer = device.makeBuffer(length: max(count, 1), options: .storageModeShared) else { return nil }
        self.buffer = buffer
    }

    func write(_ indices: [UInt8]) {
        indices.withUnsafeBytes { bytes in
            guard let base = bytes.baseAddress else { return }
            buffer.contents().copyMemory(from: base, byteCount: min(bytes.count, buffer.length))
        }
    }
}

/// A texture and the output size rendered into it.
struct MetalRenderedTexture {
    let width: Int
    let height: Int
    let texture: MTLTexture
}

enum MetalTextures {
    /// A private `.rgba8Unorm` texture of an output size, for renders to write and shaders to read.
    static func make(device: MTLDevice, size: CRTImageSize) -> MTLTexture? {
        let descriptor = MTLTextureDescriptor.texture2DDescriptor(pixelFormat: .rgba8Unorm, width: size.width,
                                                                  height: size.height, mipmapped: false)
        descriptor.usage = [.shaderRead]
        descriptor.storageMode = .private
        return device.makeTexture(descriptor: descriptor)
    }
}

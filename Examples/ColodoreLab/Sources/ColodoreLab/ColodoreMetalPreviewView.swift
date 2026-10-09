// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer

import C64DisplayKit
import Metal
import MetalKit
import SwiftUI

struct ColodoreMetalPreviewInput {
    let imageID: String
    let image: C64IndexedImage
    let settings: C64DisplaySettings
    let output: C64DisplayOutput
    let outputSize: C64DisplayImageSize
}

struct ColodoreMetalPreviewView: NSViewRepresentable {
    let input: ColodoreMetalPreviewInput

    func makeCoordinator() -> Coordinator {
        Coordinator(input: input)
    }

    func makeNSView(context: Context) -> MTKView {
        let view = MTKView(frame: .zero, device: context.coordinator.device)
        view.colorPixelFormat = .rgba8Unorm
        view.framebufferOnly = false
        view.isPaused = true
        view.enableSetNeedsDisplay = false
        view.clearColor = MTLClearColorMake(0, 0, 0, 1)
        view.delegate = context.coordinator
        view.drawableSize = CGSize(width: input.outputSize.width,
                                   height: input.outputSize.height)
        return view
    }

    func updateNSView(_ nsView: MTKView, context: Context) {
        context.coordinator.input = input
        nsView.drawableSize = CGSize(width: input.outputSize.width,
                                     height: input.outputSize.height)
        nsView.draw()
    }

    final class Coordinator: NSObject, MTKViewDelegate {
        let device: MTLDevice?
        private let commandQueue: MTLCommandQueue?
        private let renderer: C64DisplayMetalRenderer
        private var session: C64DisplayMetalSession?
        private var sessionImageID: String?
        var input: ColodoreMetalPreviewInput

        init(input: ColodoreMetalPreviewInput) {
            let device = MTLCreateSystemDefaultDevice()
            self.device = device
            self.commandQueue = device?.makeCommandQueue()
            self.renderer = C64DisplayMetalRenderer(device: device)
            self.input = input
        }

        func mtkView(_ view: MTKView, drawableSizeWillChange size: CGSize) {}

        func draw(in view: MTKView) {
            guard let commandQueue,
                  let drawable = view.currentDrawable,
                  let commandBuffer = commandQueue.makeCommandBuffer() else {
                return
            }

            do {
                guard let session = try session(for: input) else {
                    commandBuffer.commit()
                    return
                }

                try session.encodeRender(settings: input.settings,
                                         output: input.output,
                                         into: drawable.texture,
                                         commandBuffer: commandBuffer)
                commandBuffer.present(drawable)
                commandBuffer.commit()
            } catch {
                commandBuffer.commit()
            }
        }

        private func session(for input: ColodoreMetalPreviewInput) throws -> C64DisplayMetalSession? {
            if sessionImageID == input.imageID {
                return session
            }

            let newSession = try renderer.makeSession(for: input.image)
            session = newSession
            sessionImageID = input.imageID
            return newSession
        }
    }
}

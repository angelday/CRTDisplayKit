import Foundation

/// MAME 0.289's CRT-Geom Deluxe preset on the CPU: the passes of `CRTGeomDeluxe.metal` in the same order, with the
/// same single-precision arithmetic, and with eight bits per channel between passes, as the GPU's textures keep. It is
/// what `CRTRenderer.render` draws and the reference the Metal renderer is checked against.
struct CRTGeomDeluxeRenderer {
    func render(_ picture: CRTPicture, settings: CRTGeomDeluxeSettings, output: CRTDisplayOutput,
                deviceScale: Int) throws -> CRTRenderedImage {
        let size = try CRTRenderer.crtGeomDeluxe(settings).renderedSize(for: output, of: picture,
                                                                        deviceScale: deviceScale)
        let parameters = CRTGeomDeluxeParameters(settings)
        let gamma = parameters.tubeGamma
        let input = CRTGeomDeluxePlane(picture)
        let signal = CRTGeomDeluxeParameters.lowpassTaps(width: input.width).map(input.lowpass) ?? input
        let taps = CRTGeomDeluxeParameters.gaussianTaps(width: input.width, height: input.height,
                                                        blurWidth: parameters.blurWidth)
        let phosphor = signal.phosphor(gamma: gamma)
        let blur = phosphor.gaussian(vertical: false, taps: taps[0], gamma: gamma)
            .gaussian(vertical: true, taps: taps[1], gamma: gamma)
        let pass = CRTGeomDeluxeFinalPass(parameters: parameters, curvature: settings.curvature,
                                          meanBrightness: signal.meanBrightness(), image: phosphor, blur: blur)
        return pass.render(width: size.width, height: size.height)
    }
}

/// A working image as one of the shaders' `.rgba8Unorm` textures holds it, without the alpha the passes ignore.
private struct CRTGeomDeluxePlane {
    static let unit: [Float] = (0...255).map { Float($0) / 255 }
    private static let palette = C64ImageImportAnalyzer.canonicalPalette

    let width: Int
    let height: Int
    /// RGB bytes, row by row.
    var rgb: [UInt8]

    init(width: Int, height: Int, rgb: [UInt8]) {
        self.width = width
        self.height = height
        self.rgb = rgb
    }

    /// Indices through the canonical palette, or a full-color picture's premultiplied bytes as they are.
    init(_ picture: CRTPicture) {
        width = picture.width
        height = picture.height
        var rgb = [UInt8](repeating: 0, count: picture.width * picture.height * 3)
        switch picture {
        case .c64(let image):
            for (offset, index) in image.indices.enumerated() {
                let color = Self.palette[Int(index)]
                rgb[offset * 3] = color.r
                rgb[offset * 3 + 1] = color.g
                rgb[offset * 3 + 2] = color.b
            }
        case .rgb(let image):
            for offset in 0..<(image.width * image.height) {
                rgb[offset * 3] = image.rgba[offset * 4]
                rgb[offset * 3 + 1] = image.rgba[offset * 4 + 1]
                rgb[offset * 3 + 2] = image.rgba[offset * 4 + 2]
            }
        }
        self.rgb = rgb
    }

    /// A unit value written to an eight-bit texture: clamped, rounded to the nearest byte, and 0 for not a number.
    @inline(__always) static func byte(_ value: Float) -> UInt8 {
        guard value > 0 else { return 0 }
        guard value < 1 else { return 255 }
        return UInt8((value * 255).rounded(.toNearestOrEven))
    }

    /// A plane of the same size whose rows `rows` writes concurrently, each into its own part of the bytes.
    private func map(width: Int, height: Int,
                     rows: (_ source: UnsafeBufferPointer<UInt8>, _ y: Int, _ target: UnsafeMutableBufferPointer<UInt8>) -> Void)
        -> CRTGeomDeluxePlane {
        var output = [UInt8](repeating: 0, count: width * height * 3)
        rgb.withUnsafeBufferPointer { source in
            output.withUnsafeMutableBufferPointer { target in
                let target = target
                DispatchQueue.concurrentPerform(iterations: height) { y in
                    rows(source, y, target)
                }
            }
        }
        return CRTGeomDeluxePlane(width: width, height: height, rgb: output)
    }

    /// `crt_geom_deluxe_lowpass`: the horizontal low-pass filter, with black beyond the picture's sides.
    func lowpass(_ taps: [Float]) -> CRTGeomDeluxePlane {
        let width = width
        return Self.unit.withUnsafeBufferPointer { unit in
            map(width: width, height: height) { source, y, target in
                let row = y * width
                for x in 0..<width {
                    for channel in 0..<3 {
                        @inline(__always) func value(_ column: Int) -> Float {
                            column < 0 || column >= width ? 0 : unit[Int(source[(row + column) * 3 + channel])]
                        }
                        var color = value(x) * taps[0]
                        for offset in 1...7 {
                            color += value(x - offset) * taps[offset]
                            color += value(x + offset) * taps[offset]
                        }
                        target[(row + x) * 3 + channel] = Self.byte(color)
                    }
                }
            }
        }
    }

    /// `crt_geom_deluxe_average8` down to one pixel, as the final pass reads it: the picture's mean brightness. Each
    /// pass sums the bytes of 8x8 blocks exactly and rounds their scaled sum half to even, as the kernel does.
    func meanBrightness() -> Float {
        var level = self
        for reduction in CRTGeomDeluxeParameters.reductions(width: width, height: height) {
            let input = level
            let scale = reduction.gain / 64
            level = input.map(width: reduction.width, height: reduction.height) { source, y, target in
                for x in 0..<reduction.width {
                    for channel in 0..<3 {
                        var sum = 0
                        for sourceY in (y * 8)..<min(y * 8 + 8, input.height) {
                            for sourceX in (x * 8)..<min(x * 8 + 8, input.width) {
                                sum += Int(source[(sourceY * input.width + sourceX) * 3 + channel])
                            }
                        }
                        let mean = (Float(sum) * scale).rounded(.toNearestOrEven)
                        target[(y * reduction.width + x) * 3 + channel] = UInt8(Float.minimum(mean, 255))
                    }
                }
            }
        }
        return (Self.unit[Int(level.rgb[0])] + Self.unit[Int(level.rgb[1])] + Self.unit[Int(level.rgb[2])]) / 3
    }

    /// `crt_geom_deluxe_phosphor`: a held frame's light with its phosphors' afterglow. Each output byte depends only on
    /// its input byte, so the pass is two tables, one for the blue channel, whose stored age bits are cleared.
    func phosphor(gamma: Float) -> CRTGeomDeluxePlane {
        func light(_ color: Float, _ previous: Float) -> UInt8 {
            Self.byte(pow(pow(color, gamma) + 0.04 * pow(previous, gamma), 1 / gamma))
        }
        let unit = Self.unit
        let redGreen = (0...255).map { light(unit[$0], unit[$0]) }
        let blue = (0...255).map { light(unit[$0], unit[$0 & 252]) }
        var output = rgb
        for offset in stride(from: 0, to: output.count, by: 3) {
            output[offset] = redGreen[Int(output[offset])]
            output[offset + 1] = redGreen[Int(output[offset + 1])]
            output[offset + 2] = blue[Int(output[offset + 2])]
        }
        return CRTGeomDeluxePlane(width: width, height: height, rgb: output)
    }

    /// `crt_geom_deluxe_gaussian` along one axis: the halation blur in linear light, repeating the edge pixels.
    func gaussian(vertical: Bool, taps: [Float], gamma: Float) -> CRTGeomDeluxePlane {
        let light = Self.unit.map { pow($0, gamma) }
        let width = width
        let height = height
        return light.withUnsafeBufferPointer { light in
            map(width: width, height: height) { source, y, target in
                for x in 0..<width {
                    for channel in 0..<3 {
                        var sum: Float = 0
                        for offset in -8...8 {
                            let sourceX = vertical ? x : min(max(x + offset, 0), width - 1)
                            let sourceY = vertical ? min(max(y + offset, 0), height - 1) : y
                            sum += light[Int(source[(sourceY * width + sourceX) * 3 + channel])] * taps[abs(offset)]
                        }
                        target[(y * width + x) * 3 + channel] = Self.byte(pow(sum * taps[9], 1 / gamma))
                    }
                }
            }
        }
    }
}

/// `crt_geom_vertex` and `crt_geom_deluxe_fragment`: the beam, glow, mask, and tube of every output pixel.
private struct CRTGeomDeluxeFinalPass {
    private static let viewDistance: Float = 2
    private static let tubeAspect = SIMD2<Float>(1, 0.75)
    private static let spotGrowthPower: Float = 3

    let parameters: CRTGeomDeluxeParameters
    let curvature: Bool
    let image: CRTGeomDeluxePlane
    let blur: CRTGeomDeluxePlane
    /// The raster bloom's scale, from the mean brightness of the picture.
    let rasterBloom: Float
    /// The vertex shader's scale that fits the curved tube to the output.
    let stretch: Float
    /// The beam's normalization, which the spot size and growth fix for the whole picture.
    let beamNorm: Float

    init(parameters: CRTGeomDeluxeParameters, curvature: Bool, meanBrightness: Float, image: CRTGeomDeluxePlane,
         blur: CRTGeomDeluxePlane) {
        self.parameters = parameters
        self.curvature = curvature
        self.image = image
        self.blur = blur
        rasterBloom = 1 - parameters.rasterBloom * (meanBrightness - 0.5)
        let centerToEdge = 0.5 * Self.tubeAspect
        let projectedEdges = SIMD2(Self.projectTube(SIMD2(centerToEdge.x, 0), radius: parameters.radius).x,
                                   Self.projectTube(SIMD2(0, centerToEdge.y), radius: parameters.radius).y)
        let spans = 2 * projectedEdges / Self.tubeAspect
        stretch = Swift.max(spans.x, spans.y)
        let maxWidth = parameters.spotSize + parameters.spotGrowth
        beamNorm = maxWidth / (1 + Foundation.exp(-1 / (maxWidth * maxWidth)))
    }

    private static func projectTube(_ uv: SIMD2<Float>, radius: Float) -> SIMD2<Float> {
        let r = Float.maximum((uv * uv).sum().squareRoot(), 1e-5)
        let surface = uv * (sin(r / radius) / r)
        let z = 1 - cos(r / radius)
        return viewDistance * surface / (viewDistance / radius + z)
    }

    private func curvedCoordinates(_ uv: SIMD2<Float>) -> SIMD2<Float> {
        let radius = parameters.radius
        let distance = Self.viewDistance
        let xy = (uv - 0.5) * Self.tubeAspect * stretch
        let a = (xy * xy).sum() + distance * distance
        let b = -2 * (radius * distance + distance * distance)
        let c = distance * distance + 2 * radius * distance
        let t = (-b - (b * b - 4 * a * c).squareRoot()) / (2 * a)
        let surface = (t * xy) / radius
        let r = Float.maximum(abs(radius * acos((1 - (surface * surface).sum()).squareRoot())), 1e-5)
        return (surface * r / sin(r / radius)) / Self.tubeAspect + 0.5
    }

    /// The tube's picture coordinates at an output pixel's center, before raster bloom.
    private func tubeCoordinates(x: Int, y: Int, width: Int, height: Int) -> SIMD2<Float> {
        let uv = SIMD2((Float(x) + 0.5) / Float(width), (Float(y) + 0.5) / Float(height))
        return curvature ? curvedCoordinates(uv) : (uv - 0.5) / parameters.overscan + 0.5
    }

    private static func roundedCorner(_ uv: SIMD2<Float>) -> Float {
        let size: Float = 0.01
        let smoothness: Float = 1000
        let distance = pointwiseMin(uv, 1 - uv) * tubeAspect
        let inset = size - pointwiseMin(distance, SIMD2(repeating: size))
        return clamp((size - (inset * inset).sum().squareRoot()) * smoothness)
    }

    @inline(__always) private static func clamp(_ value: Float) -> Float {
        Float.minimum(Float.maximum(value, 0), 1)
    }

    @inline(__always) private static func clamp(_ value: SIMD3<Float>) -> SIMD3<Float> {
        SIMD3(clamp(value.x), clamp(value.y), clamp(value.z))
    }

    @inline(__always) private static func pow(_ value: SIMD3<Float>, _ exponent: Float) -> SIMD3<Float> {
        SIMD3(Foundation.pow(value.x, exponent), Foundation.pow(value.y, exponent), Foundation.pow(value.z, exponent))
    }

    @inline(__always) private static func exp(_ value: SIMD3<Float>) -> SIMD3<Float> {
        SIMD3(Foundation.exp(value.x), Foundation.exp(value.y), Foundation.exp(value.z))
    }

    private static func lanczosWeights(_ x: Float) -> SIMD4<Float> {
        func tap(_ phase: Float) -> Float {
            let phase = Float.maximum(abs(phase * Float.pi), 1e-5)
            return 2 * sin(phase) * sin(phase * 0.5) / (phase * phase)
        }
        let taps = SIMD4(tap(1 + x), tap(x), tap(1 - x), tap(2 - x))
        return taps / taps.sum()
    }

    /// The four-tap scanline at `pixel` in linear light, with black beyond the picture.
    private func scanline(_ source: UnsafeBufferPointer<UInt8>, x: Int, y: Int, taps: SIMD4<Float>) -> SIMD3<Float> {
        func pixel(_ x: Int) -> SIMD3<Float> {
            guard x >= 0, y >= 0, x < image.width, y < image.height else { return SIMD3(repeating: 0) }
            let offset = (y * image.width + x) * 3
            let unit = CRTGeomDeluxePlane.unit
            return SIMD3(unit[Int(source[offset])], unit[Int(source[offset + 1])], unit[Int(source[offset + 2])])
        }
        let color = pixel(x - 1) * taps.x + pixel(x) * taps.y + pixel(x + 1) * taps.z + pixel(x + 2) * taps.w
        return Self.pow(Self.clamp(color), parameters.tubeGamma)
    }

    /// Three beam samples of one scanline across the output pixel's footprint.
    private func oversampledLine(_ y: Float, step: Float, color: SIMD3<Float>) -> SIMD3<Float> {
        let width = parameters.spotSize + parameters.spotGrowth * Self.pow(color, Self.spotGrowthPower)
        func beam(_ distance: Float) -> SIMD3<Float> {
            let offset = distance / width
            return beamNorm * Self.exp(-offset * offset) / width
        }
        return color * ((beam(y) + beam(y + step)) / 3 + beam(y - step) / 3)
    }

    /// The blurred glow, sampled bilinearly with the edge pixels repeated.
    private func glow(_ source: UnsafeBufferPointer<UInt8>, at uv: SIMD2<Float>) -> SIMD3<Float> {
        let texel = uv * SIMD2(Float(blur.width), Float(blur.height)) - 0.5
        let base = texel.rounded(.down)
        let fraction = texel - base
        let x0 = Self.index(base.x, count: blur.width), x1 = Self.index(base.x + 1, count: blur.width)
        let y0 = Self.index(base.y, count: blur.height), y1 = Self.index(base.y + 1, count: blur.height)
        func pixel(_ x: Int, _ y: Int) -> SIMD3<Float> {
            let offset = (y * blur.width + x) * 3
            let unit = CRTGeomDeluxePlane.unit
            return SIMD3(unit[Int(source[offset])], unit[Int(source[offset + 1])], unit[Int(source[offset + 2])])
        }
        let top = pixel(x0, y0) + (pixel(x1, y0) - pixel(x0, y0)) * fraction.x
        let bottom = pixel(x0, y1) + (pixel(x1, y1) - pixel(x0, y1)) * fraction.x
        return Self.pow(top + (bottom - top) * fraction.y, parameters.tubeGamma)
    }

    /// A texel coordinate clamped to the texture, for coordinates of any size.
    @inline(__always) private static func index(_ coordinate: Float, count: Int) -> Int {
        coordinate <= 0 ? 0 : coordinate >= Float(count - 1) ? count - 1 : Int(coordinate)
    }

    /// A raster coordinate's integer part, kept in range for coordinates far outside the picture.
    @inline(__always) private static func integer(_ value: Float) -> Int {
        Int(Float.minimum(Float.maximum(value, -1_000_000), 1_000_000))
    }

    private func outputColor(_ color: SIMD3<Float>, x: Int) -> SIMD3<Float> {
        let mask: SIMD3<Float> = x & 1 == 0 ? SIMD3(1, 0, 1) : SIMD3(0, 1, 0)
        let brightFraction: Float = 0.5
        let strength = parameters.maskStrength
        let floor = 1 - strength * (1 - parameters.maskBrightBoost)
        let average = floor + (1 - floor) * brightFraction
        let dark = (1 - strength) * color + (strength * parameters.maskBrightBoost) * color * color
        let bright = (average / brightFraction) * color - (1 / brightFraction - 1) * dark
        let masked = dark + (bright - dark) * mask
        func encoded(_ value: Float) -> Float {
            value < 0.0031308 ? 12.92 * value : 1.055 * Foundation.pow(value, 1 / 2.4) - 0.055
        }
        return SIMD3(encoded(masked.x), encoded(masked.y), encoded(masked.z))
    }

    /// The pixel's color before the mask, from its picture coordinates and the footprint of its scanline coordinate.
    private func shade(_ source: UnsafeBufferPointer<UInt8>, _ blurred: UnsafeBufferPointer<UInt8>,
                       tube: SIMD2<Float>, footprint: Float) -> SIMD3<Float> {
        let corner = Self.roundedCorner(tube)
        let uv = (tube - 0.5) * rasterBloom + 0.5
        let raster = uv * SIMD2(Float(image.width), Float(image.height)) - SIMD2(0.5, 0)
        let floored = raster.rounded(.down)
        let fraction = SIMD2(Float.minimum(raster.x - floored.x, 0x1.fffffep-1),
                             Float.minimum(raster.y - floored.y, 0x1.fffffep-1))
        let x = Self.integer(floored.x)
        let y = Self.integer(floored.y)
        let taps = Self.lanczosWeights(fraction.x)
        let line = fraction.y - 0.5
        var color = oversampledLine(line, step: footprint, color: scanline(source, x: x, y: y, taps: taps))
            + oversampledLine(line + 1, step: footprint, color: scanline(source, x: x, y: y - 1, taps: taps))
            + oversampledLine(line - 1, step: footprint, color: scanline(source, x: x, y: y + 1, taps: taps))

        let glow = glow(blurred, at: uv)
        let distance = pointwiseMin(uv, 1 - uv) * Self.tubeAspect / (parameters.blurWidth / 320)
        // MAME smooths the edge of the halation with an approximation to the error function.
        func edge(_ distance: Float) -> Float {
            let gaussian = Foundation.exp(-distance * distance)
            return (distance < 0 ? -0.5 : 0.5) * (1 - gaussian).squareRoot() * (1 + 0.1749 * gaussian) + 0.5
        }
        color += (glow * (edge(distance.x) * edge(distance.y)) - color) * parameters.halation
        return color * (corner * rasterBloom)
    }

    /// Renders the output. A fragment's `fwidth` differences its neighbors in a 2x2 quad, so the rows are shaded in
    /// pairs, from the tube coordinates of both rows, including the column past the right edge that an odd width
    /// leaves in the last quads.
    func render(width: Int, height: Int) -> CRTRenderedImage {
        var rgba = [UInt8](repeating: 255, count: width * height * 4)
        let quadWidth = width + width % 2
        let rasterHeight = Float(image.height)
        image.rgb.withUnsafeBufferPointer { source in
            blur.rgb.withUnsafeBufferPointer { blurred in
                rgba.withUnsafeMutableBufferPointer { target in
                    let target = target
                    DispatchQueue.concurrentPerform(iterations: (height + 1) / 2) { quad in
                        let top = quad * 2
                        var tube = [SIMD2<Float>](repeating: .zero, count: quadWidth * 2)
                        var rasterY = [Float](repeating: 0, count: quadWidth * 2)
                        for row in 0..<2 {
                            for x in 0..<quadWidth {
                                let coordinates = tubeCoordinates(x: x, y: top + row, width: width, height: height)
                                tube[row * quadWidth + x] = coordinates
                                rasterY[row * quadWidth + x] = ((coordinates.y - 0.5) * rasterBloom + 0.5) * rasterHeight
                            }
                        }
                        for row in 0..<2 where top + row < height {
                            for x in 0..<width {
                                let here = row * quadWidth + x
                                let left = row * quadWidth + (x & ~1)
                                let across = rasterY[left + 1] - rasterY[left]
                                let down = rasterY[quadWidth + x] - rasterY[x]
                                let offset = ((top + row) * width + x) * 4
                                guard tube[here].x.isFinite, tube[here].y.isFinite else {
                                    target[offset] = 0
                                    target[offset + 1] = 0
                                    target[offset + 2] = 0
                                    continue
                                }
                                let footprint = (abs(across) + abs(down)) / 3
                                let color = outputColor(shade(source, blurred, tube: tube[here], footprint: footprint),
                                                        x: x)
                                target[offset] = CRTGeomDeluxePlane.byte(color.x)
                                target[offset + 1] = CRTGeomDeluxePlane.byte(color.y)
                                target[offset + 2] = CRTGeomDeluxePlane.byte(color.z)
                            }
                        }
                    }
                }
            }
        }
        return CRTRenderedImage(width: width, height: height, rgba: rgba)
    }
}

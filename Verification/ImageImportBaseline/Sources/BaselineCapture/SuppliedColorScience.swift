// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Test-only capture of supplied native helpers; no production import path is replaced.

//
//  ColorScience.swift
//  c64 shader
//
//  Color space conversions and perceptual color matching
//

import Foundation

// MARK: - C64 Palette

/// C64 palette in standard C64 color index order
let c64PaletteHex: [String] = [
    "#000000",  // 00 black
    "#ffffff",  // 01 white
    "#813338",  // 02 red
    "#75cec8",  // 03 cyan
    "#8e3c97",  // 04 purple
    "#56ac4d",  // 05 green
    "#2e2c9b",  // 06 blue
    "#edf171",  // 07 yellow
    "#8e5029",  // 08 orange
    "#553800",  // 09 brown
    "#c46c71",  // 0a light red
    "#4a4a4a",  // 0b dark gray
    "#7b7b7b",  // 0c gray
    "#a9ff9f",  // 0d light green
    "#706deb",  // 0e light blue
    "#b2b2b2",  // 0f light gray
]

private func rgbTuple(hex: String) -> (r: UInt8, g: UInt8, b: UInt8) {
    let trimmed = hex.trimmingCharacters(in: .whitespacesAndNewlines)
    let normalized = trimmed.hasPrefix("#") ? String(trimmed.dropFirst()) : trimmed
    guard normalized.count == 6,
          let value = UInt32(normalized, radix: 16) else {
        fatalError("Invalid palette hex color: \(hex)")
    }

    return (
        r: UInt8((value >> 16) & 0xFF),
        g: UInt8((value >> 8) & 0xFF),
        b: UInt8(value & 0xFF)
    )
}

let c64Palette: [(r: UInt8, g: UInt8, b: UInt8)] = c64PaletteHex.map(rgbTuple)

/// The canonical C64 color names, index for index with `c64Palette`.
///
/// Lowercase, because most of their uses are inside a sentence - "maps to C64 3
/// cyan" - and a list that wants them as labels can capitalize them, which is
/// the direction that works: every name here title-cases correctly, while
/// lowercasing a title-cased list would be guesswork on "Light Red".
let c64PaletteNames: [String] = [
    "black",
    "white",
    "red",
    "cyan",
    "purple",
    "green",
    "blue",
    "yellow",
    "orange",
    "brown",
    "light red",
    "dark gray",
    "gray",
    "light green",
    "light blue",
    "light gray",
]


// MARK: - Color Space Conversions

/// Convert sRGB to linear RGB
func srgbToLinear(_ c: Double) -> Double {
    let normalized = c / 255.0
    if normalized <= 0.04045 {
        return normalized / 12.92
    } else {
        return pow((normalized + 0.055) / 1.055, 2.4)
    }
}

/// Convert linear RGB to XYZ
func rgbToXYZ(r: UInt8, g: UInt8, b: UInt8) -> (x: Double, y: Double, z: Double) {
    let rLin = srgbToLinear(Double(r))
    let gLin = srgbToLinear(Double(g))
    let bLin = srgbToLinear(Double(b))
    
    // sRGB to XYZ matrix (D65 illuminant)
    let x = rLin * 0.4124564 + gLin * 0.3575761 + bLin * 0.1804375
    let y = rLin * 0.2126729 + gLin * 0.7151522 + bLin * 0.0721750
    let z = rLin * 0.0193339 + gLin * 0.1191920 + bLin * 0.9503041
    
    return (x, y, z)
}

/// Convert XYZ to CIELAB
func xyzToLab(x: Double, y: Double, z: Double) -> (L: Double, a: Double, b: Double) {
    // D65 reference white
    let xRef = 0.95047
    let yRef = 1.00000
    let zRef = 1.08883
    
    func f(_ t: Double) -> Double {
        if t > 0.008856 {
            return pow(t, 1.0/3.0)
        } else {
            return (7.787 * t) + (16.0/116.0)
        }
    }
    
    let fx = f(x / xRef)
    let fy = f(y / yRef)
    let fz = f(z / zRef)
    
    let L = (116.0 * fy) - 16.0
    let a = 500.0 * (fx - fy)
    let b = 200.0 * (fy - fz)
    
    return (L, a, b)
}

/// Convert RGB to CIELAB
func rgbToLab(r: UInt8, g: UInt8, b: UInt8) -> (L: Double, a: Double, b: Double) {
    let xyz = rgbToXYZ(r: r, g: g, b: b)
    return xyzToLab(x: xyz.x, y: xyz.y, z: xyz.z)
}

/// Pre-computed LAB values for the C64 palette
let c64PaletteLab: [(L: Double, a: Double, b: Double)] = c64Palette.map { rgbToLab(r: $0.r, g: $0.g, b: $0.b) }

// MARK: - CIEDE2000 Color Difference

/// CIEDE2000 color difference formula - most perceptually accurate
func ciede2000(lab1: (L: Double, a: Double, b: Double), lab2: (L: Double, a: Double, b: Double)) -> Double {
    let L1 = lab1.L, a1 = lab1.a, b1 = lab1.b
    let L2 = lab2.L, a2 = lab2.a, b2 = lab2.b
    
    // Parametric weighting factors (standard values)
    let kL = 1.0, kC = 1.0, kH = 1.0
    
    // Calculate C'
    let C1 = sqrt(a1*a1 + b1*b1)
    let C2 = sqrt(a2*a2 + b2*b2)
    let Cbar = (C1 + C2) / 2.0
    
    let Cbar7 = pow(Cbar, 7)
    let G = 0.5 * (1 - sqrt(Cbar7 / (Cbar7 + pow(25.0, 7))))
    
    let a1Prime = a1 * (1 + G)
    let a2Prime = a2 * (1 + G)
    
    let C1Prime = sqrt(a1Prime*a1Prime + b1*b1)
    let C2Prime = sqrt(a2Prime*a2Prime + b2*b2)
    
    // Calculate h'
    func hPrime(_ aPrime: Double, _ b: Double) -> Double {
        if aPrime == 0 && b == 0 { return 0 }
        var h = atan2(b, aPrime) * 180.0 / .pi
        if h < 0 { h += 360 }
        return h
    }
    
    let h1Prime = hPrime(a1Prime, b1)
    let h2Prime = hPrime(a2Prime, b2)
    
    // Calculate ΔL', ΔC', ΔH'
    let deltaLPrime = L2 - L1
    let deltaCPrime = C2Prime - C1Prime
    
    var deltahPrime: Double
    if C1Prime * C2Prime == 0 {
        deltahPrime = 0
    } else if abs(h2Prime - h1Prime) <= 180 {
        deltahPrime = h2Prime - h1Prime
    } else if h2Prime - h1Prime > 180 {
        deltahPrime = h2Prime - h1Prime - 360
    } else {
        deltahPrime = h2Prime - h1Prime + 360
    }
    
    let deltaHPrime = 2 * sqrt(C1Prime * C2Prime) * sin(deltahPrime * .pi / 360.0)
    
    // Calculate CIEDE2000
    let Lbar = (L1 + L2) / 2.0
    let CbarPrime = (C1Prime + C2Prime) / 2.0
    
    var hbarPrime: Double
    if C1Prime * C2Prime == 0 {
        hbarPrime = h1Prime + h2Prime
    } else if abs(h1Prime - h2Prime) <= 180 {
        hbarPrime = (h1Prime + h2Prime) / 2.0
    } else if h1Prime + h2Prime < 360 {
        hbarPrime = (h1Prime + h2Prime + 360) / 2.0
    } else {
        hbarPrime = (h1Prime + h2Prime - 360) / 2.0
    }
    
    let T = 1 - 0.17 * cos((hbarPrime - 30) * .pi / 180.0)
            + 0.24 * cos(2 * hbarPrime * .pi / 180.0)
            + 0.32 * cos((3 * hbarPrime + 6) * .pi / 180.0)
            - 0.20 * cos((4 * hbarPrime - 63) * .pi / 180.0)
    
    let deltaTheta = 30 * exp(-pow((hbarPrime - 275) / 25.0, 2))
    
    let CbarPrime7 = pow(CbarPrime, 7)
    let RC = 2 * sqrt(CbarPrime7 / (CbarPrime7 + pow(25.0, 7)))
    
    let Lbar50sq = (Lbar - 50) * (Lbar - 50)
    let SL = 1 + (0.015 * Lbar50sq) / sqrt(20 + Lbar50sq)
    let SC = 1 + 0.045 * CbarPrime
    let SH = 1 + 0.015 * CbarPrime * T
    
    let RT = -sin(2 * deltaTheta * .pi / 180.0) * RC
    
    let dL = deltaLPrime / (kL * SL)
    let dC = deltaCPrime / (kC * SC)
    let dH = deltaHPrime / (kH * SH)
    
    return sqrt(dL*dL + dC*dC + dH*dH + RT * dC * dH)
}

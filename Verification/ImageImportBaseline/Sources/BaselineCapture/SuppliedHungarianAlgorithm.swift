// SPDX-License-Identifier: GPL-2.0-or-later
// Copyright (C) 2026 Jozsef Schaffer
// Test-only capture of supplied native helpers; no production import path is replaced.

//
//  HungarianAlgorithm.swift
//  c64 shader
//
//  Implementation of the Hungarian algorithm for optimal assignment problems
//

import Foundation

/// Solves the Linear Sum Assignment Problem using the Hungarian algorithm.
/// Given a cost matrix, finds the optimal one-to-one assignment that minimizes total cost.
/// Returns an array where result[i] = j means row i is assigned to column j.
func hungarianAlgorithm(costMatrix: [[Double]]) -> [Int] {
    let n = costMatrix.count
    guard n > 0 else { return [] }
    let m = costMatrix[0].count
    guard m >= n else { return Array(0..<n) } // Need at least as many columns as rows
    
    // Use 1-based indexing internally for clarity (classic Hungarian implementation)
    // u[i] = potential for worker i, v[j] = potential for job j
    var u = [Double](repeating: 0, count: n + 1)
    var v = [Double](repeating: 0, count: m + 1)
    // p[j] = which row is assigned to column j (0 means unassigned)
    var p = [Int](repeating: 0, count: m + 1)
    // way[j] = previous column in augmenting path
    var way = [Int](repeating: 0, count: m + 1)
    
    for i in 1...n {
        // Start augmenting path from row i
        p[0] = i
        var j0 = 0 // Current column (0 is virtual)
        
        var minv = [Double](repeating: Double.greatestFiniteMagnitude, count: m + 1)
        var used = [Bool](repeating: false, count: m + 1)
        
        repeat {
            used[j0] = true
            let i0 = p[j0]
            var delta = Double.greatestFiniteMagnitude
            var j1 = 0
            
            for j in 1...m {
                if !used[j] {
                    // Cost with potentials
                    let cost = costMatrix[i0 - 1][j - 1] - u[i0] - v[j]
                    if cost < minv[j] {
                        minv[j] = cost
                        way[j] = j0
                    }
                    if minv[j] < delta {
                        delta = minv[j]
                        j1 = j
                    }
                }
            }
            
            // Update potentials
            for j in 0...m {
                if used[j] {
                    u[p[j]] += delta
                    v[j] -= delta
                } else {
                    minv[j] -= delta
                }
            }
            
            j0 = j1
        } while p[j0] != 0
        
        // Reconstruct path
        repeat {
            let j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
        } while j0 != 0
    }
    
    // Build result: for each row i, find which column j it's assigned to
    var result = [Int](repeating: 0, count: n)
    for j in 1...m {
        if p[j] > 0 && p[j] <= n {
            result[p[j] - 1] = j - 1
        }
    }
    
    return result
}

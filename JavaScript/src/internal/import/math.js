// Port of the native C64ImportMapping perceptual costs and assignment solver.

export function rgbToLab({ r, g, b }) {
  const linear = (c) => {
    const n = c / 255;
    return n <= 0.04045 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };

  const rl = linear(r),
    gl = linear(g),
    bl = linear(b);
  const x = rl * 0.4124564 + gl * 0.3575761 + bl * 0.1804375;
  const y = rl * 0.2126729 + gl * 0.7151522 + bl * 0.072175;
  const z = rl * 0.0193339 + gl * 0.119192 + bl * 0.9503041;

  const f = (v) => (v > 0.008856 ? Math.pow(v, 1 / 3) : 7.787 * v + 16 / 116);

  const fx = f(x / 0.95047),
    fy = f(y),
    fz = f(z / 1.08883);
  return { L: 116 * fy - 16, a: 500 * (fx - fy), b: 200 * (fy - fz) };
}

export function ciede2000(lab1, lab2) {
  const c1 = Math.sqrt(lab1.a * lab1.a + lab1.b * lab1.b),
    c2 = Math.sqrt(lab2.a * lab2.a + lab2.b * lab2.b);
  const cBar = (c1 + c2) / 2;
  const g = 0.5 * (1 - Math.sqrt(Math.pow(cBar, 7) / (Math.pow(cBar, 7) + Math.pow(25, 7))));
  const a1 = lab1.a * (1 + g),
    a2 = lab2.a * (1 + g);
  const cp1 = Math.sqrt(a1 * a1 + lab1.b * lab1.b),
    cp2 = Math.sqrt(a2 * a2 + lab2.b * lab2.b);

  const hue = (a, b) => {
    if (a === 0 && b === 0) {
      return 0;
    }
    let h = (Math.atan2(b, a) * 180) / Math.PI;
    if (h < 0) {
      h += 360;
    }
    return h;
  };

  const h1 = hue(a1, lab1.b),
    h2 = hue(a2, lab2.b);
  const dl = lab2.L - lab1.L,
    dc = cp2 - cp1;
  let dhComponent;
  if (cp1 * cp2 === 0) {
    dhComponent = 0;
  } else if (Math.abs(h2 - h1) <= 180) {
    dhComponent = h2 - h1;
  } else if (h2 - h1 > 180) {
    dhComponent = h2 - h1 - 360;
  } else {
    dhComponent = h2 - h1 + 360;
  }
  const dh = 2 * Math.sqrt(cp1 * cp2) * Math.sin((dhComponent * Math.PI) / 360);
  const lBar = (lab1.L + lab2.L) / 2,
    cBarPrime = (cp1 + cp2) / 2;
  let hBar;
  if (cp1 * cp2 === 0) {
    hBar = h1 + h2;
  } else if (Math.abs(h1 - h2) <= 180) {
    hBar = (h1 + h2) / 2;
  } else if (h1 + h2 < 360) {
    hBar = (h1 + h2 + 360) / 2;
  } else {
    hBar = (h1 + h2 - 360) / 2;
  }
  const t =
    1 -
    0.17 * Math.cos(((hBar - 30) * Math.PI) / 180) +
    0.24 * Math.cos((2 * hBar * Math.PI) / 180) +
    0.32 * Math.cos(((3 * hBar + 6) * Math.PI) / 180) -
    0.2 * Math.cos(((4 * hBar - 63) * Math.PI) / 180);
  const theta = 30 * Math.exp(-Math.pow((hBar - 275) / 25, 2));
  const rc = 2 * Math.sqrt(Math.pow(cBarPrime, 7) / (Math.pow(cBarPrime, 7) + Math.pow(25, 7)));
  const lSquared = (lBar - 50) * (lBar - 50);
  const sl = 1 + (0.015 * lSquared) / Math.sqrt(20 + lSquared),
    sc = 1 + 0.045 * cBarPrime,
    sh = 1 + 0.015 * cBarPrime * t;
  const rt = -Math.sin((2 * theta * Math.PI) / 180) * rc;
  const dL = dl / sl,
    dC = dc / sc,
    dH = dh / sh;
  return Math.sqrt(dL * dL + dC * dC + dH * dH + rt * dC * dH);
}

// Rows are source colors; columns are available C64 indices. The solver uses
// one-based indices, with column 0 as the augmenting-path root.
// Ascending columns and strict '<' comparisons preserve native assignment ties.
export function hungarianAssignment(costs) {
  const rowCount = costs.length;
  if (rowCount === 0) {
    return [];
  }
  const columnCount = costs[0].length;
  if (columnCount < rowCount) {
    throw new RangeError("assignment requires at least as many columns as rows");
  }
  const rowPotential = new Float64Array(rowCount + 1),
    columnPotential = new Float64Array(columnCount + 1),
    assignedRow = new Int32Array(columnCount + 1),
    previousColumn = new Int32Array(columnCount + 1);
  for (let row = 1; row <= rowCount; row++) {
    assignedRow[0] = row;
    let currentColumn = 0;
    const minimumCost = new Float64Array(columnCount + 1).fill(Number.MAX_VALUE),
      visitedColumns = new Uint8Array(columnCount + 1);
    do {
      visitedColumns[currentColumn] = 1;
      const currentRow = assignedRow[currentColumn];
      let delta = Number.MAX_VALUE,
        nextColumn = 0;
      for (let column = 1; column <= columnCount; column++) {
        if (visitedColumns[column]) {
          continue;
        }
        const cost =
          costs[currentRow - 1][column - 1] - rowPotential[currentRow] - columnPotential[column];
        if (cost < minimumCost[column]) {
          minimumCost[column] = cost;
          previousColumn[column] = currentColumn;
        }
        if (minimumCost[column] < delta) {
          delta = minimumCost[column];
          nextColumn = column;
        }
      }
      for (let column = 0; column <= columnCount; column++) {
        if (visitedColumns[column]) {
          rowPotential[assignedRow[column]] += delta;
          columnPotential[column] -= delta;
        } else {
          minimumCost[column] -= delta;
        }
      }
      currentColumn = nextColumn;
    } while (assignedRow[currentColumn] !== 0);
    do {
      const nextColumn = previousColumn[currentColumn];
      assignedRow[currentColumn] = assignedRow[nextColumn];
      currentColumn = nextColumn;
    } while (currentColumn !== 0);
  }
  const result = new Array(rowCount).fill(0);
  for (let column = 1; column <= columnCount; column++) {
    if (assignedRow[column] > 0 && assignedRow[column] <= rowCount) {
      result[assignedRow[column] - 1] = column - 1;
    }
  }
  return result;
}

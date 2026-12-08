// Linear regression from scratch (ordinary least squares), no libraries.
//
// We want coefficients b so that  y ≈ b0*x0 + b1*x1 + ... (x0 = 1 for the
// intercept). Least squares picks the b that makes the total squared error
// smallest; the answer solves the "normal equations":  (XᵀX) b = Xᵀy.

export type Fit = { coef: number[]; r2: number; mae: number; n: number };

// Fits y ≈ X·b. Each row of X is one sample's features (start it with 1 for
// an intercept). ridge: a tiny penalty that keeps the math stable when two
// features move together (not applied to the intercept).
export function fitLinear(X: number[][], y: number[], ridge = 1e-6): number[] {
  const k = X[0]?.length ?? 0;
  // A = XᵀX + ridge·I,  v = Xᵀy
  const A = Array.from({ length: k }, () => new Array<number>(k).fill(0));
  const v = new Array<number>(k).fill(0);
  X.forEach((row, n) => {
    for (let i = 0; i < k; i++) {
      v[i]! += row[i]! * y[n]!;
      for (let j = 0; j < k; j++) A[i]![j]! += row[i]! * row[j]!;
    }
  });
  for (let i = 1; i < k; i++) A[i]![i]! += ridge * X.length;
  return solve(A, v);
}

export const predict = (coef: number[], x: number[]) => coef.reduce((s, b, i) => s + b * x[i]!, 0);

// How good a fit is on some samples:
//   r2  = share of the ups and downs in y the model explains (1 = perfect,
//         0 = no better than always guessing the average)
//   mae = average size of the error, in y's units
export function score(coef: number[], X: number[][], y: number[]): Fit {
  const mean = y.reduce((a, b) => a + b, 0) / (y.length || 1);
  let ssRes = 0, ssTot = 0, abs = 0;
  X.forEach((x, i) => {
    const err = y[i]! - predict(coef, x);
    ssRes += err * err;
    ssTot += (y[i]! - mean) ** 2;
    abs += Math.abs(err);
  });
  return { coef, r2: ssTot > 0 ? 1 - ssRes / ssTot : 0, mae: abs / (y.length || 1), n: y.length };
}

// Solves A·x = b with Gaussian elimination (A is small: one row per feature).
function solve(A: number[][], b: number[]): number[] {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]!]);
  for (let col = 0; col < n; col++) {
    // swap in the row with the biggest value in this column (more accurate)
    let best = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(M[r]![col]!) > Math.abs(M[best]![col]!)) best = r;
    [M[col], M[best]] = [M[best]!, M[col]!];
    const pivot = M[col]![col]!;
    if (Math.abs(pivot) < 1e-12) continue; // feature never varies: leave it at 0
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = M[r]![col]! / pivot;
      for (let c = col; c <= n; c++) M[r]![c]! -= f * M[col]![c]!;
    }
  }
  return M.map((row, i) => (Math.abs(row[i]!) < 1e-12 ? 0 : row[n]! / row[i]!));
}

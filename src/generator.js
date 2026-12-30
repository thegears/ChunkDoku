import { DEFAULT_CLUES_TO_REMOVE, getChunkSpec } from "./constants.js";

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createEmptyGrid(size = 8) {
  return Array.from({ length: size }, () => Array(size).fill(0));
}

function getCandidates(grid, row, col, size, boxRows, boxCols, forbiddenCells = null) {
  const used = new Uint8Array(size + 1);

  for (let i = 0; i < size; i++) {
    used[grid[row][i]] = 1;
    used[grid[i][col]] = 1;
  }

  const br = Math.floor(row / boxRows) * boxRows;
  const bc = Math.floor(col / boxCols) * boxCols;
  for (let r = br; r < br + boxRows; r++) {
    for (let c = bc; c < bc + boxCols; c++) {
      used[grid[r][c]] = 1;
    }
  }

  const mask = forbiddenCells ? forbiddenCells[row * size + col] : 0;
  const candidates = [];
  for (let d = 1; d <= size; d++) {
    if (!used[d] && !(mask & (1 << d))) candidates.push(d);
  }
  return candidates;
}

export function isInitialGridValid(grid, size = grid.length) {
  const { boxRows, boxCols } = getChunkSpec(size);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const val = grid[r][c];
      if (!val) continue;
      if (val < 1 || val > size) return false;
      grid[r][c] = 0;
      const ok = getCandidates(grid, r, c, size, boxRows, boxCols).includes(val);
      grid[r][c] = val;
      if (!ok) return false;
    }
  }
  return true;
}

/**
 * Strictly validates that every row, column, and sub-box contains digits 1..size
 * EXACTLY ONCE (no zeros, no duplicates, no out-of-range values).
 */
export function validateBoard(grid, size = grid?.length) {
  if (!Array.isArray(grid) || grid.length !== size) return false;
  const { boxRows, boxCols } = getChunkSpec(size);
  const fullMask = ((1 << (size + 1)) - 2) >>> 0; // bits 1..size all set

  // Check rows & cols
  for (let i = 0; i < size; i++) {
    if (!Array.isArray(grid[i]) || grid[i].length !== size) return false;
    let rMask = 0;
    let cMask = 0;
    for (let j = 0; j < size; j++) {
      const rv = grid[i][j];
      const cv = grid[j][i];
      if (!(rv >= 1 && rv <= size) || !(cv >= 1 && cv <= size)) return false;
      const rBit = 1 << rv;
      const cBit = 1 << cv;
      if ((rMask & rBit) || (cMask & cBit)) return false;
      rMask |= rBit;
      cMask |= cBit;
    }
    if (rMask !== fullMask || cMask !== fullMask) return false;
  }

  // Check sub-boxes
  for (let br = 0; br < size; br += boxRows) {
    for (let bc = 0; bc < size; bc += boxCols) {
      let bMask = 0;
      for (let r = br; r < br + boxRows; r++) {
        for (let c = bc; c < bc + boxCols; c++) {
          const v = grid[r][c];
          const bit = 1 << v;
          if (bMask & bit) return false;
          bMask |= bit;
        }
      }
      if (bMask !== fullMask) return false;
    }
  }

  return true;
}

/**
 * Variable-size MRV backtracking Sudoku solver (supports 2x2, 4x4, 6x6, 8x8).
 * Respects all pre-filled cells in `baseGrid` and optional per-cell
 * `forbiddenCells` bitmasks (preventing future bridge row/col conflicts).
 */
export function solveGrid(
  baseGrid,
  { randomize = true, maxSteps = 120000, forbiddenCells = null, size = baseGrid.length } = {}
) {
  const { boxRows, boxCols } = getChunkSpec(size);
  const grid = baseGrid.map((row) => row.slice());
  if (!isInitialGridValid(grid, size)) return null;

  let steps = 0;

  function backtrack() {
    if (++steps > maxSteps) return false;

    let bestRow = -1;
    let bestCol = -1;
    let bestCandidates = null;

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (grid[r][c] !== 0) continue;
        const candidates = getCandidates(grid, r, c, size, boxRows, boxCols, forbiddenCells);
        if (candidates.length === 0) return false;
        if (!bestCandidates || candidates.length < bestCandidates.length) {
          bestRow = r;
          bestCol = c;
          bestCandidates = candidates;
          if (candidates.length === 1) break;
        }
      }
      if (bestCandidates && bestCandidates.length === 1) break;
    }

    if (bestRow === -1) return true;

    const order = randomize ? shuffle(bestCandidates) : bestCandidates;
    for (const num of order) {
      grid[bestRow][bestCol] = num;
      if (backtrack()) return true;
      grid[bestRow][bestCol] = 0;
    }
    return false;
  }

  return backtrack() ? grid : null;
}

/**
 * Generates a variable-size puzzle chunk (2x2, 4x4, 6x6, 8x8)
 * given pre-existing corner constraints.
 * Returns { solution, puzzle, fixedMask } or null if constraints conflict.
 */
export function generateChunkPuzzle(
  prefilledGrid,
  cluesToRemove = DEFAULT_CLUES_TO_REMOVE,
  { forbiddenCells = null, size = prefilledGrid?.length || 8 } = {}
) {
  const base = prefilledGrid || createEmptyGrid(size);
  let solution = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    const candidate = solveGrid(base, { randomize: true, forbiddenCells, size });
    if (candidate && validateBoard(candidate, size)) {
      solution = candidate;
      break;
    }
  }
  if (!solution) return null;

  const puzzle = solution.map((row) => row.slice());
  const fixedMask = Array.from({ length: size }, (_, r) =>
    Array.from({ length: size }, (_, c) => base[r][c] !== 0)
  );

  // Only remove cells that are not locked by overlapping neighbor chunks
  const removable = [];
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!fixedMask[r][c]) removable.push([r, c]);
    }
  }
  shuffle(removable);

  // Keep a proportional handful of fresh clues so every size plays smoothly
  const minFreshClues = Math.max(2, Math.floor(size * 0.9));
  const targetRemovals = Math.min(cluesToRemove, Math.max(0, removable.length - minFreshClues));
  for (let i = 0; i < targetRemovals; i++) {
    const [r, c] = removable[i];
    puzzle[r][c] = 0;
  }

  return { solution, puzzle, fixedMask };
}

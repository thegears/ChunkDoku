import { BOX_SIZE, CHUNK_SIZE, DEFAULT_CLUES_TO_REMOVE } from "./constants.js";

function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createEmptyGrid() {
  return Array.from({ length: CHUNK_SIZE }, () => Array(CHUNK_SIZE).fill(0));
}

function getCandidates(grid, row, col) {
  const used = new Uint8Array(10);

  for (let i = 0; i < CHUNK_SIZE; i++) {
    used[grid[row][i]] = 1;
    used[grid[i][col]] = 1;
  }

  const br = Math.floor(row / BOX_SIZE) * BOX_SIZE;
  const bc = Math.floor(col / BOX_SIZE) * BOX_SIZE;
  for (let r = br; r < br + BOX_SIZE; r++) {
    for (let c = bc; c < bc + BOX_SIZE; c++) {
      used[grid[r][c]] = 1;
    }
  }

  const candidates = [];
  for (let d = 1; d <= 9; d++) {
    if (!used[d]) candidates.push(d);
  }
  return candidates;
}

export function isInitialGridValid(grid) {
  for (let r = 0; r < CHUNK_SIZE; r++) {
    for (let c = 0; c < CHUNK_SIZE; c++) {
      const val = grid[r][c];
      if (!val) continue;
      if (val < 1 || val > 9) return false;
      grid[r][c] = 0;
      const ok = getCandidates(grid, r, c).includes(val);
      grid[r][c] = val;
      if (!ok) return false;
    }
  }
  return true;
}

/**
 * Constrained MRV backtracking solver.
 * Respects all pre-filled cells in `baseGrid`.
 */
export function solveGrid(baseGrid, { randomize = true, maxSteps = 120000 } = {}) {
  const grid = baseGrid.map((row) => row.slice());
  if (!isInitialGridValid(grid)) return null;

  let steps = 0;

  function backtrack() {
    if (++steps > maxSteps) return false;

    let bestRow = -1;
    let bestCol = -1;
    let bestCandidates = null;

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
        if (grid[r][c] !== 0) continue;
        const candidates = getCandidates(grid, r, c);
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
 * Generates a puzzle chunk given pre-existing corner constraints.
 * Returns { solution, puzzle, fixedMask } or null if constraints conflict.
 */
export function generateChunkPuzzle(prefilledGrid, cluesToRemove = DEFAULT_CLUES_TO_REMOVE) {
  const base = prefilledGrid || createEmptyGrid();
  const solution = solveGrid(base, { randomize: true });
  if (!solution) return null;

  const puzzle = solution.map((row) => row.slice());
  const fixedMask = Array.from({ length: CHUNK_SIZE }, (_, r) =>
    Array.from({ length: CHUNK_SIZE }, (_, c) => base[r][c] !== 0)
  );

  // Only remove cells that are not locked by overlapping neighbor chunks
  const removable = [];
  for (let r = 0; r < CHUNK_SIZE; r++) {
    for (let c = 0; c < CHUNK_SIZE; c++) {
      if (!fixedMask[r][c]) removable.push([r, c]);
    }
  }
  shuffle(removable);

  // Keep at least a handful of fresh clues in non-overlapping cells
  const targetRemovals = Math.min(cluesToRemove, Math.max(0, removable.length - 10));
  for (let i = 0; i < targetRemovals; i++) {
    const [r, c] = removable[i];
    puzzle[r][c] = 0;
  }

  return { solution, puzzle, fixedMask };
}

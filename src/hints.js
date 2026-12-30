import { getChunkSpec } from "./constants.js";
import { getCellCandidates } from "./relics.js";

/**
 * Finds the most instructive logical next move in the given active chunk
 * (supports variable sizes 2x2, 4x4, 6x6, 8x8):
 * 1) Naked Single (Tek Aday)
 * 2) Hidden Single (Gizli Tek) in box, row, or column
 * 3) Fallback: cell with the fewest remaining candidates
 */
export function findSmartHint(game, chunk) {
  if (!chunk) return null;
  const size = chunk.size || 8;
  const { boxRows, boxCols } = getChunkSpec(size);
  const x0 = chunk.x0;
  const y0 = chunk.y0;
  const boxesVert = size / boxRows;
  const boxesHoriz = size / boxCols;

  const emptyCells = [];

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const gx = x0 + c;
      const gy = y0 + r;
      const cell = game.getCell(gx, gy);
      if (!cell || cell.fixed || cell.value !== 0) continue;
      const cands = getCellCandidates(game, gx, gy);
      emptyCells.push({
        gx,
        gy,
        row: r,
        col: c,
        boxRow: Math.floor(r / boxRows),
        boxCol: Math.floor(c / boxCols),
        cands,
        solution: cell.solution,
      });
    }
  }

  if (emptyCells.length === 0) return null;

  const makeHint = (type, scope, s, value, boxRow = s.boxRow, boxCol = s.boxCol) => ({
    type,
    scope,
    gx: s.gx,
    gy: s.gy,
    row: s.row,
    col: s.col,
    boxRow,
    boxCol,
    chunkCx: chunk.cx,
    chunkCy: chunk.cy,
    chunkX0: x0,
    chunkY0: y0,
    chunkSize: size,
    boxRows,
    boxCols,
    value,
    candidates: s.cands,
  });

  // 1) Naked Single
  const naked = emptyCells.find((item) => item.cands.length === 1);
  if (naked) return makeHint("naked_single", "cell", naked, naked.cands[0]);

  // 2) Hidden Single in sub-box
  for (let br = 0; br < boxesVert; br++) {
    for (let bc = 0; bc < boxesHoriz; bc++) {
      for (let d = 1; d <= size; d++) {
        const spots = emptyCells.filter(
          (item) => item.boxRow === br && item.boxCol === bc && item.cands.includes(d)
        );
        if (spots.length === 1) return makeHint("hidden_single", "box", spots[0], d, br, bc);
      }
    }
  }

  // 2b) Hidden Single in row
  for (let r = 0; r < size; r++) {
    for (let d = 1; d <= size; d++) {
      const spots = emptyCells.filter((item) => item.row === r && item.cands.includes(d));
      if (spots.length === 1) return makeHint("hidden_single", "row", spots[0], d);
    }
  }

  // 2c) Hidden Single in column
  for (let c = 0; c < size; c++) {
    for (let d = 1; d <= size; d++) {
      const spots = emptyCells.filter((item) => item.col === c && item.cands.includes(d));
      if (spots.length === 1) return makeHint("hidden_single", "col", spots[0], d);
    }
  }

  // 3) Fallback: fewest candidates cell
  emptyCells.sort((a, b) => a.cands.length - b.cands.length);
  const best = emptyCells[0];
  return makeHint("least_candidates", "cell", best, best.solution);
}

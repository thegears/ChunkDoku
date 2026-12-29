import { BOX_SIZE, CHUNK_SIZE, STEP } from "./constants.js";
import { getCellCandidates } from "./relics.js";

/**
 * Finds the most instructive logical next move in the given active chunk:
 * 1) Naked Single (Tek Aday)
 * 2) Hidden Single (Gizli Tek) in box, row, or column
 * 3) Fallback: cell with the fewest remaining candidates
 */
export function findSmartHint(game, chunk) {
  if (!chunk) return null;
  const x0 = chunk.cx * STEP;
  const y0 = chunk.cy * STEP;

  const emptyCells = [];
  const candidateMap = new Map();

  for (let r = 0; r < CHUNK_SIZE; r++) {
    for (let c = 0; c < CHUNK_SIZE; c++) {
      const gx = x0 + c;
      const gy = y0 + r;
      const cell = game.getCell(gx, gy);
      if (!cell || cell.fixed || cell.value !== 0) continue;
      const cands = getCellCandidates(game, gx, gy);
      const info = { gx, gy, row: r, col: c, boxRow: Math.floor(r / BOX_SIZE), boxCol: Math.floor(c / BOX_SIZE), cands, solution: cell.solution };
      emptyCells.push(info);
      candidateMap.set(`${gx},${gy}`, cands);
    }
  }

  if (emptyCells.length === 0) return null;

  // 1) Naked Single
  const naked = emptyCells.find((item) => item.cands.length === 1);
  if (naked) {
    return {
      type: "naked_single",
      scope: "cell",
      gx: naked.gx,
      gy: naked.gy,
      row: naked.row,
      col: naked.col,
      boxRow: naked.boxRow,
      boxCol: naked.boxCol,
      chunkCx: chunk.cx,
      chunkCy: chunk.cy,
      value: naked.cands[0],
      candidates: naked.cands,
    };
  }

  // 2) Hidden Single in 3x3 box
  for (let br = 0; br < BOX_SIZE; br++) {
    for (let bc = 0; bc < BOX_SIZE; bc++) {
      for (let d = 1; d <= 9; d++) {
        const spots = emptyCells.filter(
          (item) => item.boxRow === br && item.boxCol === bc && item.cands.includes(d)
        );
        if (spots.length === 1) {
          const s = spots[0];
          return {
            type: "hidden_single",
            scope: "box",
            gx: s.gx,
            gy: s.gy,
            row: s.row,
            col: s.col,
            boxRow: br,
            boxCol: bc,
            chunkCx: chunk.cx,
            chunkCy: chunk.cy,
            value: d,
            candidates: s.cands,
          };
        }
      }
    }
  }

  // 2b) Hidden Single in row
  for (let r = 0; r < CHUNK_SIZE; r++) {
    for (let d = 1; d <= 9; d++) {
      const spots = emptyCells.filter((item) => item.row === r && item.cands.includes(d));
      if (spots.length === 1) {
        const s = spots[0];
        return {
          type: "hidden_single",
          scope: "row",
          gx: s.gx,
          gy: s.gy,
          row: r,
          col: s.col,
          boxRow: s.boxRow,
          boxCol: s.boxCol,
          chunkCx: chunk.cx,
          chunkCy: chunk.cy,
          value: d,
          candidates: s.cands,
        };
      }
    }
  }

  // 2c) Hidden Single in column
  for (let c = 0; c < CHUNK_SIZE; c++) {
    for (let d = 1; d <= 9; d++) {
      const spots = emptyCells.filter((item) => item.col === c && item.cands.includes(d));
      if (spots.length === 1) {
        const s = spots[0];
        return {
          type: "hidden_single",
          scope: "col",
          gx: s.gx,
          gy: s.gy,
          row: s.row,
          col: c,
          boxRow: s.boxRow,
          boxCol: s.boxCol,
          chunkCx: chunk.cx,
          chunkCy: chunk.cy,
          value: d,
          candidates: s.cands,
        };
      }
    }
  }

  // 3) Fallback: fewest candidates cell
  emptyCells.sort((a, b) => a.cands.length - b.cands.length);
  const best = emptyCells[0];
  return {
    type: "least_candidates",
    scope: "cell",
    gx: best.gx,
    gy: best.gy,
    row: best.row,
    col: best.col,
    boxRow: best.boxRow,
    boxCol: best.boxCol,
    chunkCx: chunk.cx,
    chunkCy: chunk.cy,
    value: best.solution,
    candidates: best.cands,
  };
}

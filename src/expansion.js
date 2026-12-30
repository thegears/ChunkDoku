import { CELL_SIZE, CHUNK_SIZE, getBridgeSize } from "./constants.js";

export function rectsOverlapStrict(ax0, ay0, aSz, bx0, by0, bSz) {
  return (
    Math.min(ax0 + aSz, bx0 + bSz) > Math.max(ax0, bx0) &&
    Math.min(ay0 + aSz, by0 + bSz) > Math.max(ay0, by0)
  );
}

/**
 * Returns true if rect A overlaps rect B in ANY way other than a clean
 * diagonal corner bridge (<= 2x2 sitting strictly in a corner of both rects).
 */
export function hasBadOverlap(ax0, ay0, aSz, bx0, by0, bSz) {
  const ix0 = Math.max(ax0, bx0);
  const iy0 = Math.max(ay0, by0);
  const ix1 = Math.min(ax0 + aSz, bx0 + bSz);
  const iy1 = Math.min(ay0 + aSz, by0 + bSz);
  const ow = ix1 - ix0;
  const oh = iy1 - iy0;
  if (ow <= 0 || oh <= 0) return false;

  const minSz = Math.min(aSz, bSz);
  if (ow > 2 || oh > 2) return true;
  if (ow >= minSz || oh >= minSz) return true;

  const atACornerX = ix0 === ax0 || ix1 === ax0 + aSz;
  const atACornerY = iy0 === ay0 || iy1 === ay0 + aSz;
  const atBCornerX = ix0 === bx0 || ix1 === bx0 + bSz;
  const atBCornerY = iy0 === by0 || iy1 === by0 + bSz;
  return !(atACornerX && atACornerY && atBCornerX && atBCornerY);
}

/**
 * Returns true if rect A and rect B share at least one cell (bridge/overlap)
 * OR touch directly along a horizontal/vertical edge (no empty gap between them).
 */
export function hasBridgeContact(ax0, ay0, aSz, bx0, by0, bSz) {
  const ox0 = Math.max(ax0, bx0);
  const oy0 = Math.max(ay0, by0);
  const ox1 = Math.min(ax0 + aSz, bx0 + bSz);
  const oy1 = Math.min(ay0 + aSz, by0 + bSz);
  if (ox1 > ox0 && oy1 > oy0) return true; // shared corner / bridge cells
  if (ox1 === ox0 && oy1 > oy0) return true; // flush vertical edge
  if (oy1 === oy0 && ox1 > ox0) return true; // flush horizontal edge
  return false;
}

export function computeNeighborPlacement(parent, dx, dy, nextSize) {
  const bridge = getBridgeSize(parent.size, nextSize);
  const x0 = dx > 0 ? parent.x0 + parent.size - bridge : parent.x0 - nextSize + bridge;
  const y0 = dy > 0 ? parent.y0 + parent.size - bridge : parent.y0 - nextSize + bridge;
  return { x0, y0, size: nextSize, bridge };
}

export function isSlotCollidingWithChunks(x0, y0, size, chunksIterable) {
  for (const c of chunksIterable) {
    if (c.superseded) continue;
    const cSz = c.size || CHUNK_SIZE;
    const ow = Math.min(x0 + size, c.x0 + cSz) - Math.max(x0, c.x0);
    const oh = Math.min(y0 + size, c.y0 + cSz) - Math.max(y0, c.y0);
    if (ow <= 0 || oh <= 0) continue;
    const expectedBridge = getBridgeSize(size, cSz);
    if (ow !== expectedBridge || oh !== expectedBridge) return true;
    if (hasBadOverlap(x0, y0, size, c.x0, c.y0, cSz)) return true;
  }
  return false;
}

export function overlapsAnyChunk(x0, y0, size, chunksIterable) {
  for (const c of chunksIterable) {
    if (c.superseded) continue;
    if (rectsOverlapStrict(x0, y0, size, c.x0, c.y0, c.size || CHUNK_SIZE)) {
      return true;
    }
  }
  return false;
}

export function overlapsAnySlot(x0, y0, size, slotsIterable) {
  for (const s of slotsIterable) {
    if (rectsOverlapStrict(x0, y0, size, s.x0, s.y0, s.size)) {
      return true;
    }
  }
  return false;
}

export function isConnectedToChunks(x0, y0, size, chunksIterable) {
  for (const c of chunksIterable) {
    if (c.superseded) continue;
    if (hasBridgeContact(x0, y0, size, c.x0, c.y0, c.size || CHUNK_SIZE)) {
      return true;
    }
  }
  return false;
}

export function computeEnclosedVoidCells(activeChunks) {
  if (!activeChunks || activeChunks.length < 3) return new Set();

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const c of activeChunks) {
    const sz = c.size || CHUNK_SIZE;
    if (c.x0 < minX) minX = c.x0;
    if (c.y0 < minY) minY = c.y0;
    if (c.x0 + sz - 1 > maxX) maxX = c.x0 + sz - 1;
    if (c.y0 + sz - 1 > maxY) maxY = c.y0 + sz - 1;
  }

  const spanW = maxX - minX + 1;
  const spanH = maxY - minY + 1;
  if (spanW * spanH > 60000) return new Set();

  const exMinX = minX - 1;
  const exMinY = minY - 1;
  const exMaxX = maxX + 1;
  const exMaxY = maxY + 1;
  const exW = exMaxX - exMinX + 1;
  const exH = exMaxY - exMinY + 1;
  const gridLen = exW * exH;
  const stateGrid = new Uint8Array(gridLen);

  for (const c of activeChunks) {
    const sz = c.size || CHUNK_SIZE;
    for (let r = 0; r < sz; r++) {
      const rowOff = (c.y0 + r - exMinY) * exW;
      for (let col = 0; col < sz; col++) {
        stateGrid[rowOff + (c.x0 + col - exMinX)] = 1;
      }
    }
  }

  const stack = [0];
  stateGrid[0] = 2;
  while (stack.length > 0) {
    const idx = stack.pop();
    const x = idx % exW;
    const y = (idx - x) / exW;
    if (x > 0 && stateGrid[idx - 1] === 0) { stateGrid[idx - 1] = 2; stack.push(idx - 1); }
    if (x + 1 < exW && stateGrid[idx + 1] === 0) { stateGrid[idx + 1] = 2; stack.push(idx + 1); }
    if (y > 0 && stateGrid[idx - exW] === 0) { stateGrid[idx - exW] = 2; stack.push(idx - exW); }
    if (y + 1 < exH && stateGrid[idx + exW] === 0) { stateGrid[idx + exW] = 2; stack.push(idx + exW); }
  }

  const visited = new Uint8Array(gridLen);
  const nextCellSet = new Set();
  for (let y = 1; y < exH - 1; y++) {
    const rowOff = y * exW;
    for (let x = 1; x < exW - 1; x++) {
      const startIdx = rowOff + x;
      if (stateGrid[startIdx] !== 0 || visited[startIdx]) continue;
      const q = [startIdx];
      visited[startIdx] = 1;
      for (let head = 0; head < q.length; head++) {
        const idx = q[head];
        const lx = idx % exW;
        const ly = (idx - lx) / exW;
        if (lx > 0 && stateGrid[idx - 1] === 0 && !visited[idx - 1]) { visited[idx - 1] = 1; q.push(idx - 1); }
        if (lx + 1 < exW && stateGrid[idx + 1] === 0 && !visited[idx + 1]) { visited[idx + 1] = 1; q.push(idx + 1); }
        if (ly > 0 && stateGrid[idx - exW] === 0 && !visited[idx - exW]) { visited[idx - exW] = 1; q.push(idx - exW); }
        if (ly + 1 < exH && stateGrid[idx + exW] === 0 && !visited[idx + exW]) { visited[idx + exW] = 1; q.push(idx + exW); }
      }
      if (q.length >= 1 && q.length <= 200) {
        for (const idx of q) {
          const lx = idx % exW;
          const ly = (idx - lx) / exW;
          nextCellSet.add(`${exMinX + lx},${exMinY + ly}`);
        }
      }
    }
  }
  return nextCellSet;
}

/**
 * Larger-chunk-wins rule + BFS connectivity guard.
 * Returns remaining active chunks so callers can update expansion flags.
 */
export function recomputeSuperseded(chunksMap) {
  const all = Array.from(chunksMap.values());
  if (all.length === 0) return [];
  for (const c of all) c.superseded = false;

  for (let i = 0; i < all.length; i++) {
    const a = all[i];
    if (a.superseded) continue;
    for (let j = i + 1; j < all.length; j++) {
      const b = all[j];
      if (b.superseded) continue;
      const aSz = a.size || CHUNK_SIZE;
      const bSz = b.size || CHUNK_SIZE;
      if (!hasBadOverlap(a.x0, a.y0, aSz, b.x0, b.y0, bSz)) continue;

      const aWins = aSz > bSz || (aSz === bSz && (a.index || 0) >= (b.index || 0));
      if (aWins) {
        b.superseded = true;
      } else {
        a.superseded = true;
        break;
      }
    }
  }

  const active = all.filter((c) => !c.superseded);
  if (active.length <= 1) return active;

  let root = active.find((c) => c.cx === 0 && c.cy === 0);
  if (!root) {
    root = active.reduce((best, c) => ((c.size || 0) > (best.size || 0) ? c : best));
  }

  const visited = new Set([root]);
  const queue = [root];
  while (queue.length > 0) {
    const cur = queue.shift();
    const curSz = cur.size || CHUNK_SIZE;
    for (const other of active) {
      if (visited.has(other)) continue;
      if (hasBridgeContact(cur.x0, cur.y0, curSz, other.x0, other.y0, other.size || CHUNK_SIZE)) {
        visited.add(other);
        queue.push(other);
      }
    }
  }

  if (visited.size < active.length) {
    for (const o of active) {
      if (!visited.has(o)) o.superseded = true;
    }
  }

  return active.filter((c) => !c.superseded);
}

/**
 * Computes the visual center anchor for a preview slot's '+' icon & tier badge
 * so open chunk corners never clip or swallow it.
 */
export function computeSlotUiAnchor(x0, y0, size, hasCellAt) {
  const tl = hasCellAt(x0, y0);
  const tr = hasCellAt(x0 + size - 1, y0);
  const bl = hasCellAt(x0, y0 + size - 1);
  const br = hasCellAt(x0 + size - 1, y0 + size - 1);
  let uiDirX = Math.sign((tl ? 1 : 0) + (bl ? 1 : 0) - (tr ? 1 : 0) - (br ? 1 : 0));
  let uiDirY = Math.sign((tl ? 1 : 0) + (tr ? 1 : 0) - (bl ? 1 : 0) - (br ? 1 : 0));
  if (uiDirX === 0 && uiDirY === 0) {
    if (tl && br && !tr) {
      uiDirX = 1;
      uiDirY = -1;
    } else if (tr && bl && !tl) {
      uiDirX = -1;
      uiDirY = -1;
    }
  }
  const midX = (x0 + size / 2) * CELL_SIZE;
  const midY = (y0 + size / 2) * CELL_SIZE;
  const shift = size <= 2 ? 22 : size === 4 ? 44 : size === 6 ? 24 : 20;
  return {
    uiX: midX + uiDirX * shift,
    uiY: midY + uiDirY * shift,
    uiDirX,
    uiDirY,
  };
}

import { drawRegionLabels, drawScreenAtmosphere, drawTierFrameDecorations } from "./atlas.js";
import { BOX_SIZE, CELL_SIZE, CHUNK_MODIFIERS, CHUNK_SIZE, NEIGHBOR_DIRS, STEP, THEMES, ZONE_TIERS, getBridgeSize, getChunkSpec } from "./constants.js";
import { drawVoidDiorama } from "./dioramas.js";
import { createFogRenderer } from "./fog.js";
import { createFxManager } from "./fx.js";
import { getRegionAtWorld } from "./regions.js";
import { getCellCandidates } from "./relics.js";

function intersects(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || "#38bdf8").replace("#", "").trim();
  if (clean.length !== 6) return `rgba(56, 189, 248, ${alpha})`;
  const n = parseInt(clean, 16);
  if (Number.isNaN(n)) return `rgba(56, 189, 248, ${alpha})`;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

export function createRenderer(canvas, camera, game) {
  const ctx = canvas.getContext("2d");
  const fog = createFogRenderer();
  const fx = createFxManager();
  let lastW = 0;
  let lastH = 0;
  let lastDpr = 0;
  let cachedBackdrop = null;
  let cachedBackdropKey = "";
  let cachedVisKey = "";
  let cachedVoidKey = "";
  let cachedVoidRegions = [];
  let cachedVoidCellSet = new Set();
  let visibleChunks = [];
  let visibleLockedSlots = [];
  let visibleUnlockedSlots = [];
  let lastRenderBounds = null;
  const chunkBiomeCache = new Map();

  function getChunkBiome(chunk) {
    if (game.state.mode === "daily" && game.state.dailyRegion) {
      return game.state.dailyRegion;
    }
    const sz = chunk.size || CHUNK_SIZE;
    const key = `${chunk.x0},${chunk.y0}:${sz}`;
    let biome = chunkBiomeCache.get(key);
    if (!biome) {
      const chCx = (chunk.x0 + sz / 2) * CELL_SIZE;
      const chCy = (chunk.y0 + sz / 2) * CELL_SIZE;
      biome = getRegionAtWorld(chCx, chCy);
      if (chunkBiomeCache.size > 256) chunkBiomeCache.clear();
      chunkBiomeCache.set(key, biome);
    }
    return biome;
  }

  /**
   * Computes strictly enclosed empty cell pockets surrounded on all sides
   * by active chunks using exact exterior flood-fill (no MAX_RAY holes, no
   * dropped medium/large pockets, and no false half-filled open bays).
   * Runs ONLY when the active chunk layout changes — never per frame.
   */
  function recomputeVoidRegions(activeChunks) {
    if (activeChunks.length < 3) {
      cachedVoidRegions = [];
      cachedVoidCellSet = new Set();
      return;
    }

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
      for (let r = 0; r < sz; r++) {
        for (let col = 0; col < sz; col++) {
        }
      }
    }

    const spanW = maxX - minX + 1;
    const spanH = maxY - minY + 1;
    if (spanW * spanH > 60000) {
      cachedVoidRegions = [];
      cachedVoidCellSet = new Set();
      return;
    }

    // Exterior 4-way flood-fill around the padded bounding box.
    // Every empty cell unreachable from outside IS truly enclosed (no donut holes).
    const exMinX = minX - 1;
    const exMinY = minY - 1;
    const exMaxX = maxX + 1;
    const exMaxY = maxY + 1;
    const exW = exMaxX - exMinX + 1;
    const exH = exMaxY - exMinY + 1;
    const gridLen = exW * exH;
    const stateGrid = new Uint8Array(gridLen); // 0 = empty, 1 = occupied, 2 = exterior

    for (const c of activeChunks) {
      const sz = c.size || CHUNK_SIZE;
      for (let r = 0; r < sz; r++) {
        const gy = c.y0 + r - exMinY;
        const rowOff = gy * exW;
        for (let col = 0; col < sz; col++) {
          stateGrid[rowOff + (c.x0 + col - exMinX)] = 1;
        }
      }
    }

    const stack = [0]; // (exMinX, exMinY) is always outside active chunks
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
    const regions = [];
    const nextCellSet = new Set();
    const rarityRank = { common: 1, rare: 2, epic: 3, legendary: 4 };

    for (let y = 1; y < exH - 1; y++) {
      const rowOff = y * exW;
      for (let x = 1; x < exW - 1; x++) {
        const startIdx = rowOff + x;
        if (stateGrid[startIdx] !== 0 || visited[startIdx]) continue;

        const q = [startIdx];
        visited[startIdx] = 1;
        const cells = [];
        let rMinX = Infinity;
        let rMinY = Infinity;
        let rMaxX = -Infinity;
        let rMaxY = -Infinity;

        for (let head = 0; head < q.length; head++) {
          const idx = q[head];
          const lx = idx % exW;
          const ly = (idx - lx) / exW;
          const gx = exMinX + lx;
          const gy = exMinY + ly;
          cells.push({ gx, gy });
          if (gx < rMinX) rMinX = gx;
          if (gy < rMinY) rMinY = gy;
          if (gx > rMaxX) rMaxX = gx;
          if (gy > rMaxY) rMaxY = gy;

          const nLeft = idx - 1;
          if (lx > 0 && stateGrid[nLeft] === 0 && !visited[nLeft]) { visited[nLeft] = 1; q.push(nLeft); }
          const nRight = idx + 1;
          if (lx + 1 < exW && stateGrid[nRight] === 0 && !visited[nRight]) { visited[nRight] = 1; q.push(nRight); }
          const nUp = idx - exW;
          if (ly > 0 && stateGrid[nUp] === 0 && !visited[nUp]) { visited[nUp] = 1; q.push(nUp); }
          const nDown = idx + exW;
          if (ly + 1 < exH && stateGrid[nDown] === 0 && !visited[nDown]) { visited[nDown] = 1; q.push(nDown); }
        }

        if (cells.length >= 1 && cells.length <= 200) {
          const cx = ((rMinX + rMaxX + 1) / 2) * CELL_SIZE;
          const cy = ((rMinY + rMaxY + 1) / 2) * CELL_SIZE;
          const touchesExact = (ch) => {
            const sz = ch.size || CHUNK_SIZE;
            if (
              ch.x0 > rMaxX + 1 ||
              ch.x0 + sz - 1 < rMinX - 1 ||
              ch.y0 > rMaxY + 1 ||
              ch.y0 + sz - 1 < rMinY - 1
            ) return false;
            for (const c of cells) {
              const adj =
                (c.gx - 1 >= ch.x0 && c.gx - 1 < ch.x0 + sz && c.gy >= ch.y0 && c.gy < ch.y0 + sz) ||
                (c.gx + 1 >= ch.x0 && c.gx + 1 < ch.x0 + sz && c.gy >= ch.y0 && c.gy < ch.y0 + sz) ||
                (c.gx >= ch.x0 && c.gx < ch.x0 + sz && c.gy - 1 >= ch.y0 && c.gy - 1 < ch.y0 + sz) ||
                (c.gx >= ch.x0 && c.gx < ch.x0 + sz && c.gy + 1 >= ch.y0 && c.gy + 1 < ch.y0 + sz);
              if (adj) return true;
            }
            return false;
          };

          let biome = null;
          let bestDist = Infinity;
          for (const ch of activeChunks) {
            const chSz = ch.size || CHUNK_SIZE;
            const chCx = (ch.x0 + chSz / 2) * CELL_SIZE;
            const chCy = (ch.y0 + chSz / 2) * CELL_SIZE;
            const touches = touchesExact(ch);
            const dist = Math.hypot(chCx - cx, chCy - cy) - (touches ? 1000 : 0);
            const chBiome = getRegionAtWorld(chCx, chCy);
            if (
              !biome ||
              dist < bestDist - 8 ||
              (Math.abs(dist - bestDist) <= 8 &&
                (rarityRank[chBiome?.rarity] || 0) > (rarityRank[biome?.rarity] || 0))
            ) {
              bestDist = dist;
              biome = chBiome;
            }
          }
          if (!biome) biome = getRegionAtWorld(cx, cy);
          const [br, bg, bb] = biome?.cloudRgb || [30, 41, 59];
          for (const c of cells) nextCellSet.add(`${c.gx},${c.gy}`);
          regions.push({
            cells,
            minX: rMinX,
            minY: rMinY,
            maxX: rMaxX,
            maxY: rMaxY,
            w: rMaxX - rMinX + 1,
            h: rMaxY - rMinY + 1,
            cx,
            cy,
            biomeId: biome?.id || "",
            motif: biome?.silhouetteType || "compass",
            accentColor: biome?.accentColor || "#38bdf8",
            cloudRgb: [br, bg, bb],
          });
        }
      }
    }
    cachedVoidRegions = regions;
    cachedVoidCellSet = nextCellSet;
  }

  function slotOverlapsVoid(slot) {
    if (cachedVoidCellSet.size === 0) return false;
    const sz = slot.size || CHUNK_SIZE;
    const sx0 = slot.x0 ?? slot.cx * STEP;
    const sy0 = slot.y0 ?? slot.cy * STEP;
    for (let r = 0; r < sz; r++) {
      for (let c = 0; c < sz; c++) {
        if (cachedVoidCellSet.has(`${sx0 + c},${sy0 + r}`)) return true;
      }
    }
    return false;
  }

  function drawVoidRegion(region, themeName) {
    const isLight = themeName === "light";
    const [cr, cg, cb] = region.cloudRgb || [15, 23, 42];
    const motif = region.motif || "compass";
    const accent = region.accentColor || "#38bdf8";

    ctx.save();
    ctx.fillStyle = isLight
      ? `rgba(${cr}, ${cg}, ${cb}, 0.14)`
      : `rgba(${Math.round(cr * 0.55)}, ${Math.round(cg * 0.55)}, ${Math.round(cb * 0.55)}, 0.62)`;
    ctx.strokeStyle = isLight ? accent : accent;
    ctx.lineWidth = 1;

    for (const cell of region.cells) {
      const px = cell.gx * CELL_SIZE;
      const py = cell.gy * CELL_SIZE;
      ctx.globalAlpha = 1;
      ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);

      ctx.globalAlpha = isLight ? 0.28 : 0.22;
      ctx.beginPath();
      if (motif === "lightning") {
        // Zeus / Storm: crisp diagonal zigzag lightning lines
        ctx.moveTo(px + CELL_SIZE * 0.2, py + CELL_SIZE * 0.15);
        ctx.lineTo(px + CELL_SIZE * 0.55, py + CELL_SIZE * 0.45);
        ctx.lineTo(px + CELL_SIZE * 0.35, py + CELL_SIZE * 0.55);
        ctx.lineTo(px + CELL_SIZE * 0.78, py + CELL_SIZE * 0.88);
      } else if (motif === "cloud" || motif === "wing") {
        // Cloud Terrace / Sky: soft curved wind & cloud arcs
        ctx.moveTo(px + 4, py + CELL_SIZE * 0.42);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.5, py + CELL_SIZE * 0.18, px + CELL_SIZE - 4, py + CELL_SIZE * 0.42);
        ctx.moveTo(px + 8, py + CELL_SIZE * 0.72);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.5, py + CELL_SIZE * 0.56, px + CELL_SIZE - 8, py + CELL_SIZE * 0.72);
      } else if (motif === "wave" || motif === "trident" || motif === "spiral") {
        // Sea / Wave: gentle horizontal wave curves
        ctx.moveTo(px + 2, py + CELL_SIZE * 0.35);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.25, py + CELL_SIZE * 0.18, px + CELL_SIZE * 0.5, py + CELL_SIZE * 0.35);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.75, py + CELL_SIZE * 0.52, px + CELL_SIZE - 2, py + CELL_SIZE * 0.35);
        ctx.moveTo(px + 2, py + CELL_SIZE * 0.72);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.25, py + CELL_SIZE * 0.56, px + CELL_SIZE * 0.5, py + CELL_SIZE * 0.72);
        ctx.quadraticCurveTo(px + CELL_SIZE * 0.75, py + CELL_SIZE * 0.88, px + CELL_SIZE - 2, py + CELL_SIZE * 0.72);
      } else if (motif === "flame" || motif === "crater" || motif === "sun") {
        // Ember / Volcanic: subtle concentric arc / angled shards
        ctx.arc(px + CELL_SIZE * 0.5, py + CELL_SIZE * 0.5, CELL_SIZE * 0.26, 0, Math.PI * 1.4);
        ctx.moveTo(px + CELL_SIZE * 0.15, py + CELL_SIZE * 0.82);
        ctx.lineTo(px + CELL_SIZE * 0.42, py + CELL_SIZE * 0.58);
      } else {
        // Default: subtle biome-tinted blueprint diagonal hatch
        ctx.moveTo(px, py + CELL_SIZE * 0.5);
        ctx.lineTo(px + CELL_SIZE * 0.5, py);
        ctx.moveTo(px, py + CELL_SIZE);
        ctx.lineTo(px + CELL_SIZE, py);
        ctx.moveTo(px + CELL_SIZE * 0.5, py + CELL_SIZE);
        ctx.lineTo(px + CELL_SIZE, py + CELL_SIZE * 0.5);
      }
      ctx.stroke();
    }

    // Subtle geometric center seal matched to biome motif on pockets >= 2x2
    if (region.w >= 2 && region.h >= 2 && region.cells.length >= 4) {
      const r = Math.min(region.w, region.h) * CELL_SIZE * 0.17;
      const rx = region.cx;
      const ry = region.cy;
      ctx.globalAlpha = isLight ? 0.42 : 0.36;
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (motif === "lightning") {
        ctx.moveTo(rx + r * 0.25, ry - r);
        ctx.lineTo(rx - r * 0.45, ry + r * 0.05);
        ctx.lineTo(rx + r * 0.08, ry + r * 0.05);
        ctx.lineTo(rx - r * 0.25, ry + r);
      } else if (motif === "cloud" || motif === "wing") {
        ctx.arc(rx - r * 0.35, ry + r * 0.1, r * 0.42, Math.PI * 0.7, Math.PI * 1.9);
        ctx.arc(rx + r * 0.22, ry - r * 0.05, r * 0.5, Math.PI * 1.1, Math.PI * 0.15);
      } else {
        // Minimal diamond seal
        ctx.moveTo(rx, ry - r);
        ctx.lineTo(rx + r, ry);
        ctx.lineTo(rx, ry + r);
        ctx.lineTo(rx - r, ry);
        ctx.closePath();
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  function isReducedMotion() {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function triggerFogClear(cx, cy) {
    fog.triggerDissipation(cx, cy, isReducedMotion());
  }

  function triggerCellPop(gx, gy, color) {
    fx.spawnPop(gx, gy, color, isReducedMotion());
  }

  function triggerRowSweep(chunk, row) {
    fx.spawnRowSweep(chunk, row, isReducedMotion());
  }

  function triggerColSweep(chunk, col) {
    fx.spawnColSweep(chunk, col, isReducedMotion());
  }

  function triggerBoxSweep(chunk, boxRow, boxCol) {
    fx.spawnBoxSweep(chunk, boxRow, boxCol, isReducedMotion());
  }

  function triggerBurstAtCell(gx, gy, color, count = 10) {
    fx.spawnBurst((gx + 0.5) * CELL_SIZE, (gy + 0.5) * CELL_SIZE, color, count, isReducedMotion());
  }

  function triggerBurstAtChunk(cx, cy, color, count = 14, rect = null) {
    const ch = rect || game.state.chunks.get(`${cx},${cy}`);
    const sz = (ch?.size || CHUNK_SIZE) * CELL_SIZE;
    const x0 = (ch ? ch.x0 : cx * STEP) * CELL_SIZE;
    const y0 = (ch ? ch.y0 : cy * STEP) * CELL_SIZE;
    fx.spawnBurst(x0 + sz / 2, y0 + sz / 2, color, count, isReducedMotion());
  }

  function triggerFloatTextAtCell(gx, gy, text, color = "#fbbf24") {
    fx.spawnFloatText((gx + 0.5) * CELL_SIZE, (gy + 0.2) * CELL_SIZE, text, color, isReducedMotion());
  }

  function triggerFloatTextAtChunk(cx, cy, text, color = "#34d399", rect = null) {
    const ch = rect || game.state.chunks.get(`${cx},${cy}`);
    const sz = (ch?.size || CHUNK_SIZE) * CELL_SIZE;
    const x0 = (ch ? ch.x0 : cx * STEP) * CELL_SIZE;
    const y0 = (ch ? ch.y0 : cy * STEP) * CELL_SIZE;
    fx.spawnFloatText(x0 + sz / 2, y0 + sz / 2, text, color, isReducedMotion());
  }

  function triggerShockwaveAtChunk(cx, cy, color, rect = null) {
    const ch = rect || game.state.chunks.get(`${cx},${cy}`);
    const sz = (ch?.size || CHUNK_SIZE) * CELL_SIZE;
    const x0 = (ch ? ch.x0 : cx * STEP) * CELL_SIZE;
    const y0 = (ch ? ch.y0 : cy * STEP) * CELL_SIZE;
    fx.spawnShockwave(x0 + sz / 2, y0 + sz / 2, color, isReducedMotion());
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    if (width === lastW && height === lastH && dpr === lastDpr) {
      return;
    }
    lastW = width;
    lastH = height;
    lastDpr = dpr;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cachedBackdrop = null;
    cachedBackdropKey = "";
    camera.resize(width, height);
  }

  function palette() {
    return THEMES[game.getActiveTheme()] || THEMES.slate;
  }

  function drawBackdrop(width, height, colors, themeName) {
    const key = `${width}x${height}:${themeName}`;
    if (!cachedBackdrop || cachedBackdropKey !== key) {
      const grad = ctx.createRadialGradient(
        width / 2,
        height / 2,
        Math.min(width, height) * 0.08,
        width / 2,
        height / 2,
        Math.max(width, height) * 0.72
      );
      grad.addColorStop(0, colors.bgMid || colors.bg);
      grad.addColorStop(1, colors.bg);
      cachedBackdrop = grad;
      cachedBackdropKey = key;
    }
    ctx.fillStyle = cachedBackdrop;
    ctx.fillRect(0, 0, width, height);
  }

  function drawBlueprintGrid(bounds, colors) {
    const zoom = camera.cam.zoom;
    const minor = CELL_SIZE;
    const major = CELL_SIZE * BOX_SIZE;

    // Minor cell blueprint lines
    if (zoom >= 0.45) {
      const startX = Math.floor(bounds.minX / minor) * minor;
      const startY = Math.floor(bounds.minY / minor) * minor;
      ctx.strokeStyle = colors.gridLine;
      ctx.lineWidth = 1 / zoom;
      ctx.beginPath();
      for (let x = startX; x <= bounds.maxX; x += minor) {
        ctx.moveTo(x, bounds.minY);
        ctx.lineTo(x, bounds.maxY);
      }
      for (let y = startY; y <= bounds.maxY; y += minor) {
        ctx.moveTo(bounds.minX, y);
        ctx.lineTo(bounds.maxX, y);
      }
      ctx.stroke();
    }

    // Major 3x3 box blueprint lines
    const startMX = Math.floor(bounds.minX / major) * major;
    const startMY = Math.floor(bounds.minY / major) * major;
    ctx.strokeStyle = colors.gridMajor;
    ctx.lineWidth = 1.2 / zoom;
    ctx.beginPath();
    for (let x = startMX; x <= bounds.maxX; x += major) {
      ctx.moveTo(x, bounds.minY);
      ctx.lineTo(x, bounds.maxY);
    }
    for (let y = startMY; y <= bounds.maxY; y += major) {
      ctx.moveTo(bounds.minX, y);
      ctx.lineTo(bounds.maxX, y);
    }
    ctx.stroke();

    // Subtle intersection dots on major grid
    if (zoom >= 0.35) {
      const r = Math.max(1.2, 1.8 / Math.sqrt(zoom));
      ctx.fillStyle = colors.gridDot;
      for (let x = startMX; x <= bounds.maxX; x += major) {
        for (let y = startMY; y <= bounds.maxY; y += major) {
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  function drawNeighborSlot(slot, colors, now, reduceMotion) {
    const szCells = slot.size || CHUNK_SIZE;
    const { boxRows, boxCols } = getChunkSpec(szCells);
    const size = szCells * CELL_SIZE;
    const x0 = (slot.x0 ?? slot.cx * STEP) * CELL_SIZE;
    const y0 = (slot.y0 ?? slot.cy * STEP) * CELL_SIZE;
    const isHovered =
      slot.unlocked &&
      game.state.hoveredSlot &&
      game.state.hoveredSlot.cx === slot.cx &&
      game.state.hoveredSlot.cy === slot.cy;

    const tierCfg = ZONE_TIERS[slot.tier] || ZONE_TIERS.standard;

    ctx.save();
    if (slot.unlocked) {
      ctx.fillStyle = isHovered ? tierCfg.ghostBgHover : "rgba(15, 23, 42, 0.22)";
      ctx.strokeStyle = tierCfg.border;
    } else if (slot.tempLocked) {
      ctx.globalAlpha = 0.36;
      ctx.fillStyle = "rgba(15, 23, 42, 0.16)";
      ctx.strokeStyle = colors.lockedBorder;
    } else {
      ctx.globalAlpha = 0.48;
      ctx.fillStyle = "rgba(15, 23, 42, 0.14)";
      ctx.strokeStyle = colors.lockedBorder;
    }

    // Inset subtly so slot boxes never visually collide with neighboring chunk frames
    const inset = 4;
    ctx.beginPath();
    ctx.roundRect(x0 + inset, y0 + inset, size - inset * 2, size - inset * 2, 6);
    ctx.fill();

    // Subtle soft dashed outer outline (clean & minimal, no inner grid clutter)
    ctx.save();
    ctx.globalAlpha = slot.unlocked ? (isHovered ? 0.78 : 0.42) : 0.24;
    ctx.lineWidth = (slot.unlocked ? 1.6 : 1.1) / camera.cam.zoom;
    ctx.setLineDash([7 / camera.cam.zoom, 7 / camera.cam.zoom]);
    ctx.beginPath();
    ctx.roundRect(x0 + inset, y0 + inset, size - inset * 2, size - inset * 2, 6);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    const cx = x0 + size / 2;
    const cy = y0 + size / 2;

    const uiX = slot.uiX ?? (x0 + size / 2);
    const uiY = slot.uiY ?? (y0 + size / 2);

    if (slot.unlocked) {
      const label = tierCfg.badge;
      let plusY = uiY - 6;
      let rHalo = isHovered ? 34 : 31;
      let rMain = 26;
      let plusFont = "700 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      let plusOffsetY = 1;
      let badgeFont = "800 10.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      let bh = 20;
      let bw = 54;
      let bx = 0;
      let by = 0;

      if (szCells <= 2) {
        plusY = uiY;
        rHalo = isHovered ? 21 : 19;
        rMain = 15;
        plusFont = "700 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        plusOffsetY = 0.5;
        badgeFont = "800 9.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        bh = 17;
        ctx.font = badgeFont;
        bw = Math.max(48, ctx.measureText(label).width + 14);
        if (slot.uiDirX || slot.uiDirY) {
          by = (slot.uiDirY ?? -1) < 0 ? y0 - bh - 4 : y0 + size + 4;
        } else {
          by = uiY + 18;
        }
        bx = Math.min(x0 + size - bw, Math.max(x0, uiX - bw / 2));
      } else if (szCells === 4) {
        plusY = uiY - 10;
        rHalo = isHovered ? 28 : 25;
        rMain = 21;
        plusFont = "700 26px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        plusOffsetY = 1;
        badgeFont = "800 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        bh = 19;
        ctx.font = badgeFont;
        bw = Math.max(52, ctx.measureText(label).width + 16);
        by = uiY + 16;
        bx = Math.min(x0 + size - bw - 6, Math.max(x0 + 6, uiX - bw / 2));
      } else {
        plusY = uiY - 6;
        rHalo = isHovered ? 34 : 31;
        rMain = 26;
        plusFont = "700 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        plusOffsetY = 1;
        badgeFont = "800 10.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
        bh = 20;
        ctx.font = badgeFont;
        bw = Math.max(54, ctx.measureText(label).width + 18);
        by = uiY + 28;
        bx = Math.min(x0 + size - bw - 6, Math.max(x0 + 6, uiX - bw / 2));
      }

      // Soft double-ring halo around '+' gateway (no shadowBlur)
      ctx.beginPath();
      ctx.arc(uiX, plusY, rHalo, 0, Math.PI * 2);
      ctx.fillStyle = tierCfg.glow;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(uiX, plusY, rMain, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? tierCfg.ghostBgHover : colors.chunkBg;
      ctx.fill();
      ctx.lineWidth = 2.4 / camera.cam.zoom;
      ctx.strokeStyle = tierCfg.border;
      ctx.stroke();

      ctx.fillStyle = tierCfg.border;
      ctx.font = plusFont;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+", uiX, plusY + plusOffsetY);

      // Compact tier + size pill positioned cleanly without clipping open chunk corners
      ctx.font = badgeFont;
      ctx.fillStyle = "rgba(0, 0, 0, 0.25)";
      ctx.beginPath();
      ctx.roundRect(bx, by + 2, bw, bh, 999);
      ctx.fill();
      ctx.fillStyle = tierCfg.border;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.fillStyle = tierCfg.badgeText;
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);

      drawTierFrameDecorations(
        ctx,
        x0,
        y0,
        size,
        slot.tier || "standard",
        false,
        tierCfg.border,
        now,
        reduceMotion
      );
    } else if (slot.discovered && slot.tempLocked && camera.cam.zoom >= 0.32) {
      // Discovered neighbor (awaiting next expansion token): show muted rarity color & label
      const rLock = szCells <= 2 ? 14 : 20;
      const circleY = szCells <= 2 ? uiY : uiY - 8;
      ctx.beginPath();
      ctx.arc(uiX, circleY, rLock, 0, Math.PI * 2);
      ctx.fillStyle = colors.lockedBg;
      ctx.fill();
      ctx.lineWidth = 1.6 / camera.cam.zoom;
      ctx.strokeStyle = tierCfg.border;
      ctx.stroke();

      ctx.fillStyle = tierCfg.border;
      ctx.font = szCells <= 2
        ? "700 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        : "700 18px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+", uiX, circleY + 0.5);

      const label = tierCfg.badge;
      const bh = szCells <= 2 ? 17 : 20;
      const bw = Math.max(szCells <= 2 ? 48 : 54, label.length * (szCells <= 2 ? 6.4 : 7.2) + 14);
      const by = szCells <= 2
        ? (slot.uiDirX || slot.uiDirY)
          ? (slot.uiDirY ?? -1) < 0 ? y0 - bh - 4 : y0 + size + 4
          : uiY + 18
        : uiY + 18;
      const bx = Math.min(x0 + size - bw, Math.max(x0, uiX - bw / 2));
      ctx.fillStyle = tierCfg.border;
      ctx.globalAlpha = 0.72;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.fillStyle = tierCfg.badgeText;
      ctx.font = szCells <= 2
        ? "800 9.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        : "800 10px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.fillText(label, bx + bw / 2, by + bh / 2 + 0.5);
    } else if (camera.cam.zoom >= 0.35) {
      // Undiscovered foggy slot: hide rarity color & size behind neutral silhouette
      const rQ = szCells <= 2 ? 14 : 20;
      ctx.beginPath();
      ctx.arc(uiX, uiY, rQ, 0, Math.PI * 2);
      ctx.fillStyle = colors.lockedBg;
      ctx.fill();
      ctx.lineWidth = 1.4 / camera.cam.zoom;
      ctx.strokeStyle = colors.lockedBorder;
      ctx.stroke();

      ctx.fillStyle = colors.lockedText;
      ctx.font = szCells <= 2
        ? "700 15px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif"
        : "700 20px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", uiX, uiY + 1);
    }
    ctx.restore();
  }

  function drawNotes(notes, x, y, colors, isXray = false) {
    if (!notes || notes.size === 0 || camera.cam.zoom < 0.45) return;
    const hasTen = notes.has(10);
    const cols = hasTen ? 5 : 3;
    const rows = hasTen ? 2 : 3;
    const miniW = CELL_SIZE / cols;
    const miniH = CELL_SIZE / rows;
    ctx.fillStyle = isXray ? colors.userText : colors.noteText;
    ctx.font = hasTen
      ? (isXray
          ? "700 8.5px -apple-system, BlinkMacSystemFont, sans-serif"
          : "600 8.5px -apple-system, BlinkMacSystemFont, sans-serif")
      : (isXray
          ? "700 11px -apple-system, BlinkMacSystemFont, sans-serif"
          : "600 10.5px -apple-system, BlinkMacSystemFont, sans-serif");
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const n of notes) {
      const nr = Math.floor((n - 1) / cols);
      const nc = (n - 1) % cols;
      ctx.fillText(String(n), x + nc * miniW + miniW / 2, y + nr * miniH + miniH / 2 + 0.5);
    }
  }

  function drawCornerBridges(chunk, wx0, wy0, colors) {
    const sz = chunk.size || CHUNK_SIZE;
    const bridge = getBridgeSize(sz, sz);
    const boxPx = bridge * CELL_SIZE;
    const isTiny = sz <= 2;
    ctx.save();
    ctx.lineCap = "round";
    for (const [dx, dy] of NEIGHBOR_DIRS) {
      const bx = wx0 + (dx > 0 ? (sz - bridge) * CELL_SIZE : 0);
      const by = wy0 + (dy > 0 ? (sz - bridge) * CELL_SIZE : 0);
      const solved = game.isCornerBridgeSolved(chunk, dx, dy);

      if (solved) {
        ctx.fillStyle = colors.bridgeSolvedBg;
        ctx.fillRect(bx + 1.5, by + 1.5, boxPx - 3, boxPx - 3);
      }

      if (isTiny) {
        // Clean corner L-bracket accents on 2×2 boards instead of 4 overlapping dashed boxes
        const arm = 10;
        const cx = dx > 0 ? bx + boxPx - 3 : bx + 3;
        const cy = dy > 0 ? by + boxPx - 3 : by + 3;
        const sx = dx > 0 ? -1 : 1;
        const sy = dy > 0 ? -1 : 1;
        ctx.strokeStyle = solved ? colors.bridgeSolvedBorder : colors.bridgeBorder;
        ctx.lineWidth = solved ? 2.4 : 1.7;
        ctx.beginPath();
        ctx.moveTo(cx + sx * arm, cy);
        ctx.lineTo(cx, cy);
        ctx.lineTo(cx, cy + sy * arm);
        ctx.stroke();
      } else {
        ctx.strokeStyle = solved ? colors.bridgeSolvedBorder : colors.bridgeBorder;
        ctx.lineWidth = solved ? 2.2 : 1.35;
        if (!solved) ctx.setLineDash([5, 4]);
        ctx.strokeRect(bx + 2, by + 2, boxPx - 4, boxPx - 4);
        ctx.setLineDash([]);
      }
    }
    ctx.restore();
  }

  function drawChunkBadge(wx0, wy0, size, text, bgColor, glowColor, textColor, biomeDotColor = null) {
    ctx.save();
    ctx.font = "800 10.5px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
    const measured = ctx.measureText(text).width;
    const dotPad = biomeDotColor ? 13 : 0;
    const bw = Math.max(66, measured + 22 + dotPad);
    const bh = 21;
    const cx = wx0 + size / 2;
    const bx = cx - bw / 2;
    // Float cleanly ABOVE the chunk frame so cells, digits & corner runes stay unobstructed
    const by = wy0 - bh - 12;

    // Soft drop shadow
    ctx.fillStyle = "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.roundRect(bx, by + 2, bw, bh, 999);
    ctx.fill();

    // Subtle pointer stem linking badge to chunk top edge
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.moveTo(cx - 5, by + bh - 1);
    ctx.lineTo(cx + 5, by + bh - 1);
    ctx.lineTo(cx, by + bh + 5);
    ctx.closePath();
    ctx.fill();

    // Crisp pill body
    ctx.fillStyle = bgColor;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 999);
    ctx.fill();
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    const midY = by + bh / 2 + 0.5;
    if (biomeDotColor) {
      const dotX = bx + 11.5;
      ctx.fillStyle = "rgba(15, 23, 42, 0.65)";
      ctx.beginPath();
      ctx.arc(dotX, midY - 0.5, 4.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = biomeDotColor;
      ctx.beginPath();
      ctx.arc(dotX, midY - 0.5, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = textColor;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx + dotPad / 2, midY);
    ctx.restore();
  }

  function drawChunk(chunk, selected, selectedValue, selectedChunks, bounds, colors, now, reduceMotion) {
    const szCells = chunk.size || CHUNK_SIZE;
    const { boxRows, boxCols } = getChunkSpec(szCells);
    const size = szCells * CELL_SIZE;
    const x0 = chunk.x0;
    const y0 = chunk.y0;
    const wx0 = x0 * CELL_SIZE;
    const wy0 = y0 * CELL_SIZE;
    const isBoss = Boolean(chunk.isBoss);
    const dailyReg = game.state.mode === "daily" ? game.state.dailyRegion : null;
    const tier = chunk.tier || "standard";
    const tierCfg = ZONE_TIERS[tier] || ZONE_TIERS.standard;
    const flash = game.state.lastErrorFlash;
    const flashAge = flash ? now - flash.at : Infinity;
    const flashActive = flash && flashAge >= 0 && flashAge < 360;

    const isSelectedInChunk = selectedChunks.some(
      (c) => c.cx === chunk.cx && c.cy === chunk.cy
    );
    const isActiveFocus =
      isSelectedInChunk ||
      (game.state.lastActiveChunk &&
        game.state.lastActiveChunk.cx === chunk.cx &&
        game.state.lastActiveChunk.cy === chunk.cy &&
        !chunk.solved);

    ctx.save();
    // Dim completed chunks so only the active chunk pops at 100% brightness
    if (chunk.solved && !isActiveFocus) {
      ctx.globalAlpha = 0.55;
    }

    // Cheap layered drop-shadow & tier halo (no expensive shadowBlur pass)
    const haloColor = chunk.solved
      ? colors.solvedGlow
      : dailyReg
        ? "rgba(56, 189, 248, 0.24)"
        : isBoss
          ? colors.bossGlow
          : tier === "standard"
            ? colors.chunkGlow
            : tierCfg.glow;
    const isLightTheme = game.getActiveTheme() === "light";
    // Multi-layered crisp elevation shadow (zero shadowBlur)
    ctx.fillStyle = isLightTheme ? "rgba(15, 23, 42, 0.08)" : "rgba(0, 0, 0, 0.18)";
    ctx.beginPath();
    ctx.roundRect(wx0 - 1, wy0 + 8, size + 2, size + 2, 6);
    ctx.fill();
    ctx.fillStyle = isLightTheme ? "rgba(15, 23, 42, 0.12)" : "rgba(0, 0, 0, 0.28)";
    ctx.beginPath();
    ctx.roundRect(wx0, wy0 + 4, size, size, 4);
    ctx.fill();

    // Soft feathered outer halo on active / rare+ chunks (rounded, translucent, no blocky edge)
    if (isActiveFocus || tier === "secret" || tier === "mythic") {
      ctx.save();
      ctx.strokeStyle = haloColor;
      ctx.lineJoin = "round";
      ctx.globalAlpha = isLightTheme ? 0.55 : 0.42;
      ctx.lineWidth = tier === "secret" ? 12 : tier === "mythic" ? 9 : 6;
      ctx.beginPath();
      ctx.roundRect(wx0 - 1, wy0 - 1, size + 2, size + 2, 5);
      ctx.stroke();
      ctx.globalAlpha = isLightTheme ? 0.3 : 0.22;
      ctx.lineWidth = tier === "secret" ? 20 : tier === "mythic" ? 16 : 11;
      ctx.beginPath();
      ctx.roundRect(wx0 - 1, wy0 - 1, size + 2, size + 2, 6);
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = chunk.solved ? colors.chunkSolvedBg : colors.chunkBg;
    ctx.fillRect(wx0, wy0, size, size);

    // Subtle cached biome atmospheric tint (keeps digits, frameColor & rarity clear)
    const biome = getChunkBiome(chunk);
    if (biome) {
      const [br, bg, bb] = biome.cloudRgb || [30, 41, 59];
      const baseWash = ctx.createLinearGradient(wx0, wy0, wx0, wy0 + size);
      if (isLightTheme) {
        const aTop = chunk.solved ? 0.035 : 0.07;
        const aBot = chunk.solved ? 0.015 : 0.03;
        baseWash.addColorStop(0, hexToRgba(biome.accentColor, aTop));
        baseWash.addColorStop(1, hexToRgba(biome.accentColor, aBot));
      } else {
        const aCloud = chunk.solved ? 0.1 : 0.2;
        const aBot = chunk.solved ? 0.04 : 0.08;
        baseWash.addColorStop(0, `rgba(${br}, ${bg}, ${bb}, ${aCloud})`);
        baseWash.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, ${aBot})`);
      }
      ctx.fillStyle = baseWash;
      ctx.fillRect(wx0, wy0, size, size);

      // Gentle top biome accent sheen fading cleanly into the board
      if (!chunk.solved) {
        const sheenH = Math.min(size * 0.45, 56);
        const topWash = ctx.createLinearGradient(wx0, wy0, wx0, wy0 + sheenH);
        topWash.addColorStop(0, hexToRgba(biome.accentColor, isLightTheme ? 0.08 : 0.12));
        topWash.addColorStop(1, hexToRgba(biome.accentColor, 0));
        ctx.fillStyle = topWash;
        ctx.fillRect(wx0, wy0, size, sheenH);
      }
    }

    // Subtle alternating sub-box tint for effortless Sudoku box scanning on 4×4–10×10 chunks
    if (szCells >= 4) {
      const boxPxW = boxCols * CELL_SIZE;
      const boxPxH = boxRows * CELL_SIZE;
      const nBoxR = szCells / boxRows;
      const nBoxC = szCells / boxCols;
      ctx.fillStyle = isLightTheme ? "rgba(15, 23, 42, 0.028)" : "rgba(255, 255, 255, 0.026)";
      for (let br = 0; br < nBoxR; br++) {
        for (let bc = 0; bc < nBoxC; bc++) {
          if (((br + bc) & 1) === 1) {
            ctx.fillRect(wx0 + bc * boxPxW, wy0 + br * boxPxH, boxPxW, boxPxH);
          }
        }
      }
    }

    // Tight cell-level frustum culling: skip cells outside the visible viewport
    const rStart = Math.max(0, Math.floor((bounds.minY - wy0) / CELL_SIZE));
    const rEnd = Math.min(szCells - 1, Math.ceil((bounds.maxY - wy0) / CELL_SIZE));
    const cStart = Math.max(0, Math.floor((bounds.minX - wx0) / CELL_SIZE));
    const cEnd = Math.min(szCells - 1, Math.ceil((bounds.maxX - wx0) / CELL_SIZE));

    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) {
        const gx = x0 + c;
        const gy = y0 + r;
        const px = wx0 + c * CELL_SIZE;
        const py = wy0 + r * CELL_SIZE;
        const cell = game.getCell(gx, gy);
        if (!cell) continue;

        const isSel = selected && selected.gx === gx && selected.gy === gy;
        const isErr = game.isCellError(gx, gy);
        const isOverlap = game.isCellInOverlap(gx, gy);
        const isSameDigit = !isErr && !isSel && Boolean(selectedValue && cell.value === selectedValue);

        let bg = null;
        if (isErr) {
          bg = colors.errorBg;
        } else if (isSel) {
          bg = colors.selectedBg;
        } else if (isSameDigit) {
          bg = colors.sameDigitBg;
        } else if (isSelectedInChunk && selected) {
          const sameBox =
            Math.floor((selected.gx - x0) / boxCols) === Math.floor(c / boxCols) &&
            Math.floor((selected.gy - y0) / boxRows) === Math.floor(r / boxRows);
          if (selected.gx === gx || selected.gy === gy || sameBox) {
            bg = colors.relatedBg;
          }
        }

        if (!bg && isOverlap && !chunk.solved) {
          bg = colors.overlapBg;
        }

        if (bg) {
          ctx.fillStyle = bg;
          ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
        }

        if (isSameDigit && colors.sameDigitBorder) {
          ctx.save();
          ctx.strokeStyle = colors.sameDigitBorder;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.roundRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 5);
          ctx.stroke();
          ctx.restore();
        } else if (isSel && !isErr && colors.selectedBorder) {
          ctx.save();
          ctx.strokeStyle = colors.selectedBorder;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.roundRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4, 5);
          ctx.stroke();
          // Subtle inner cursor reticle pips at corners
          ctx.lineWidth = 1.5;
          ctx.globalAlpha = 0.72;
          const m = 6;
          ctx.beginPath();
          ctx.moveTo(px + m, py + m + 4); ctx.lineTo(px + m, py + m); ctx.lineTo(px + m + 4, py + m);
          ctx.moveTo(px + CELL_SIZE - m - 4, py + m); ctx.lineTo(px + CELL_SIZE - m, py + m); ctx.lineTo(px + CELL_SIZE - m, py + m + 4);
          ctx.moveTo(px + m, py + CELL_SIZE - m - 4); ctx.lineTo(px + m, py + CELL_SIZE - m); ctx.lineTo(px + m + 4, py + CELL_SIZE - m);
          ctx.moveTo(px + CELL_SIZE - m - 4, py + CELL_SIZE - m); ctx.lineTo(px + CELL_SIZE - m, py + CELL_SIZE - m); ctx.lineTo(px + CELL_SIZE - m, py + CELL_SIZE - m - 4);
          ctx.stroke();
          ctx.restore();
        }

        if (cell.value !== 0) {
          const isFlashing = flashActive && flash.gx === gx && flash.gy === gy;
          const shakeX =
            isFlashing && !reduceMotion
              ? Math.sin((flashAge / 360) * Math.PI * 6) * 5 * (1 - flashAge / 360)
              : 0;

          if (isFlashing) {
            ctx.fillStyle = `rgba(239, 68, 68, ${0.42 * (1 - flashAge / 360)})`;
            ctx.fillRect(px, py, CELL_SIZE, CELL_SIZE);
          }

          const wave = !reduceMotion && !isErr ? fx.getCellWaveState(gx, gy, now) : null;
          if (wave && wave.glowAlpha > 0.01) {
            ctx.save();
            ctx.fillStyle = wave.glowColor;
            ctx.globalAlpha = wave.glowAlpha * 0.42;
            ctx.fillRect(px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2);
            ctx.strokeStyle = wave.glowColor;
            ctx.globalAlpha = wave.glowAlpha * 0.9;
            ctx.lineWidth = 2;
            ctx.strokeRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
            ctx.restore();
          }

          ctx.fillStyle = isErr
            ? colors.errorText
            : isSameDigit && colors.sameDigitText
              ? colors.sameDigitText
              : cell.fixed
                ? colors.fixedText
                : colors.userText;
          const popScale = !reduceMotion && !isErr ? fx.getCellPopScale(gx, gy, now) : 1;
          const scale = popScale * (wave ? wave.scale : 1);
          const offsetY = wave ? wave.offsetY : 0;
          ctx.font = isSameDigit
            ? "800 25px -apple-system, BlinkMacSystemFont, sans-serif"
            : cell.fixed
              ? "700 24px -apple-system, BlinkMacSystemFont, sans-serif"
              : "600 24px -apple-system, BlinkMacSystemFont, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          if (scale !== 1 || offsetY !== 0) {
            ctx.save();
            ctx.translate(px + CELL_SIZE / 2 + shakeX, py + CELL_SIZE / 2 + 1 + offsetY);
            ctx.scale(scale, scale);
            ctx.fillText(String(cell.value), 0, 0);
            ctx.restore();
          } else {
            ctx.fillText(
              String(cell.value),
              px + CELL_SIZE / 2 + shakeX,
              py + CELL_SIZE / 2 + 1
            );
          }
        } else if (isSel && game.hasRelic("xray")) {
          const autoCandidates = getCellCandidates(game, gx, gy);
          drawNotes(new Set(autoCandidates), px, py, colors, true);
        } else {
          drawNotes(cell.notes, px, py, colors, false);
        }
      }
    }

    // Thin inner lines
    ctx.strokeStyle = colors.thinLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 1; i < szCells; i++) {
      if (i % boxCols !== 0) {
        ctx.moveTo(wx0 + i * CELL_SIZE, wy0);
        ctx.lineTo(wx0 + i * CELL_SIZE, wy0 + size);
      }
      if (i % boxRows !== 0) {
        ctx.moveTo(wx0, wy0 + i * CELL_SIZE);
        ctx.lineTo(wx0 + size, wy0 + i * CELL_SIZE);
      }
    }
    ctx.stroke();

    // Thick sub-box lines
    ctx.strokeStyle = colors.thickLine;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = boxCols; i < szCells; i += boxCols) {
      ctx.moveTo(wx0 + i * CELL_SIZE, wy0);
      ctx.lineTo(wx0 + i * CELL_SIZE, wy0 + size);
    }
    for (let i = boxRows; i < szCells; i += boxRows) {
      ctx.moveTo(wx0, wy0 + i * CELL_SIZE);
      ctx.lineTo(wx0 + size, wy0 + i * CELL_SIZE);
    }
    ctx.stroke();

    // Subtle inner depth shadow so active chunks look engraved, not flat boxes
    const innerTop = ctx.createLinearGradient(wx0, wy0, wx0, wy0 + 16);
    innerTop.addColorStop(0, isLightTheme ? "rgba(15, 23, 42, 0.06)" : "rgba(255, 255, 255, 0.045)");
    innerTop.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = innerTop;
    ctx.fillRect(wx0, wy0, size, 16);

    // Outer chunk border: distinct high-contrast color per chunk so touching neighbors never blend
    const frameColor = dailyReg
      ? dailyReg.accentColor
      : chunk.frameColor || (isBoss ? colors.bossBorder : tierCfg.border);

    // Subtle crisp inner contrast hairline on active chunk (no shadowBlur)
    if (isActiveFocus) {
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = 1;
      ctx.strokeRect(wx0 + 2, wy0 + 2, size - 4, size - 4);
    }

    ctx.strokeStyle = frameColor;
    ctx.lineWidth = isActiveFocus ? 3 : 1.7;
    ctx.strokeRect(wx0, wy0, size, size);
    if (chunk.solved && chunk.solvedAt && !reduceMotion) {
      const sAge = now - chunk.solvedAt;
      if (sAge >= 0 && sAge < 650) {
        const st = sAge / 650;
        const pad = 4 + st * 18;
        ctx.save();
        ctx.globalAlpha = (1 - st) * 0.72;
        ctx.strokeStyle = isBoss ? "#fbbf24" : "#34d399";
        ctx.lineWidth = 3 * (1 - st * 0.5);
        ctx.strokeRect(wx0 - pad, wy0 - pad, size + pad * 2, size + pad * 2);
        ctx.restore();
      }
    }

    // Tier-specific decorative corner runes / compass ticks / boss pulse aura
    if (isActiveFocus || tier === "secret" || tier === "mythic") {
      drawTierFrameDecorations(
        ctx,
        wx0,
        wy0,
        size,
        tier,
        isBoss,
        dailyReg ? dailyReg.accentColor : isBoss ? colors.bossBorder : tierCfg.border,
        now,
        reduceMotion
      );
    }

    // Highlight the shared corner bridge boxes
    if (game.state.mode !== "daily") {
      drawCornerBridges(chunk, wx0, wy0, colors);
    }

    // Only show large floating badge on the active/selected chunk (or daily).
    // Solved/passive chunks stay clean with just a tiny corner check icon.
    if (dailyReg) {
      drawChunkBadge(
        wx0,
        wy0,
        size,
        `${dailyReg.icon} ${dailyReg.name}`,
        dailyReg.accentColor,
        dailyReg.accentColor,
        "#0d1117"
      );
    } else if (isActiveFocus) {
      const modIcon = chunk.modifier && CHUNK_MODIFIERS[chunk.modifier] ? ` ${CHUNK_MODIFIERS[chunk.modifier].icon}` : "";
      const withBiomeIcon = (baseLabel) => {
        if (!biome?.icon || baseLabel.includes(biome.icon)) return `${baseLabel}${modIcon}`;
        return `${biome.icon} ${baseLabel}${modIcon}`;
      };
      if (tier === "secret" || tier === "mythic") {
        drawChunkBadge(
          wx0,
          wy0,
          size,
          withBiomeIcon(tierCfg.badge),
          tierCfg.border,
          tierCfg.accentBorder || tierCfg.glow,
          tierCfg.badgeText
        );
      } else if (isBoss) {
        drawChunkBadge(
          wx0,
          wy0,
          size,
          withBiomeIcon(`♛ ${szCells}×${szCells} · Efsanevi`),
          colors.bossBorder,
          colors.bossGlow,
          colors.bossBadgeText
        );
      } else {
        drawChunkBadge(
          wx0,
          wy0,
          size,
          withBiomeIcon(tierCfg.badge),
          tierCfg.border,
          tierCfg.glow,
          tierCfg.badgeText
        );
      }
    } else if (chunk.solved) {
      const bx = wx0 + size - 10;
      const by = wy0 + 10;
      ctx.fillStyle = colors.solvedBorder;
      ctx.beginPath();
      ctx.arc(bx, by, 8.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#0d1117";
      ctx.lineWidth = 2;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(bx - 3.6, by + 0.2);
      ctx.lineTo(bx - 1, by + 2.8);
      ctx.lineTo(bx + 3.8, by - 2.6);
      ctx.stroke();
    }
    ctx.restore();
  }

  function render() {
    const { width, height, x, y, zoom } = camera.cam;
    const themeName = game.getActiveTheme();
    const colors = palette();
    const now = performance.now();
    const bgEffects = game.state.settings.bgEffects !== false;
    const reduceMotion = isReducedMotion() || !bgEffects;
    drawBackdrop(width, height, colors, themeName);

    const bounds = camera.getVisibleWorldBounds(240); // ~240px screen-space margin prevents pop-in while panning
    lastRenderBounds = bounds;

    // Recompute enclosed void/filler pockets FIRST so slot filtering uses fresh cachedVoidCellSet
    let solvedCount = 0;
    let activeHash = 0;
    for (const c of game.state.chunks.values()) {
      if (c.superseded) continue;
      if (c.solved) solvedCount++;
      activeHash = (activeHash + Math.imul(c.x0, 73) + Math.imul(c.y0, 151) + Math.imul(c.size || CHUNK_SIZE, 31)) | 0;
    }
    const voidKey = `${game.state.chunks.size}:${solvedCount}:${activeHash}:${game.state.mode}`;
    if (voidKey !== cachedVoidKey) {
      cachedVoidKey = voidKey;
      const activeForVoid = [];
      for (const c of game.state.chunks.values()) {
        if (!c.superseded) activeForVoid.push(c);
      }
      recomputeVoidRegions(activeForVoid);
      cachedVisKey = ""; // force visibleSlots refresh against updated void wall set
    }

    // Update visibleChunks & visibleSlots cache ONLY when camera moves or map/discovery state changes
    const visKey = `${width}x${height}:${x.toFixed(1)},${y.toFixed(1)}:${zoom.toFixed(4)}:${game.state.chunks.size}:${solvedCount}:${game.state.discoveredSlots?.size || 0}:${game.state.canExpand ? 1 : 0}:${game.state.devPreviewGhosts ? 1 : 0}:${game.state.mode}`;
    if (visKey !== cachedVisKey) {
      cachedVisKey = visKey;
      visibleChunks = [];
      for (const chunk of game.state.chunks.values()) {
        if (chunk.superseded) continue;
        const cSz = (chunk.size || CHUNK_SIZE) * CELL_SIZE;
        const cx0 = chunk.x0 * CELL_SIZE;
        const cy0 = chunk.y0 * CELL_SIZE;
        if (cx0 + cSz < bounds.minX || cx0 > bounds.maxX || cy0 + cSz < bounds.minY || cy0 > bounds.maxY) {
          continue;
        }
        visibleChunks.push(chunk);
      }

      visibleLockedSlots = [];
      visibleUnlockedSlots = [];
      const allSlots = game.getNeighborPreviewSlots();
      for (const slot of allSlots) {
        if (slotOverlapsVoid(slot)) continue;
        const sSz = (slot.size || CHUNK_SIZE) * CELL_SIZE;
        const sx0 = (slot.x0 ?? slot.cx * STEP) * CELL_SIZE;
        const sy0 = (slot.y0 ?? slot.cy * STEP) * CELL_SIZE;
        if (sx0 + sSz < bounds.minX || sx0 > bounds.maxX || sy0 + sSz < bounds.minY || sy0 > bounds.maxY) {
          continue;
        }
        if (slot.unlocked) visibleUnlockedSlots.push(slot);
        else visibleLockedSlots.push(slot);
      }
    }

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-x, -y);

    drawBlueprintGrid(bounds, colors);

    // Draw ONLY visible decorative void/filler pockets (non-interactive, no shadowBlur)
    const visibleVoidRegions = [];
    for (const vr of cachedVoidRegions) {
      const vx0 = vr.minX * CELL_SIZE;
      const vy0 = vr.minY * CELL_SIZE;
      const vx1 = (vr.maxX + 1) * CELL_SIZE;
      const vy1 = (vr.maxY + 1) * CELL_SIZE;
      if (vx1 < bounds.minX || vx0 > bounds.maxX || vy1 < bounds.minY || vy0 > bounds.maxY) {
        continue;
      }
      visibleVoidRegions.push(vr);
      drawVoidDiorama(ctx, vr, themeName);
    }

    // Draw ONLY visible locked/foggy silhouettes underneath the cloud blanket
    for (const slot of visibleLockedSlots) {
      drawNeighborSlot(slot, colors, now, reduceMotion);
    }

    // Full-viewport cloud/fog blanket using ONLY visible chunks, slots & enclosed void walls
    if (bgEffects) {
      fog.drawViewportFog(ctx, camera, bounds, {
        chunks: visibleChunks,
        neighborSlots: visibleUnlockedSlots,
        voidRegions: visibleVoidRegions,
        themeName,
        now,
        reduceMotion,
      });
    }

    // Draw ONLY visible unlocked '+' gateway frames crisply through the mist openings
    for (const slot of visibleUnlockedSlots) {
      drawNeighborSlot(slot, colors, now, reduceMotion);
    }

    const selected = game.state.selected;
    const selectedCell = selected ? game.getCell(selected.gx, selected.gy) : null;
    const selectedValue = selectedCell?.value || 0;
    const selectedChunks = selected
      ? game.getChunksContainingCell(selected.gx, selected.gy)
      : [];

    // Draw ONLY cached visible chunks (zero off-screen loops)
    for (const chunk of visibleChunks) {
      drawChunk(chunk, selected, selectedValue, selectedChunks, bounds, colors, now, reduceMotion);
    }

    // Lightweight glow sweeps, cell pop rings, and spark bursts (culled to viewport bounds)
    if (bgEffects) fx.drawWorldFx(ctx, now, bounds);

    // Smart / Guided Hint highlight (reasoning row/col/box + glowing amber target cell)
    const hint = game.state.activeHint;
    if (hint) {
      const hSz = hint.chunkSize || CHUNK_SIZE;
      const hSpec = getChunkSpec(hSz);
      const hx0 = (hint.chunkX0 ?? hint.chunkCx * STEP) * CELL_SIZE;
      const hy0 = (hint.chunkY0 ?? hint.chunkCy * STEP) * CELL_SIZE;
      const hSize = hSz * CELL_SIZE;
      const boxPxW = (hint.boxCols || hSpec.boxCols) * CELL_SIZE;
      const boxPxH = (hint.boxRows || hSpec.boxRows) * CELL_SIZE;

      ctx.save();
      ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
      ctx.strokeStyle = "rgba(251, 191, 36, 0.6)";
      ctx.lineWidth = 2;
      if (hint.scope === "box") {
        const bx = hx0 + hint.boxCol * boxPxW;
        const by = hy0 + hint.boxRow * boxPxH;
        ctx.fillRect(bx, by, boxPxW, boxPxH);
        ctx.strokeRect(bx + 1, by + 1, boxPxW - 2, boxPxH - 2);
      } else if (hint.scope === "row") {
        const ry = hy0 + hint.row * CELL_SIZE;
        ctx.fillRect(hx0, ry, hSize, CELL_SIZE);
        ctx.strokeRect(hx0 + 1, ry + 1, hSize - 2, CELL_SIZE - 2);
      } else if (hint.scope === "col") {
        const cx = hx0 + hint.col * CELL_SIZE;
        ctx.fillRect(cx, hy0, CELL_SIZE, hSize);
        ctx.strokeRect(cx + 1, hy0 + 1, CELL_SIZE - 2, hSize - 2);
      } else {
        ctx.fillRect(hx0, hy0 + hint.row * CELL_SIZE, hSize, CELL_SIZE);
        ctx.fillRect(hx0 + hint.col * CELL_SIZE, hy0, CELL_SIZE, hSize);
        ctx.fillRect(hx0 + hint.boxCol * boxPxW, hy0 + hint.boxRow * boxPxH, boxPxW, boxPxH);
      }

      // Target cell bright amber/cyan frame
      const tx = hint.gx * CELL_SIZE;
      const ty = hint.gy * CELL_SIZE;
      const pulse = reduceMotion ? 1 : 0.72 + Math.sin(now / 260) * 0.28;
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.24 * pulse).toFixed(3)})`;
      ctx.beginPath();
      ctx.roundRect(tx + 1, ty + 1, CELL_SIZE - 2, CELL_SIZE - 2, 5);
      ctx.fill();
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.roundRect(tx + 2, ty + 2, CELL_SIZE - 4, CELL_SIZE - 4, 5);
      ctx.stroke();
      ctx.restore();
    }

    // Active cloud dissipation bursts scattering outward over newly revealed areas
    if (bgEffects) fog.drawActiveDissipations(ctx, bounds, themeName, now, reduceMotion);

    // Biome name / icon / lock distance badges over visible unexplored region centers
    if (bgEffects) {
      drawRegionLabels(
        ctx,
        bounds,
        game.state.chunks,
        game.state.flags.discoveredRegions,
        zoom,
        themeName
      );
    }

    ctx.restore();

    // Screen-space ambient dust/ember motes and atmospheric vignette
    if (bgEffects) drawScreenAtmosphere(ctx, width, height, themeName, now, reduceMotion);

    const flash = game.state.lastErrorFlash;
    const flashActive = Boolean(flash && now - flash.at < 360);
    // Pure event-driven rendering: only keep rAF alive while an animation is active
    const hasSolvedSheen = !reduceMotion && visibleChunks.some((c) => c.solved && c.solvedAt && now - c.solvedAt < 650);
    return flashActive || hasSolvedSheen || (bgEffects && (fog.hasActiveAnimations(now) || fx.hasActiveFx(now)));
  }

  return {
    resize,
    render,
    triggerFogClear,
    triggerCellPop,
    triggerRowSweep,
    triggerColSweep,
    triggerBoxSweep,
    triggerBurstAtCell,
    triggerBurstAtChunk,
    triggerShockwaveAtChunk,
    triggerFloatTextAtCell,
    triggerFloatTextAtChunk,
    getVisibleCounts: () => ({
      chunks: visibleChunks.length,
      lockedSlots: visibleLockedSlots.length,
      unlockedSlots: visibleUnlockedSlots.length,
      totalChunks: game.state.chunks.size,
      bounds: lastRenderBounds,
    }),
  };
}
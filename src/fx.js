import { CELL_SIZE, CHUNK_SIZE, getChunkSpec } from "./constants.js";

/**
 * Lightweight, blur-free canvas visual effects (juice) manager.
 * Handles cell pop-glow, row/col/box completion sweeps, shield shatter bursts,
 * and relic/chunk reveal sparkles. Automatically skips when reduced motion is enabled.
 */
export function createFxManager() {
  const cellPops = []; // { gx, gy, startAt, dur, color }
  const cellWaves = []; // { gx, gy, startAt, dur, color }
  const sweeps = []; // { x, y, w, h, startAt, dur, color, staticOnly }
  const bursts = []; // { x, y, startAt, dur, color, particles }
  const shockwaves = []; // { x, y, startAt, dur, color, maxRadius }
  const floatTexts = []; // { x, y, text, color, startAt, dur }

  function spawnFloatText(worldX, worldY, text, color = "#38bdf8", reduceMotion = false) {
    if (reduceMotion || !text) return;
    floatTexts.push({ x: worldX, y: worldY, text, color, startAt: performance.now(), dur: 740 });
  }

  function spawnPop(gx, gy, color = "#38bdf8", reduceMotion = false) {
    if (reduceMotion) return;
    cellPops.push({ gx, gy, startAt: performance.now(), dur: 280, color });
  }

  function spawnWaveCell(gx, gy, delayMs, color = "#38bdf8", reduceMotion = false) {
    if (reduceMotion) return;
    cellWaves.push({
      gx,
      gy,
      startAt: performance.now() + delayMs,
      dur: 340,
      color,
    });
  }

  function spawnSweep(x, y, w, h, color = "#34d399", reduceMotion = false) {
    sweeps.push({
      x,
      y,
      w,
      h,
      startAt: performance.now(),
      dur: reduceMotion ? 280 : 480,
      color,
      staticOnly: reduceMotion,
    });
  }

  function spawnRowSweep(chunk, row, reduceMotion = false) {
    const size = chunk.size || 8;
    const x = chunk.x0 * CELL_SIZE;
    const y = (chunk.y0 + row) * CELL_SIZE;
    spawnSweep(x, y, size * CELL_SIZE, CELL_SIZE, "#38bdf8", reduceMotion);
    if (!reduceMotion) {
      for (let c = 0; c < size; c++) {
        spawnWaveCell(chunk.x0 + c, chunk.y0 + row, c * 35, "#38bdf8", false);
      }
    }
  }

  function spawnColSweep(chunk, col, reduceMotion = false) {
    const size = chunk.size || 8;
    const x = (chunk.x0 + col) * CELL_SIZE;
    const y = chunk.y0 * CELL_SIZE;
    spawnSweep(x, y, CELL_SIZE, size * CELL_SIZE, "#38bdf8", reduceMotion);
    if (!reduceMotion) {
      for (let r = 0; r < size; r++) {
        spawnWaveCell(chunk.x0 + col, chunk.y0 + r, r * 35, "#38bdf8", false);
      }
    }
  }

  function spawnBoxSweep(chunk, boxRow, boxCol, reduceMotion = false) {
    const { boxRows, boxCols } = getChunkSpec(chunk.size || 8);
    const x = (chunk.x0 + boxCol * boxCols) * CELL_SIZE;
    const y = (chunk.y0 + boxRow * boxRows) * CELL_SIZE;
    spawnSweep(x, y, boxCols * CELL_SIZE, boxRows * CELL_SIZE, "#34d399", reduceMotion);
    if (!reduceMotion) {
      const gx0 = chunk.x0 + boxCol * boxCols;
      const gy0 = chunk.y0 + boxRow * boxRows;
      let idx = 0;
      for (let r = 0; r < boxRows; r++) {
        for (let c = 0; c < boxCols; c++) {
          spawnWaveCell(gx0 + c, gy0 + r, idx * 35, "#34d399", false);
          idx++;
        }
      }
    }
  }

  function spawnShockwave(worldX, worldY, color = "#38bdf8", reduceMotion = false) {
    if (reduceMotion) return;
    shockwaves.push({
      x: worldX,
      y: worldY,
      startAt: performance.now(),
      dur: 860,
      color,
      maxRadius: CHUNK_SIZE * CELL_SIZE * 0.92,
    });
  }

  function spawnBurst(worldX, worldY, color = "#38bdf8", count = 10, reduceMotion = false) {
    if (reduceMotion) return;
    const particles = [];
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.35;
      const speed = 38 + Math.random() * 54;
      particles.push({
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        size: 3 + Math.random() * 3.8,
        diamond: i % 3 === 0,
      });
    }
    bursts.push({ x: worldX, y: worldY, startAt: performance.now(), dur: 480, color, particles });
  }

  function getCellPopScale(gx, gy, now) {
    for (let i = cellPops.length - 1; i >= 0; i--) {
      const p = cellPops[i];
      const t = (now - p.startAt) / p.dur;
      if (t >= 1) {
        cellPops.splice(i, 1);
        continue;
      }
      if (p.gx === gx && p.gy === gy && t >= 0) {
        return 1 + Math.sin(t * Math.PI) * 0.22;
      }
    }
    return 1;
  }

  function getCellWaveState(gx, gy, now) {
    let best = null;
    for (let i = cellWaves.length - 1; i >= 0; i--) {
      const w = cellWaves[i];
      const t = (now - w.startAt) / w.dur;
      if (t >= 1) {
        cellWaves.splice(i, 1);
        continue;
      }
      if (w.gx === gx && w.gy === gy && t >= 0) {
        const arch = Math.sin(t * Math.PI);
        if (!best || arch > best.arch) {
          best = {
            arch,
            scale: 1 + arch * 0.22,
            offsetY: -arch * 6,
            glowAlpha: arch * 0.65,
            glowColor: w.color,
          };
        }
      }
    }
    return best;
  }

  function drawWorldFx(ctx, now, bounds = null) {
    // 1) Row / Col / Sub-box completion glow sweeps
    for (let i = sweeps.length - 1; i >= 0; i--) {
      const s = sweeps[i];
      const t = (now - s.startAt) / s.dur;
      if (t >= 1) {
        sweeps.splice(i, 1);
        continue;
      }
      if (
        bounds &&
        (s.x + s.w < bounds.minX || s.x > bounds.maxX || s.y + s.h < bounds.minY || s.y > bounds.maxY)
      ) {
        continue;
      }
      const fade = s.staticOnly ? 0.5 : 1 - t;
      const alpha = fade * (s.staticOnly ? 0.16 : 0.26);
      ctx.save();
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.globalAlpha = fade * (s.staticOnly ? 0.38 : 0.68);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.staticOnly ? 2 : 2.5;
      ctx.strokeRect(s.x + 1, s.y + 1, s.w - 2, s.h - 2);
      ctx.restore();
    }

    // 2) Correct cell pop ring
    for (let i = cellPops.length - 1; i >= 0; i--) {
      const p = cellPops[i];
      const t = (now - p.startAt) / p.dur;
      if (t >= 1) {
        cellPops.splice(i, 1);
        continue;
      }
      const cx = (p.gx + 0.5) * CELL_SIZE;
      const cy = (p.gy + 0.5) * CELL_SIZE;
      const r = CELL_SIZE * (0.35 + t * 0.38);
      if (
        bounds &&
        (cx + r < bounds.minX || cx - r > bounds.maxX || cy + r < bounds.minY || cy - r > bounds.maxY)
      ) {
        continue;
      }
      ctx.save();
      ctx.strokeStyle = p.color;
      ctx.globalAlpha = (1 - t) * 0.7;
      ctx.lineWidth = 2.5 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3) Radial bursts (shield shatter, relic pick, chunk reveal)
    for (let i = bursts.length - 1; i >= 0; i--) {
      const b = bursts[i];
      const t = (now - b.startAt) / b.dur;
      if (t >= 1) {
        bursts.splice(i, 1);
        continue;
      }
      if (
        bounds &&
        (b.x + 120 < bounds.minX || b.x - 120 > bounds.maxX || b.y + 120 < bounds.minY || b.y - 120 > bounds.maxY)
      ) {
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      ctx.save();
      ctx.strokeStyle = b.color;
      ctx.globalAlpha = (1 - ease) * 0.85;
      ctx.lineWidth = 3 * (1 - ease * 0.6);
      ctx.beginPath();
      ctx.arc(b.x, b.y, 10 + ease * 46, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = b.color;
      for (const pt of b.particles) {
        const px = b.x + pt.vx * ease;
        const py = b.y + pt.vy * ease;
        const r = pt.size * (1 - ease * 0.42);
        ctx.globalAlpha = 1 - ease;
        ctx.beginPath();
        if (pt.diamond) {
          ctx.moveTo(px, py - r * 1.35);
          ctx.lineTo(px + r * 0.9, py);
          ctx.lineTo(px, py + r * 1.35);
          ctx.lineTo(px - r * 0.9, py);
          ctx.closePath();
        } else {
          ctx.arc(px, py, r, 0, Math.PI * 2);
        }
        ctx.fill();
      }
      ctx.restore();
    }

    // 4) Expanding region discovery shockwave rings
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      const t = (now - sw.startAt) / sw.dur;
      if (t >= 1) {
        shockwaves.splice(i, 1);
        continue;
      }
      const maxR = sw.maxRadius + 24;
      if (
        bounds &&
        (sw.x + maxR < bounds.minX || sw.x - maxR > bounds.maxX || sw.y + maxR < bounds.minY || sw.y - maxR > bounds.maxY)
      ) {
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const r1 = 22 + ease * sw.maxRadius;
      const r2 = 8 + Math.max(0, ease - 0.14) * sw.maxRadius * 0.92;
      ctx.save();
      ctx.strokeStyle = sw.color;
      ctx.globalAlpha = (1 - ease) * 0.85;
      ctx.lineWidth = 6 * (1 - ease * 0.65);
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r1, 0, Math.PI * 2);
      ctx.stroke();

      if (ease > 0.14) {
        ctx.globalAlpha = (1 - ease) * 0.5;
        ctx.lineWidth = 2.6 * (1 - ease * 0.5);
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, r2, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = sw.color;
      ctx.globalAlpha = (1 - ease) * 0.14;
      ctx.beginPath();
      ctx.arc(sw.x, sw.y, r1 * 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 5) Floating world-space feedback texts (+◆, combo, shield, chunk reward)
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      const t = (now - ft.startAt) / ft.dur;
      if (t >= 1) {
        floatTexts.splice(i, 1);
        continue;
      }
      if (
        bounds &&
        (ft.x + 80 < bounds.minX || ft.x - 80 > bounds.maxX || ft.y + 40 < bounds.minY || ft.y - 60 > bounds.maxY)
      ) {
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      const fy = ft.y - ease * 28;
      const alpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = "800 13px -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = "rgba(9, 14, 24, 0.88)";
      ctx.strokeText(ft.text, ft.x, fy);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, fy);
      ctx.restore();
    }
  }

  function hasActiveFx(now) {
    return (
      cellPops.some((p) => now - p.startAt < p.dur) ||
      cellWaves.some((w) => now - w.startAt < w.dur) ||
      sweeps.some((s) => now - s.startAt < s.dur) ||
      bursts.some((b) => now - b.startAt < b.dur) ||
      shockwaves.some((sw) => now - sw.startAt < sw.dur) ||
      floatTexts.some((ft) => now - ft.startAt < ft.dur)
    );
  }

  return {
    spawnPop,
    spawnRowSweep,
    spawnColSweep,
    spawnBoxSweep,
    spawnBurst,
    spawnShockwave,
    spawnFloatText,
    getCellPopScale,
    getCellWaveState,
    drawWorldFx,
    hasActiveFx,
  };
}

const DIGIT_BURST_COLORS = [
  "#38bdf8",
  "#22d3ee",
  "#34d399",
  "#fbbf24",
  "#a78bfa",
  "#f472b6",
];

/**
 * Triggers a centered screen-space burst animation when a digit (1-9)
 * reaches 0 remaining in the active chunk (~600ms, pointer-events: none).
 */
export function triggerDigitBurst(layerEl, digit, { reduceMotion = false } = {}) {
  if (!layerEl || !(digit >= 1 && digit <= 10)) return;

  const burst = document.createElement("div");
  burst.className = "digit-burst";

  const ring = document.createElement("span");
  ring.className = "digit-burst-ring";
  burst.appendChild(ring);

  const numEl = document.createElement("span");
  numEl.className = "digit-burst-num";
  numEl.textContent = String(digit);
  burst.appendChild(numEl);

  if (!reduceMotion) {
    const particleCount = 12;
    for (let i = 0; i < particleCount; i++) {
      const p = document.createElement("span");
      p.className = "digit-burst-particle";
      const angle = (Math.PI * 2 * i) / particleCount + (Math.random() - 0.5) * 0.25;
      const dist = 72 + Math.random() * 58;
      const tx = Math.cos(angle) * dist;
      const ty = Math.sin(angle) * dist;
      p.style.setProperty("--tx", `${tx.toFixed(1)}px`);
      p.style.setProperty("--ty", `${ty.toFixed(1)}px`);
      p.style.setProperty("--p-color", DIGIT_BURST_COLORS[i % DIGIT_BURST_COLORS.length]);
      p.style.setProperty("--p-size", `${(6 + Math.random() * 5).toFixed(1)}px`);
      burst.appendChild(p);
    }
  }

  layerEl.appendChild(burst);
  const cleanupMs = reduceMotion ? 260 : 660;
  setTimeout(() => {
    burst.remove();
  }, cleanupMs);
}

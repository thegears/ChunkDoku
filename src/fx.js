import { BOX_SIZE, CELL_SIZE, CHUNK_SIZE, STEP } from "./constants.js";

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
    const x = chunk.cx * STEP * CELL_SIZE;
    const y = (chunk.cy * STEP + row) * CELL_SIZE;
    spawnSweep(x, y, CHUNK_SIZE * CELL_SIZE, CELL_SIZE, "#38bdf8", reduceMotion);
    if (!reduceMotion) {
      const gx0 = chunk.cx * STEP;
      const gy = chunk.cy * STEP + row;
      for (let c = 0; c < CHUNK_SIZE; c++) {
        spawnWaveCell(gx0 + c, gy, c * 35, "#38bdf8", false);
      }
    }
  }

  function spawnColSweep(chunk, col, reduceMotion = false) {
    const x = (chunk.cx * STEP + col) * CELL_SIZE;
    const y = chunk.cy * STEP * CELL_SIZE;
    spawnSweep(x, y, CELL_SIZE, CHUNK_SIZE * CELL_SIZE, "#38bdf8", reduceMotion);
    if (!reduceMotion) {
      const gx = chunk.cx * STEP + col;
      const gy0 = chunk.cy * STEP;
      for (let r = 0; r < CHUNK_SIZE; r++) {
        spawnWaveCell(gx, gy0 + r, r * 35, "#38bdf8", false);
      }
    }
  }

  function spawnBoxSweep(chunk, boxRow, boxCol, reduceMotion = false) {
    const x = (chunk.cx * STEP + boxCol * BOX_SIZE) * CELL_SIZE;
    const y = (chunk.cy * STEP + boxRow * BOX_SIZE) * CELL_SIZE;
    const s = BOX_SIZE * CELL_SIZE;
    spawnSweep(x, y, s, s, "#34d399", reduceMotion);
    if (!reduceMotion) {
      const gx0 = chunk.cx * STEP + boxCol * BOX_SIZE;
      const gy0 = chunk.cy * STEP + boxRow * BOX_SIZE;
      let idx = 0;
      for (let r = 0; r < BOX_SIZE; r++) {
        for (let c = 0; c < BOX_SIZE; c++) {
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
        size: 3 + Math.random() * 3.5,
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

  function drawWorldFx(ctx, now) {
    // 1) Row / Col / 3x3 Box completion glow sweeps
    for (let i = sweeps.length - 1; i >= 0; i--) {
      const s = sweeps[i];
      const t = (now - s.startAt) / s.dur;
      if (t >= 1) {
        sweeps.splice(i, 1);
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
        ctx.globalAlpha = 1 - ease;
        ctx.beginPath();
        ctx.arc(px, py, pt.size * (1 - ease * 0.45), 0, Math.PI * 2);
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
  }

  function hasActiveFx(now) {
    return (
      cellPops.some((p) => now - p.startAt < p.dur) ||
      cellWaves.some((w) => now - w.startAt < w.dur) ||
      sweeps.some((s) => now - s.startAt < s.dur) ||
      bursts.some((b) => now - b.startAt < b.dur) ||
      shockwaves.some((sw) => now - sw.startAt < sw.dur)
    );
  }

  return {
    spawnPop,
    spawnRowSweep,
    spawnColSweep,
    spawnBoxSweep,
    spawnBurst,
    spawnShockwave,
    getCellPopScale,
    getCellWaveState,
    drawWorldFx,
    hasActiveFx,
  };
}

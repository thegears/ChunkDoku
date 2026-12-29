import { BOX_SIZE, CELL_SIZE, CHUNK_SIZE, STEP } from "./constants.js";

/**
 * Lightweight, blur-free canvas visual effects (juice) manager.
 * Handles cell pop-glow, row/col/box completion sweeps, shield shatter bursts,
 * and relic/chunk reveal sparkles. Automatically skips when reduced motion is enabled.
 */
export function createFxManager() {
  const cellPops = []; // { gx, gy, startAt, dur, color }
  const sweeps = []; // { x, y, w, h, startAt, dur, color }
  const bursts = []; // { x, y, startAt, dur, color, particles }

  function spawnPop(gx, gy, color = "#38bdf8", reduceMotion = false) {
    if (reduceMotion) return;
    cellPops.push({ gx, gy, startAt: performance.now(), dur: 280, color });
  }

  function spawnSweep(x, y, w, h, color = "#34d399", reduceMotion = false) {
    if (reduceMotion) return;
    sweeps.push({ x, y, w, h, startAt: performance.now(), dur: 460, color });
  }

  function spawnRowSweep(chunk, row, reduceMotion = false) {
    const x = chunk.cx * STEP * CELL_SIZE;
    const y = (chunk.cy * STEP + row) * CELL_SIZE;
    spawnSweep(x, y, CHUNK_SIZE * CELL_SIZE, CELL_SIZE, "#38bdf8", reduceMotion);
  }

  function spawnColSweep(chunk, col, reduceMotion = false) {
    const x = (chunk.cx * STEP + col) * CELL_SIZE;
    const y = chunk.cy * STEP * CELL_SIZE;
    spawnSweep(x, y, CELL_SIZE, CHUNK_SIZE * CELL_SIZE, "#38bdf8", reduceMotion);
  }

  function spawnBoxSweep(chunk, boxRow, boxCol, reduceMotion = false) {
    const x = (chunk.cx * STEP + boxCol * BOX_SIZE) * CELL_SIZE;
    const y = (chunk.cy * STEP + boxRow * BOX_SIZE) * CELL_SIZE;
    const s = BOX_SIZE * CELL_SIZE;
    spawnSweep(x, y, s, s, "#34d399", reduceMotion);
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

  function drawWorldFx(ctx, now) {
    // 1) Row / Col / 3x3 Box completion glow sweeps
    for (let i = sweeps.length - 1; i >= 0; i--) {
      const s = sweeps[i];
      const t = (now - s.startAt) / s.dur;
      if (t >= 1) {
        sweeps.splice(i, 1);
        continue;
      }
      const alpha = (1 - t) * 0.32;
      ctx.save();
      ctx.fillStyle = s.color;
      ctx.globalAlpha = alpha;
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.globalAlpha = (1 - t) * 0.72;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 2.5;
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
  }

  function hasActiveFx(now) {
    return (
      cellPops.some((p) => now - p.startAt < p.dur) ||
      sweeps.some((s) => now - s.startAt < s.dur) ||
      bursts.some((b) => now - b.startAt < b.dur)
    );
  }

  return {
    spawnPop,
    spawnRowSweep,
    spawnColSweep,
    spawnBoxSweep,
    spawnBurst,
    getCellPopScale,
    drawWorldFx,
    hasActiveFx,
  };
}

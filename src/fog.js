import { drawAtlasLandmarks } from "./atlas.js";
import { CELL_SIZE, CHUNK_SIZE, STEP } from "./constants.js";
import { getRegionAtWorld } from "./regions.js";

const DISSIPATE_MS = 680; // 0.5–0.8s smooth cloud scatter
const FOG_TILE_SIZE = 320; // World-space tile size for infinite drifting clouds
const MASK_SCALE = 0.5; // Half-res offscreen mask: silky feathering & fast on mobile

function hash2d(tx, ty, i) {
  let n = Math.imul(tx, 374761393) + Math.imul(ty, 668265263) + Math.imul(i, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function getThemeFogPalette(themeName) {
  if (themeName === "light") {
    return {
      base: "rgba(218, 226, 236, 0.80)",
      cloud: [194, 206, 220],
      highlight: [244, 247, 251],
    };
  }
  if (themeName === "ocean") {
    return {
      base: "rgba(7, 19, 28, 0.88)",
      cloud: [18, 48, 66],
      highlight: [44, 102, 128],
    };
  }
  return {
    base: "rgba(8, 12, 19, 0.89)",
    cloud: [19, 27, 42],
    highlight: [44, 64, 92],
  };
}

/**
 * Full-viewport Fog of War renderer with soft radial cutout masks.
 * Zero filter: blur() — uses a half-resolution offscreen canvas, radial gradients,
 * opacity/transform animations, and frustum-culled cloud tiles.
 */
export function createFogRenderer() {
  const puffCache = new Map();
  const dissipations = new Map(); // key -> { cx, cy, startAt }

  let maskCanvas = null;
  let maskCtx = null;
  let lastMaskKey = "";

  function ensureMaskCanvas(width, height) {
    if (typeof document === "undefined") return null;
    const mw = Math.max(1, Math.round(width * MASK_SCALE));
    const mh = Math.max(1, Math.round(height * MASK_SCALE));
    if (!maskCanvas) {
      maskCanvas = document.createElement("canvas");
      maskCtx = maskCanvas.getContext("2d");
    }
    if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
      maskCanvas.width = mw;
      maskCanvas.height = mh;
    }
    return maskCtx;
  }

  function getBurstPuffs(cx, cy) {
    const key = `b:${cx},${cy}`;
    let puffs = puffCache.get(key);
    if (puffs) return puffs;

    const size = CHUNK_SIZE * CELL_SIZE;
    puffs = [];
    for (let i = 0; i < 10; i++) {
      const rx = hash2d(cx, cy, i * 3 + 1);
      const ry = hash2d(cx, cy, i * 3 + 2);
      const rr = hash2d(cx, cy, i * 3 + 3);
      const nx = -0.08 + rx * 1.16;
      const ny = -0.08 + ry * 1.16;
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const len = Math.hypot(dx, dy) || 1;
      puffs.push({
        ox: nx * size,
        oy: ny * size,
        dirX: dx / len,
        dirY: dy / len,
        radius: size * (0.28 + rr * 0.22),
        alpha: 0.45 + (i % 3) * 0.1,
      });
    }
    puffCache.set(key, puffs);
    return puffs;
  }

  function triggerDissipation(cx, cy, reduceMotion = false) {
    if (reduceMotion) {
      dissipations.delete(`${cx},${cy}`);
      return;
    }
    dissipations.set(`${cx},${cy}`, {
      cx,
      cy,
      startAt: performance.now(),
    });
  }

  function drawRadialCutout(fctx, centerX, centerY, innerR, outerR, strength = 1) {
    const grad = fctx.createRadialGradient(centerX, centerY, innerR, centerX, centerY, outerR);
    grad.addColorStop(0, `rgba(0, 0, 0, ${strength.toFixed(3)})`);
    grad.addColorStop(0.54, `rgba(0, 0, 0, ${(strength * 0.68).toFixed(3)})`);
    grad.addColorStop(0.82, `rgba(0, 0, 0, ${(strength * 0.22).toFixed(3)})`);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    fctx.fillStyle = grad;
    fctx.beginPath();
    fctx.arc(centerX, centerY, outerR, 0, Math.PI * 2);
    fctx.fill();
  }

  /**
   * Renders the full-viewport billowing fog blanket with soft feathered cutouts
   * around all active chunks and unlocked neighbor gateways.
   */
  function drawViewportFog(ctx, camera, bounds, { chunks, neighborSlots, voidRegions = [], themeName, now, reduceMotion }) {
    const { width, height, x, y, zoom } = camera.cam;
    const fctx = ensureMaskCanvas(width, height);
    if (!fctx) return;

    const chunkList = Array.isArray(chunks) ? chunks : Array.from(chunks.values());
    let unlockedCount = 0;
    for (const slot of neighborSlots) {
      if (slot.unlocked) unlockedCount++;
    }
    const animating = !reduceMotion && hasActiveAnimations(now);
    const maskKey = `${width}x${height}:${x.toFixed(1)},${y.toFixed(1)}:${zoom.toFixed(4)}:${themeName}:${chunkList.length}:${unlockedCount}:${voidRegions.length}`;

    if (!animating && maskKey === lastMaskKey) {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(1 / zoom, 1 / zoom);
      ctx.translate(-width / 2, -height / 2);
      ctx.drawImage(maskCanvas, 0, 0, width, height);
      ctx.restore();
      return;
    }
    lastMaskKey = animating ? "" : maskKey;

    const pal = getThemeFogPalette(themeName);
    const size = CHUNK_SIZE * CELL_SIZE;

    fctx.save();
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, maskCanvas.width, maskCanvas.height);

    // 1) Base viewport mist blanket covering the entire unexplored map
    fctx.globalCompositeOperation = "source-over";
    fctx.fillStyle = pal.base;
    fctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);

    // Transform into world space at half resolution
    fctx.scale(MASK_SCALE, MASK_SCALE);
    fctx.translate(width / 2, height / 2);
    fctx.scale(zoom, zoom);
    fctx.translate(-x, -y);

    // 2) Frustum-culled organic cloud puffs across the visible viewport
    const minTX = Math.floor(bounds.minX / FOG_TILE_SIZE) - 1;
    const maxTX = Math.floor(bounds.maxX / FOG_TILE_SIZE) + 1;
    const minTY = Math.floor(bounds.minY / FOG_TILE_SIZE) - 1;
    const maxTY = Math.floor(bounds.maxY / FOG_TILE_SIZE) + 1;
    const [cr, cg, cb] = pal.cloud;
    const [hr, hg, hb] = pal.highlight;

    for (let tx = minTX; tx <= maxTX; tx++) {
      for (let ty = minTY; ty <= maxTY; ty++) {
        for (let i = 0; i < 3; i++) {
          const rx = hash2d(tx, ty, i * 4 + 1);
          const ry = hash2d(tx, ty, i * 4 + 2);
          const rr = hash2d(tx, ty, i * 4 + 3);
          const px = (tx + rx) * FOG_TILE_SIZE;
          const py = (ty + ry) * FOG_TILE_SIZE;
          const rad = FOG_TILE_SIZE * (0.48 + rr * 0.42);
          const isLight = i === 0;
          const region = themeName === "light" ? null : getRegionAtWorld(px, py);
          const [br, bg, bb] = region ? region.cloudRgb : [cr, cg, cb];
          const grad = fctx.createRadialGradient(px, py, rad * 0.08, px, py, rad);
          if (isLight) {
            const mr = Math.round((br + hr) * 0.5);
            const mg = Math.round((bg + hg) * 0.5);
            const mb = Math.round((bb + hb) * 0.5);
            grad.addColorStop(0, `rgba(${mr}, ${mg}, ${mb}, 0.5)`);
            grad.addColorStop(0.55, `rgba(${br}, ${bg}, ${bb}, 0.24)`);
          } else {
            grad.addColorStop(0, `rgba(${br}, ${bg}, ${bb}, 0.58)`);
            grad.addColorStop(0.6, `rgba(${br}, ${bg}, ${bb}, 0.28)`);
          }
          grad.addColorStop(1, `rgba(${br}, ${bg}, ${bb}, 0)`);
          fctx.fillStyle = grad;
          fctx.beginPath();
          fctx.arc(px, py, rad, 0, Math.PI * 2);
          fctx.fill();
        }
      }
    }

    // 2.5) Subtle fantasy cartography silhouettes peeking through the unexplored fog
    drawAtlasLandmarks(fctx, bounds, themeName);

    // 3) Punch soft feathered radial cutouts around open chunks and unlocked gateways
    fctx.globalCompositeOperation = "destination-out";

    for (const chunk of chunkList) {
      const cSize = (chunk.size || CHUNK_SIZE) * CELL_SIZE;
      const centerX = (chunk.x0 ?? chunk.cx * STEP) * CELL_SIZE + cSize / 2;
      const centerY = (chunk.y0 ?? chunk.cy * STEP) * CELL_SIZE + cSize / 2;
      const anim = dissipations.get(`${chunk.cx},${chunk.cy}`);
      let progress = 1;
      if (anim && !reduceMotion) {
        const t = Math.min(1, (now - anim.startAt) / DISSIPATE_MS);
        progress = 1 - Math.pow(1 - t, 3);
      }
      drawRadialCutout(
        fctx,
        centerX,
        centerY,
        cSize * (0.58 * progress),
        cSize * (0.62 + 0.56 * progress),
        1
      );
    }

    for (const slot of neighborSlots) {
      if (!slot.unlocked) continue;
      const sSize = (slot.size || CHUNK_SIZE) * CELL_SIZE;
      const centerX = (slot.x0 ?? slot.cx * STEP) * CELL_SIZE + sSize / 2;
      const centerY = (slot.y0 ?? slot.cy * STEP) * CELL_SIZE + sSize / 2;
      const anim = dissipations.get(`${slot.cx},${slot.cy}`);
      let progress = 1;
      if (anim && !reduceMotion) {
        const t = Math.min(1, (now - anim.startAt) / DISSIPATE_MS);
        progress = 1 - Math.pow(1 - t, 3);
      }
      drawRadialCutout(
        fctx,
        centerX,
        centerY,
        sSize * (0.2 * progress),
        sSize * (0.48 + 0.34 * progress),
        0.92
      );
    }

    for (const vr of voidRegions) {
      const span = Math.max(vr.w, vr.h) * CELL_SIZE;
      drawRadialCutout(
        fctx,
        vr.cx,
        vr.cy,
        span * 0.42,
        span * 0.78,
        0.96
      );
    }

    fctx.restore();

    // Composite the entire fog layer in one fast screen-space blit
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1 / zoom, 1 / zoom);
    ctx.translate(-width / 2, -height / 2);
    ctx.drawImage(maskCanvas, 0, 0, width, height);
    ctx.restore();
  }

  function drawActiveDissipations(ctx, bounds, themeName, now, reduceMotion) {
    if (reduceMotion) {
      dissipations.clear();
      return;
    }
    const size = CHUNK_SIZE * CELL_SIZE;
    const [cr, cg, cb] = getThemeFogPalette(themeName).cloud;

    for (const [key, anim] of dissipations.entries()) {
      const t = Math.min(1, (now - anim.startAt) / DISSIPATE_MS);
      if (t >= 1) {
        dissipations.delete(key);
        continue;
      }

      const x0 = anim.cx * STEP * CELL_SIZE;
      const y0 = anim.cy * STEP * CELL_SIZE;
      const pad = size * 0.5;
      if (
        x0 + size + pad < bounds.minX ||
        x0 - pad > bounds.maxX ||
        y0 + size + pad < bounds.minY ||
        y0 - pad > bounds.maxY
      ) {
        continue;
      }

      const ease = 1 - Math.pow(1 - t, 3);
      const puffs = getBurstPuffs(anim.cx, anim.cy);
      ctx.save();
      for (const p of puffs) {
        const px = x0 + p.ox + p.dirX * ease * size * 0.48;
        const py = y0 + p.oy + p.dirY * ease * size * 0.48;
        const rad = p.radius * (1 + ease * 0.28);
        const a = Math.max(0, p.alpha * (1 - ease));
        if (a <= 0.01) continue;
        const grad = ctx.createRadialGradient(px, py, rad * 0.08, px, py, rad);
        grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${a.toFixed(3)})`);
        grad.addColorStop(1, `rgba(${cr}, ${cg}, ${cb}, 0)`);
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  function hasActiveAnimations(now) {
    for (const [key, anim] of dissipations.entries()) {
      if (now - anim.startAt < DISSIPATE_MS) return true;
      dissipations.delete(key);
    }
    return false;
  }

  return {
    triggerDissipation,
    drawViewportFog,
    drawActiveDissipations,
    hasActiveAnimations,
  };
}

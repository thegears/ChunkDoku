import { CELL_SIZE, CHUNK_SIZE, STEP } from "./constants.js";

function computeMapBounds(chunks, slots = []) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const c of chunks) {
    if (c.superseded) continue;
    const sz = (c.size || CHUNK_SIZE) * CELL_SIZE;
    const x0 = (c.x0 ?? c.cx * STEP) * CELL_SIZE;
    const y0 = (c.y0 ?? c.cy * STEP) * CELL_SIZE;
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x0 + sz > maxX) maxX = x0 + sz;
    if (y0 + sz > maxY) maxY = y0 + sz;
  }

  for (const s of slots) {
    if (!s.unlocked) continue;
    const sz = (s.size || CHUNK_SIZE) * CELL_SIZE;
    const x0 = (s.x0 ?? s.cx * STEP) * CELL_SIZE;
    const y0 = (s.y0 ?? s.cy * STEP) * CELL_SIZE;
    if (x0 < minX) minX = x0;
    if (y0 < minY) minY = y0;
    if (x0 + sz > maxX) maxX = x0 + sz;
    if (y0 + sz > maxY) maxY = y0 + sz;
  }

  if (!Number.isFinite(minX)) {
    return { minX: 0, minY: 0, maxX: CELL_SIZE * 4, maxY: CELL_SIZE * 4 };
  }
  const pad = CELL_SIZE * 2;
  return { minX: minX - pad, minY: minY - pad, maxX: maxX + pad, maxY: maxY + pad };
}

export function createMinimap(canvas, camera, game, { onNavigate } = {}) {
  if (!canvas) return { draw: () => {}, isVisible: () => false, setVisible: () => {} };
  const ctx = canvas.getContext("2d");
  let visible = false;
  let lastTransform = null; // { scale, ox, oy, width, height }
  let dragging = false;

  function draw() {
    if (!visible || !ctx) return;
    const rect = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : { width: 156, height: 118 };
    const width = Math.max(100, Math.round(rect.width || 156));
    const height = Math.max(80, Math.round(rect.height || 118));
    const dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const isLight = game.getActiveTheme() === "light";
    ctx.fillStyle = isLight ? "rgba(241, 245, 249, 0.92)" : "rgba(10, 15, 25, 0.88)";
    ctx.fillRect(0, 0, width, height);

    const chunks = Array.from(game.state.chunks.values()).filter((c) => !c.superseded);
    const unlockedSlots = game.getUnlockedSlots();
    const bounds = computeMapBounds(chunks, unlockedSlots);
    const worldW = Math.max(1, bounds.maxX - bounds.minX);
    const worldH = Math.max(1, bounds.maxY - bounds.minY);
    const scale = Math.min((width - 12) / worldW, (height - 12) / worldH);
    const ox = (width - worldW * scale) / 2 - bounds.minX * scale;
    const oy = (height - worldH * scale) / 2 - bounds.minY * scale;
    lastTransform = { scale, ox, oy, width, height };

    const activeChunk = game.getActiveChunk();

    // Unlocked '+' slots as subtle dashed/bright markers
    for (const s of unlockedSlots) {
      const sx = (s.x0 ?? s.cx * STEP) * CELL_SIZE * scale + ox;
      const sy = (s.y0 ?? s.cy * STEP) * CELL_SIZE * scale + oy;
      const sw = Math.max(3, (s.size || CHUNK_SIZE) * CELL_SIZE * scale);
      ctx.fillStyle = isLight ? "rgba(37, 99, 235, 0.25)" : "rgba(56, 189, 248, 0.28)";
      ctx.strokeStyle = isLight ? "#2563eb" : "#38bdf8";
      ctx.lineWidth = 1;
      ctx.fillRect(sx, sy, sw, sw);
      ctx.strokeRect(sx, sy, sw, sw);
    }

    // Active/solved chunks
    for (const c of chunks) {
      const cx = c.x0 * CELL_SIZE * scale + ox;
      const cy = c.y0 * CELL_SIZE * scale + oy;
      const cw = Math.max(4, (c.size || CHUNK_SIZE) * CELL_SIZE * scale);
      const isCur = activeChunk && c.cx === activeChunk.cx && c.cy === activeChunk.cy;
      ctx.fillStyle = c.solved
        ? isLight ? "rgba(16, 185, 129, 0.55)" : "rgba(52, 211, 153, 0.45)"
        : c.frameColor || "#38bdf8";
      ctx.fillRect(cx, cy, cw, cw);
      if (isCur) {
        ctx.strokeStyle = isLight ? "#0f172a" : "#ffffff";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(cx - 0.5, cy - 0.5, cw + 1, cw + 1);
      }
    }

    // Current camera viewport box
    const vb = camera.getVisibleWorldBounds(0);
    const vx = vb.minX * scale + ox;
    const vy = vb.minY * scale + oy;
    const vw = (vb.maxX - vb.minX) * scale;
    const vh = (vb.maxY - vb.minY) * scale;
    ctx.strokeStyle = isLight ? "#0f172a" : "rgba(255, 255, 255, 0.8)";
    ctx.lineWidth = 1.2;
    ctx.strokeRect(vx, vy, vw, vh);
  }

  function navigateAtEvent(e) {
    if (!lastTransform || !onNavigate) return;
    const rect = canvas.getBoundingClientRect();
    const px = e.clientX - rect.left;
    const py = e.clientY - rect.top;
    const wx = (px - lastTransform.ox) / lastTransform.scale;
    const wy = (py - lastTransform.oy) / lastTransform.scale;
    onNavigate(wx, wy);
  }

  if (typeof canvas.addEventListener === "function") {
    canvas.addEventListener("pointerdown", (e) => {
      e.stopPropagation();
      dragging = true;
      navigateAtEvent(e);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!dragging) return;
      e.stopPropagation();
      navigateAtEvent(e);
    });
    canvas.addEventListener("pointerup", () => { dragging = false; });
    canvas.addEventListener("pointercancel", () => { dragging = false; });
    canvas.addEventListener("pointerleave", () => { dragging = false; });
  }

  return {
    draw,
    isVisible: () => visible,
    setVisible(v) {
      visible = Boolean(v);
      if (visible) draw();
    },
  };
}

export function renderMapSilhouette(canvas, game) {
  if (!canvas) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const width = 280;
  const height = 96;
  const dpr = Math.min((typeof window !== "undefined" && window.devicePixelRatio) || 1, 2);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  const isLight = game.getActiveTheme() === "light";
  ctx.fillStyle = isLight ? "#f1f5f9" : "rgba(15, 23, 42, 0.72)";
  ctx.fillRect(0, 0, width, height);

  const chunks = Array.from(game.state.chunks.values()).filter((c) => !c.superseded);
  if (chunks.length === 0) return;

  const bounds = computeMapBounds(chunks);
  const worldW = Math.max(1, bounds.maxX - bounds.minX);
  const worldH = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((width - 20) / worldW, (height - 16) / worldH);
  const ox = (width - worldW * scale) / 2 - bounds.minX * scale;
  const oy = (height - worldH * scale) / 2 - bounds.minY * scale;

  let farthest = chunks[0];
  let maxDist = -1;

  for (const c of chunks) {
    const cx = c.x0 * CELL_SIZE * scale + ox;
    const cy = c.y0 * CELL_SIZE * scale + oy;
    const cw = Math.max(4, (c.size || CHUNK_SIZE) * CELL_SIZE * scale);
    ctx.fillStyle = c.solved
      ? "#34d399"
      : c.frameColor || "#38bdf8";
    ctx.fillRect(cx, cy, cw, cw);
    ctx.strokeStyle = isLight ? "#0f172a" : "rgba(255,255,255,0.45)";
    ctx.lineWidth = 0.8;
    ctx.strokeRect(cx, cy, cw, cw);

    const d = Math.hypot(c.cx, c.cy);
    if (d > maxDist) {
      maxDist = d;
      farthest = c;
    }
  }

  // Origin marker (cyan)
  const origin = chunks.find((c) => c.cx === 0 && c.cy === 0);
  if (origin) {
    const oxp = (origin.x0 + (origin.size || 2) / 2) * CELL_SIZE * scale + ox;
    const oyp = (origin.y0 + (origin.size || 2) / 2) * CELL_SIZE * scale + oy;
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.arc(oxp, oyp, 3.2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Farthest chunk marker (gold)
  if (farthest && farthest !== origin) {
    const fxp = (farthest.x0 + (farthest.size || 2) / 2) * CELL_SIZE * scale + ox;
    const fyp = (farthest.y0 + (farthest.size || 2) / 2) * CELL_SIZE * scale + oy;
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(fxp, fyp, 3.8, 0, Math.PI * 2);
    ctx.fill();
  }
}

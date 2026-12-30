import { CELL_SIZE, CHUNK_SIZE, MAX_ZOOM, MIN_ZOOM, STEP } from "./constants.js";

export function createCamera() {
  const cam = {
    x: (CHUNK_SIZE * CELL_SIZE) / 2,
    y: (CHUNK_SIZE * CELL_SIZE) / 2,
    zoom: 1,
    width: window.innerWidth,
    height: window.innerHeight,
  };

  function resize(width, height) {
    cam.width = width;
    cam.height = height;
  }

  function clampZoom(z) {
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  }

  function worldToScreen(wx, wy) {
    return {
      x: (wx - cam.x) * cam.zoom + cam.width / 2,
      y: (wy - cam.y) * cam.zoom + cam.height / 2,
    };
  }

  function screenToWorld(sx, sy) {
    return {
      x: (sx - cam.width / 2) / cam.zoom + cam.x,
      y: (sy - cam.height / 2) / cam.zoom + cam.y,
    };
  }

  function screenToCell(sx, sy) {
    const w = screenToWorld(sx, sy);
    return {
      gx: Math.floor(w.x / CELL_SIZE),
      gy: Math.floor(w.y / CELL_SIZE),
    };
  }

  function panByScreenDelta(dx, dy) {
    cam.x -= dx / cam.zoom;
    cam.y -= dy / cam.zoom;
  }

  function zoomAt(screenX, screenY, factor) {
    const before = screenToWorld(screenX, screenY);
    cam.zoom = clampZoom(cam.zoom * factor);
    const after = screenToWorld(screenX, screenY);
    cam.x += before.x - after.x;
    cam.y += before.y - after.y;
  }

  function getVisibleWorldBounds(margin = 0) {
    const topLeft = screenToWorld(-margin, -margin);
    const bottomRight = screenToWorld(cam.width + margin, cam.height + margin);
    return {
      minX: topLeft.x,
      minY: topLeft.y,
      maxX: bottomRight.x,
      maxY: bottomRight.y,
    };
  }

  let animRaf = 0;

  function prefersReducedMotion() {
    return (
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
  }

  function stopAnimation() {
    if (animRaf) {
      cancelAnimationFrame(animRaf);
      animRaf = 0;
    }
  }

  function getChunkTarget(cx, cy, fit = true, rect = null) {
    const sizeCells = rect?.size || CHUNK_SIZE;
    const worldSize = sizeCells * CELL_SIZE;
    let x = (rect ? rect.x0 : cx * STEP) * CELL_SIZE + worldSize / 2;
    let y = (rect ? rect.y0 : cy * STEP) * CELL_SIZE + worldSize / 2;
    let zoom = cam.zoom;

    if (fit) {
      // Reserve space for roguelike top HUD, bottom relic+keypad bar, and a glimpse of foggy neighbor silhouettes
      const topInset = 104;
      const bottomInset = cam.width < 600 ? 176 : 168;
      const availW = Math.max(220, cam.width - 56);
      const availH = Math.max(220, cam.height - topInset - bottomInset);
      zoom = clampZoom(Math.min(availW / worldSize, availH / worldSize, 1.35));
      y += (bottomInset - topInset) / 2 / zoom;
    }
    return { x, y, zoom };
  }

  function centerOnChunk(cx, cy, fit = true, rect = null) {
    stopAnimation();
    const target = getChunkTarget(cx, cy, fit, rect);
    cam.x = target.x;
    cam.y = target.y;
    cam.zoom = target.zoom;
  }

  // Exact cubic-bezier(0.22, 1, 0.36, 1) ease curve for snappy, silky recenter
  function easeOutQuinticBezier(t) {
    // Fast cubic-bezier solver approximation for (0.22, 1, 0.36, 1)
    let u = t;
    for (let i = 0; i < 4; i++) {
      const inv = 1 - u;
      const bx = 3 * inv * inv * u * 0.22 + 3 * inv * u * u * 0.36 + u * u * u;
      const dbx = 3 * inv * inv * 0.22 + 6 * inv * u * (0.36 - 0.22) + 3 * u * u * (1 - 0.36);
      if (Math.abs(dbx) < 1e-5) break;
      u -= (bx - t) / dbx;
      u = Math.max(0, Math.min(1, u));
    }
    const inv = 1 - u;
    return 3 * inv * inv * u * 1 + 3 * inv * u * u * 1 + u * u * u;
  }

  function animateToChunk(cx, cy, { fit = false, duration = 420, rect = null, onUpdate, onDone } = {}) {
    stopAnimation();
    const target = getChunkTarget(cx, cy, fit, rect);
    if (prefersReducedMotion() || duration <= 0) {
      cam.x = target.x;
      cam.y = target.y;
      cam.zoom = target.zoom;
      onUpdate?.();
      onDone?.();
      return;
    }

    const start = { x: cam.x, y: cam.y, zoom: cam.zoom };
    const startTime = performance.now();

    function step(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = easeOutQuinticBezier(t);
      cam.x = start.x + (target.x - start.x) * ease;
      cam.y = start.y + (target.y - start.y) * ease;
      cam.zoom = start.zoom + (target.zoom - start.zoom) * ease;
      onUpdate?.();

      if (t < 1) {
        animRaf = requestAnimationFrame(step);
      } else {
        animRaf = 0;
        onDone?.();
      }
    }

    animRaf = requestAnimationFrame(step);
  }

  function animateToWorld(wx, wy, { duration = 260, onUpdate, onDone } = {}) {
    stopAnimation();
    if (prefersReducedMotion() || duration <= 0) {
      cam.x = wx;
      cam.y = wy;
      onUpdate?.();
      onDone?.();
      return;
    }
    const start = { x: cam.x, y: cam.y };
    const startTime = performance.now();
    function step(now) {
      const t = Math.min(1, (now - startTime) / duration);
      const ease = easeOutQuinticBezier(t);
      cam.x = start.x + (wx - start.x) * ease;
      cam.y = start.y + (wy - start.y) * ease;
      onUpdate?.();
      if (t < 1) animRaf = requestAnimationFrame(step);
      else {
        animRaf = 0;
        onDone?.();
      }
    }
    animRaf = requestAnimationFrame(step);
  }

  return {
    cam,
    resize,
    worldToScreen,
    screenToWorld,
    screenToCell,
    panByScreenDelta,
    zoomAt,
    getVisibleWorldBounds,
    centerOnChunk,
    animateToChunk,
    animateToWorld,
    stopAnimation,
  };
}

import { CELL_SIZE, CHUNK_SIZE, STEP, TAP_THRESHOLD } from "./constants.js";

export function attachInput(canvas, camera, game, callbacks) {
  const pointers = new Map();
  let activePointerId = null;
  let lastPinchDist = null;
  let lastPinchMid = null;
  let isDragging = false;
  let movedBeyondTap = false;

  function safeReleasePointerCapture(pointerId) {
    if (pointerId == null) return;
    try {
      if (canvas.hasPointerCapture?.(pointerId)) {
        canvas.releasePointerCapture(pointerId);
      }
    } catch {
      // Ignore InvalidPointerId / already-released errors on mobile browsers
    }
  }

  function resetInputState() {
    for (const id of pointers.keys()) {
      safeReleasePointerCapture(id);
    }
    pointers.clear();
    activePointerId = null;
    lastPinchDist = null;
    lastPinchMid = null;
    isDragging = false;
    movedBeyondTap = false;
    canvas.classList.remove("is-dragging");
  }

  function isBlocked() {
    return Boolean(callbacks.isInteractionBlocked?.());
  }

  function findSlotAtWorld(wx, wy, includeLocked = false) {
    const size = CHUNK_SIZE * CELL_SIZE;
    const list = includeLocked ? game.getNeighborPreviewSlots() : game.getUnlockedSlots();
    for (const slot of list) {
      const x0 = slot.cx * STEP * CELL_SIZE;
      const y0 = slot.cy * STEP * CELL_SIZE;
      if (wx >= x0 && wx < x0 + size && wy >= y0 && wy < y0 + size) {
        return slot;
      }
    }
    return null;
  }

  function handleTap(sx, sy) {
    if (isBlocked()) return;
    const { gx, gy } = camera.screenToCell(sx, sy);
    const cell = game.getCell(gx, gy);

    if (cell) {
      game.state.selected = { gx, gy };
      game.persist();
      callbacks.onChange();
      return;
    }

    const w = camera.screenToWorld(sx, sy);
    const slot = findSlotAtWorld(w.x, w.y, true);
    if (slot) {
      if (slot.unlocked) {
        callbacks.onExpandSlot(slot);
      } else {
        callbacks.onLockedSlotTap?.(slot);
      }
      return;
    }

    game.state.selected = null;
    game.persist();
    callbacks.onChange();
  }

  function getPinchMetrics() {
    const [a, b] = Array.from(pointers.values());
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return {
      dist: Math.hypot(dx, dy),
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  function onPointerDown(e) {
    if (isBlocked()) {
      resetInputState();
      return;
    }
    if (e.pointerType === "mouse" && e.button !== 0) return;

    // Clear stale single-pointer state before starting a fresh mouse or touch gesture
    if (e.pointerType === "mouse" && pointers.size > 0) {
      resetInputState();
    } else if (pointers.size >= 2 && !pointers.has(e.pointerId)) {
      resetInputState();
    }

    camera.stopAnimation?.();

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // Some WebViews throw when pointer capture isn't available
    }

    pointers.set(e.pointerId, {
      x: e.clientX,
      y: e.clientY,
      startX: e.clientX,
      startY: e.clientY,
    });

    if (pointers.size === 1) {
      activePointerId = e.pointerId;
      isDragging = false;
      movedBeyondTap = false;
    } else if (pointers.size === 2) {
      activePointerId = null;
      movedBeyondTap = true;
      isDragging = true;
      const metrics = getPinchMetrics();
      lastPinchDist = metrics.dist;
      lastPinchMid = metrics.mid;
    }
  }

  function onTouchStart(e) {
    if (isBlocked()) {
      resetInputState();
      return;
    }
    // If a fresh single touch starts while stale pointer state lingers, clean it
    if (e.touches.length === 1 && pointers.size > 1) {
      resetInputState();
    }
  }

  function onPointerMove(e) {
    if (isBlocked()) {
      if (pointers.size > 0) resetInputState();
      return;
    }

    const entry = pointers.get(e.pointerId);

    if (!entry) {
      if (e.pointerType === "mouse") {
        const w = camera.screenToWorld(e.clientX, e.clientY);
        const slot = findSlotAtWorld(w.x, w.y);
        const prev = game.state.hoveredSlot;
        const changed = prev?.cx !== slot?.cx || prev?.cy !== slot?.cy;
        if (changed) {
          game.state.hoveredSlot = slot ? { cx: slot.cx, cy: slot.cy } : null;
          canvas.style.cursor = slot ? "pointer" : "grab";
          callbacks.onRequestRender();
        }
      }
      return;
    }

    const dx = e.clientX - entry.x;
    const dy = e.clientY - entry.y;
    entry.x = e.clientX;
    entry.y = e.clientY;

    if (pointers.size === 2) {
      const { dist, mid } = getPinchMetrics();
      if (lastPinchMid) {
        camera.panByScreenDelta(mid.x - lastPinchMid.x, mid.y - lastPinchMid.y);
      }
      if (lastPinchDist && dist > 10) {
        camera.zoomAt(mid.x, mid.y, dist / lastPinchDist);
      }
      lastPinchDist = dist;
      lastPinchMid = mid;
      callbacks.onRequestRender();
      return;
    }

    if (activePointerId !== null && activePointerId !== e.pointerId) return;

    const totalMove = Math.hypot(entry.x - entry.startX, entry.y - entry.startY);
    if (totalMove > TAP_THRESHOLD) {
      movedBeyondTap = true;
      isDragging = true;
      canvas.classList.add("is-dragging");
    }

    if (isDragging) {
      camera.panByScreenDelta(dx, dy);
      callbacks.onRequestRender();
    }
  }

  function onPointerUp(e) {
    const entry = pointers.get(e.pointerId);
    safeReleasePointerCapture(e.pointerId);
    if (!entry) return;

    const shouldTap = pointers.size === 1 && !movedBeyondTap && e.type === "pointerup";
    pointers.delete(e.pointerId);

    if (pointers.size < 2) {
      lastPinchDist = null;
      lastPinchMid = null;
    }

    if (pointers.size === 0) {
      canvas.classList.remove("is-dragging");
      activePointerId = null;
      isDragging = false;
      movedBeyondTap = false;
      if (shouldTap) {
        handleTap(e.clientX, e.clientY);
      }
    }
  }

  function onTouchEndFallback(e) {
    if (e.touches.length === 0 && pointers.size > 0) {
      resetInputState();
    }
  }

  function onVisibilityChange() {
    if (document.hidden) resetInputState();
  }

  function onWheel(e) {
    if (isBlocked()) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.1 : 1 / 1.1;
    camera.zoomAt(e.clientX, e.clientY, factor);
    callbacks.onRequestRender();
  }

  function onKeyDown(e) {
    if (e.key === "Escape") {
      callbacks.onEscape?.();
      return;
    }
    if (isBlocked()) return;

    if (e.key >= "1" && e.key <= "9") {
      callbacks.onNumberInput(Number(e.key));
      return;
    }
    if (e.key === "Backspace" || e.key === "Delete" || e.key === "0") {
      callbacks.onNumberInput(0);
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      callbacks.onUndo();
      return;
    }
    if (e.key.toLowerCase() === "n") {
      callbacks.onToggleNotes();
      return;
    }
    if (e.key.toLowerCase() === "c") {
      callbacks.onCenter();
      return;
    }

    const dir = {
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
    }[e.key];

    if (dir && game.state.selected) {
      const next = {
        gx: game.state.selected.gx + dir[0],
        gy: game.state.selected.gy + dir[1],
      };
      if (game.getCell(next.gx, next.gy)) {
        e.preventDefault();
        game.state.selected = next;
        game.persist();
        callbacks.onChange();
      }
    }
  }

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("touchstart", onTouchStart, { passive: true });
  canvas.addEventListener("mouseleave", resetInputState);
  window.addEventListener("pointermove", onPointerMove);
  window.addEventListener("pointerup", onPointerUp);
  window.addEventListener("pointercancel", onPointerUp);
  window.addEventListener("touchend", onTouchEndFallback, { passive: true });
  window.addEventListener("touchcancel", onTouchEndFallback, { passive: true });
  window.addEventListener("blur", resetInputState);
  document.addEventListener("visibilitychange", onVisibilityChange);
  canvas.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("keydown", onKeyDown);

  return {
    resetInputState,
    destroy() {
      resetInputState();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("mouseleave", resetInputState);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerUp);
      window.removeEventListener("touchend", onTouchEndFallback);
      window.removeEventListener("touchcancel", onTouchEndFallback);
      window.removeEventListener("blur", resetInputState);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      canvas.removeEventListener("wheel", onWheel);
      window.removeEventListener("keydown", onKeyDown);
    },
  };
}

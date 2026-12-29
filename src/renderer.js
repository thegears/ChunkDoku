import { drawRegionLabels, drawScreenAtmosphere, drawTierFrameDecorations } from "./atlas.js";
import { BOX_SIZE, CELL_SIZE, CHUNK_SIZE, NEIGHBOR_DIRS, STEP, THEMES, ZONE_TIERS } from "./constants.js";
import { createFogRenderer } from "./fog.js";
import { createFxManager } from "./fx.js";
import { getCellCandidates } from "./relics.js";

function intersects(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

export function createRenderer(canvas, camera, game) {
  const ctx = canvas.getContext("2d");
  const fog = createFogRenderer();
  const fx = createFxManager();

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

  function triggerBurstAtChunk(cx, cy, color, count = 14) {
    const size = CHUNK_SIZE * CELL_SIZE;
    fx.spawnBurst(cx * STEP * CELL_SIZE + size / 2, cy * STEP * CELL_SIZE + size / 2, color, count, isReducedMotion());
  }

  function triggerShockwaveAtChunk(cx, cy, color) {
    const size = CHUNK_SIZE * CELL_SIZE;
    fx.spawnShockwave(cx * STEP * CELL_SIZE + size / 2, cy * STEP * CELL_SIZE + size / 2, color, isReducedMotion());
  }

  function resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = window.innerWidth;
    const height = window.innerHeight;
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    camera.resize(width, height);
  }

  function palette() {
    return THEMES[game.getActiveTheme()] || THEMES.slate;
  }

  function drawBackdrop(width, height, colors) {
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
    ctx.fillStyle = grad;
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
    const size = CHUNK_SIZE * CELL_SIZE;
    const x0 = slot.cx * STEP * CELL_SIZE;
    const y0 = slot.cy * STEP * CELL_SIZE;
    const isHovered =
      slot.unlocked &&
      game.state.hoveredSlot &&
      game.state.hoveredSlot.cx === slot.cx &&
      game.state.hoveredSlot.cy === slot.cy;

    const tierCfg = ZONE_TIERS[slot.tier] || ZONE_TIERS.standard;

    ctx.save();
    if (slot.unlocked) {
      ctx.shadowColor = tierCfg.glow;
      ctx.shadowBlur = isHovered ? 26 : 16;
      ctx.fillStyle = isHovered ? tierCfg.ghostBgHover : tierCfg.ghostBg;
      ctx.strokeStyle = tierCfg.border;
    } else if (slot.tempLocked) {
      ctx.globalAlpha = 0.42;
      ctx.fillStyle = colors.lockedBg;
      ctx.strokeStyle = colors.lockedBorder;
    } else {
      ctx.fillStyle = colors.lockedBg;
      ctx.strokeStyle = colors.lockedBorder;
    }

    ctx.fillRect(x0, y0, size, size);

    // Subtle inner 3x3 silhouette lines inside ghost/locked chunks
    ctx.shadowBlur = 0;
    ctx.lineWidth = 1 / camera.cam.zoom;
    ctx.setLineDash([5 / camera.cam.zoom, 6 / camera.cam.zoom]);
    ctx.beginPath();
    for (let i = BOX_SIZE; i < CHUNK_SIZE; i += BOX_SIZE) {
      ctx.moveTo(x0 + i * CELL_SIZE, y0);
      ctx.lineTo(x0 + i * CELL_SIZE, y0 + size);
      ctx.moveTo(x0, y0 + i * CELL_SIZE);
      ctx.lineTo(x0 + size, y0 + i * CELL_SIZE);
    }
    ctx.stroke();

    // Outer dashed frame
    ctx.lineWidth = (slot.unlocked ? 2.6 : 1.8) / camera.cam.zoom;
    ctx.setLineDash([12 / camera.cam.zoom, 8 / camera.cam.zoom]);
    ctx.strokeRect(x0, y0, size, size);
    ctx.setLineDash([]);

    const cx = x0 + size / 2;
    const cy = y0 + size / 2;

    if (slot.unlocked) {
      ctx.beginPath();
      ctx.arc(cx, cy - 8, 28, 0, Math.PI * 2);
      ctx.fillStyle = isHovered ? tierCfg.ghostBgHover : colors.chunkBg;
      ctx.fill();
      ctx.lineWidth = 2.4 / camera.cam.zoom;
      ctx.strokeStyle = tierCfg.border;
      ctx.stroke();

      ctx.fillStyle = tierCfg.border;
      ctx.font = "700 32px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("+", cx, cy - 7);

      // Compact tier multiplier/reward pill ('1x', '2x', 'Yadigar')
      const label = tierCfg.badge;
      const bw = Math.max(46, label.length * 9 + 18);
      const bh = 22;
      const bx = cx - bw / 2;
      const by = cy + 28;
      ctx.fillStyle = tierCfg.border;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.fillStyle = tierCfg.badgeText;
      ctx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.fillText(label, cx, by + bh / 2 + 0.5);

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
    } else if (camera.cam.zoom >= 0.35) {
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.fillStyle = colors.lockedBg;
      ctx.fill();
      ctx.lineWidth = 1.4 / camera.cam.zoom;
      ctx.strokeStyle = colors.lockedBorder;
      ctx.stroke();

      ctx.fillStyle = colors.lockedText;
      ctx.font = "600 18px -apple-system, BlinkMacSystemFont, sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("🔒", cx, cy + 1);
    }
    ctx.restore();
  }

  function drawNotes(notes, x, y, colors, isXray = false) {
    if (!notes || notes.size === 0 || camera.cam.zoom < 0.45) return;
    const mini = CELL_SIZE / 3;
    ctx.fillStyle = isXray ? colors.userText : colors.noteText;
    ctx.font = isXray
      ? "700 11px -apple-system, BlinkMacSystemFont, sans-serif"
      : "600 10.5px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    for (const n of notes) {
      const nr = Math.floor((n - 1) / 3);
      const nc = (n - 1) % 3;
      ctx.fillText(String(n), x + nc * mini + mini / 2, y + nr * mini + mini / 2 + 0.5);
    }
  }

  function drawCornerBridges(chunk, wx0, wy0, colors) {
    const boxPx = BOX_SIZE * CELL_SIZE;
    ctx.save();
    for (const [dx, dy] of NEIGHBOR_DIRS) {
      const bx = wx0 + (dx > 0 ? STEP * CELL_SIZE : 0);
      const by = wy0 + (dy > 0 ? STEP * CELL_SIZE : 0);
      const solved = game.isCornerBridgeSolved(chunk, dx, dy);

      if (solved) {
        ctx.fillStyle = colors.bridgeSolvedBg;
        ctx.fillRect(bx + 2, by + 2, boxPx - 4, boxPx - 4);
      }

      ctx.strokeStyle = solved ? colors.bridgeSolvedBorder : colors.bridgeBorder;
      ctx.lineWidth = solved ? 2.6 : 1.8;
      if (!solved) ctx.setLineDash([6, 4]);
      ctx.strokeRect(bx + 2.5, by + 2.5, boxPx - 5, boxPx - 5);
      ctx.setLineDash([]);
    }
    ctx.restore();
  }

  function drawChunkBadge(wx0, wy0, size, text, bgColor, glowColor, textColor) {
    const bw = Math.max(66, text.length * 8.5 + 22);
    const bh = 22;
    const bx = wx0 + size / 2 - bw / 2;
    const by = wy0 - bh / 2;

    ctx.save();
    ctx.fillStyle = bgColor;
    ctx.shadowColor = glowColor;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 999);
    ctx.fill();
    ctx.shadowBlur = 0;

    ctx.fillStyle = textColor;
    ctx.font = "800 11px -apple-system, BlinkMacSystemFont, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, wx0 + size / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  function drawChunk(chunk, selected, selectedValue, selectedChunks, colors, now, reduceMotion) {
    const size = CHUNK_SIZE * CELL_SIZE;
    const x0 = chunk.cx * STEP;
    const y0 = chunk.cy * STEP;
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

    ctx.save();
    ctx.shadowColor = chunk.solved
      ? colors.solvedGlow
      : dailyReg
        ? dailyReg.accentColor
        : isBoss
          ? colors.bossGlow
          : tier === "standard"
            ? colors.chunkGlow
            : tierCfg.glow;
    ctx.shadowBlur = chunk.solved || isBoss || tier !== "standard" ? 30 : 24;
    ctx.shadowOffsetY = 6;
    ctx.fillStyle = chunk.solved ? colors.chunkSolvedBg : colors.chunkBg;
    ctx.fillRect(wx0, wy0, size, size);
    ctx.restore();

    for (let r = 0; r < CHUNK_SIZE; r++) {
      for (let c = 0; c < CHUNK_SIZE; c++) {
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
            Math.floor((selected.gx - x0) / BOX_SIZE) === Math.floor(c / BOX_SIZE) &&
            Math.floor((selected.gy - y0) / BOX_SIZE) === Math.floor(r / BOX_SIZE);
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
          ctx.strokeRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
          ctx.restore();
        } else if (isSel && !isErr && colors.selectedBorder) {
          ctx.save();
          ctx.strokeStyle = colors.selectedBorder;
          ctx.lineWidth = 2.2;
          ctx.strokeRect(px + 2, py + 2, CELL_SIZE - 4, CELL_SIZE - 4);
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
    for (let i = 1; i < CHUNK_SIZE; i++) {
      if (i % BOX_SIZE === 0) continue;
      ctx.moveTo(wx0 + i * CELL_SIZE, wy0);
      ctx.lineTo(wx0 + i * CELL_SIZE, wy0 + size);
      ctx.moveTo(wx0, wy0 + i * CELL_SIZE);
      ctx.lineTo(wx0 + size, wy0 + i * CELL_SIZE);
    }
    ctx.stroke();

    // Thick 3x3 box lines
    ctx.strokeStyle = colors.thickLine;
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    for (let i = BOX_SIZE; i < CHUNK_SIZE; i += BOX_SIZE) {
      ctx.moveTo(wx0 + i * CELL_SIZE, wy0);
      ctx.lineTo(wx0 + i * CELL_SIZE, wy0 + size);
      ctx.moveTo(wx0, wy0 + i * CELL_SIZE);
      ctx.lineTo(wx0 + size, wy0 + i * CELL_SIZE);
    }
    ctx.stroke();

    // Subtle inner depth shadow so active chunks look engraved, not flat boxes
    const innerTop = ctx.createLinearGradient(wx0, wy0, wx0, wy0 + 18);
    innerTop.addColorStop(0, "rgba(0, 0, 0, 0.22)");
    innerTop.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = innerTop;
    ctx.fillRect(wx0, wy0, size, 18);

    // Outer chunk border
    ctx.strokeStyle = chunk.solved
      ? colors.solvedBorder
      : dailyReg
        ? dailyReg.accentColor
        : isBoss
          ? colors.bossBorder
          : tier === "standard"
            ? colors.chunkBorder
            : tierCfg.border;
    ctx.lineWidth = isBoss ? 3.8 : tier === "standard" && !dailyReg ? 3 : 3.4;
    ctx.strokeRect(wx0, wy0, size, size);

    // Tier-specific decorative corner runes / compass ticks / boss pulse aura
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

    // Highlight the 4 shared 3x3 corner bridge boxes
    if (game.state.mode !== "daily") {
      drawCornerBridges(chunk, wx0, wy0, colors);
    }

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
    } else if (isBoss) {
      drawChunkBadge(wx0, wy0, size, "♛ DÖNÜM", colors.bossBorder, colors.bossGlow, colors.bossBadgeText);
    } else if (tier !== "standard") {
      drawChunkBadge(
        wx0,
        wy0,
        size,
        tier === "elite" ? "◈ YADİGAR" : tierCfg.badge,
        tierCfg.border,
        tierCfg.glow,
        tierCfg.badgeText
      );
    }
  }

  function render() {
    const { width, height, x, y, zoom } = camera.cam;
    const themeName = game.getActiveTheme();
    const colors = palette();
    const now = performance.now();
    const bgEffects = game.state.settings.bgEffects !== false;
    const reduceMotion = isReducedMotion() || !bgEffects;
    drawBackdrop(width, height, colors);

    const bounds = camera.getVisibleWorldBounds(CELL_SIZE * 2);
    const size = CHUNK_SIZE * CELL_SIZE;

    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-x, -y);

    drawBlueprintGrid(bounds, colors);

    const neighborSlots = game.getNeighborPreviewSlots();

    // Draw locked/foggy silhouettes underneath the full-viewport cloud blanket
    for (const slot of neighborSlots) {
      if (slot.unlocked) continue;
      const slotBox = {
        minX: slot.cx * STEP * CELL_SIZE,
        minY: slot.cy * STEP * CELL_SIZE,
        maxX: slot.cx * STEP * CELL_SIZE + size,
        maxY: slot.cy * STEP * CELL_SIZE + size,
      };
      if (intersects(bounds, slotBox)) {
        drawNeighborSlot(slot, colors, now, reduceMotion);
      }
    }

    // Full-viewport cloud/fog blanket (skipped when Background Effects is disabled for battery/FPS)
    if (bgEffects) {
      fog.drawViewportFog(ctx, camera, bounds, {
        chunks: game.state.chunks,
        neighborSlots,
        themeName,
        now,
        reduceMotion,
      });
    }

    // Draw unlocked '+' gateway frames crisply through the feathered mist openings
    for (const slot of neighborSlots) {
      if (!slot.unlocked) continue;
      const slotBox = {
        minX: slot.cx * STEP * CELL_SIZE,
        minY: slot.cy * STEP * CELL_SIZE,
        maxX: slot.cx * STEP * CELL_SIZE + size,
        maxY: slot.cy * STEP * CELL_SIZE + size,
      };
      if (intersects(bounds, slotBox)) {
        drawNeighborSlot(slot, colors, now, reduceMotion);
      }
    }

    const selected = game.state.selected;
    const selectedCell = selected ? game.getCell(selected.gx, selected.gy) : null;
    const selectedValue = selectedCell?.value || 0;
    const selectedChunks = selected
      ? game.getChunksContainingCell(selected.gx, selected.gy)
      : [];

    // Frustum cull active chunks
    for (const chunk of game.state.chunks.values()) {
      const chunkBox = {
        minX: chunk.cx * STEP * CELL_SIZE,
        minY: chunk.cy * STEP * CELL_SIZE,
        maxX: chunk.cx * STEP * CELL_SIZE + size,
        maxY: chunk.cy * STEP * CELL_SIZE + size,
      };
      if (intersects(bounds, chunkBox)) {
        drawChunk(chunk, selected, selectedValue, selectedChunks, colors, now, reduceMotion);
      }
    }

    // Lightweight glow sweeps, cell pop rings, and spark bursts
    if (bgEffects) fx.drawWorldFx(ctx, now);

    // Smart / Guided Hint highlight (reasoning row/col/box + glowing amber target cell)
    const hint = game.state.activeHint;
    if (hint) {
      const hx0 = hint.chunkCx * STEP * CELL_SIZE;
      const hy0 = hint.chunkCy * STEP * CELL_SIZE;
      const hSize = CHUNK_SIZE * CELL_SIZE;
      const boxPx = BOX_SIZE * CELL_SIZE;

      ctx.save();
      ctx.fillStyle = "rgba(251, 191, 36, 0.12)";
      ctx.strokeStyle = "rgba(251, 191, 36, 0.6)";
      ctx.lineWidth = 2;
      if (hint.scope === "box") {
        const bx = hx0 + hint.boxCol * boxPx;
        const by = hy0 + hint.boxRow * boxPx;
        ctx.fillRect(bx, by, boxPx, boxPx);
        ctx.strokeRect(bx + 1, by + 1, boxPx - 2, boxPx - 2);
      } else if (hint.scope === "row") {
        const ry = hy0 + hint.row * CELL_SIZE;
        ctx.fillRect(hx0, ry, hSize, CELL_SIZE);
        ctx.strokeRect(hx0 + 1, ry + 1, hSize - 2, CELL_SIZE - 2);
      } else if (hint.scope === "col") {
        const cx = hx0 + hint.col * CELL_SIZE;
        ctx.fillRect(cx, hy0, CELL_SIZE, hSize);
        ctx.strokeRect(cx + 1, hy0 + 1, CELL_SIZE - 2, hSize - 2);
      } else {
        // Naked Single: softly light row, col, and 3x3 box
        ctx.fillRect(hx0, hy0 + hint.row * CELL_SIZE, hSize, CELL_SIZE);
        ctx.fillRect(hx0 + hint.col * CELL_SIZE, hy0, CELL_SIZE, hSize);
        ctx.fillRect(hx0 + hint.boxCol * boxPx, hy0 + hint.boxRow * boxPx, boxPx, boxPx);
      }

      // Target cell bright amber/cyan frame
      const tx = hint.gx * CELL_SIZE;
      const ty = hint.gy * CELL_SIZE;
      const pulse = reduceMotion ? 1 : 0.72 + Math.sin(now / 260) * 0.28;
      ctx.fillStyle = `rgba(251, 191, 36, ${(0.22 * pulse).toFixed(3)})`;
      ctx.fillRect(tx, ty, CELL_SIZE, CELL_SIZE);
      ctx.strokeStyle = "#fbbf24";
      ctx.lineWidth = 3.2;
      ctx.strokeRect(tx + 2, ty + 2, CELL_SIZE - 4, CELL_SIZE - 4);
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
    const ambientLive = bgEffects && !reduceMotion && themeName !== "light";
    return ambientLive || flashActive || (bgEffects && (fog.hasActiveAnimations(now) || fx.hasActiveFx(now)));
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
  };
}
